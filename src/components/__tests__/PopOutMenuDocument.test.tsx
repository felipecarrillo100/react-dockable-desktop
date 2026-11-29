/**
 * The window a context menu opens in when it is shown from a position, with no DOM event (7.13.0):
 * a canvas library (a map, a chart) hands its menu hook a position only. The pop-out is an
 * `<iframe>`'s window, handed back by a stubbed `window.open`.
 *
 * MD1: `useContextMenu()` in a panel: the panel's window, read when the menu is shown, so a
 *      callback kept since the panel mounted follows it out and back; a managed widget's content
 *      the same, with its own window
 * MD2: `workspace.showContextMenu()` (no panel): the window the user is in, else the page
 * MD3: `document`: wins over the event and over the panel; ignored once its window has closed
 * MD4: a custom ContextMenuAdapter receives the document, with and without an event
 * MD5: without pop-outs nothing changes: the page
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { forwardRef, useEffect, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import {
  createWorkspace, DockableDesktopProvider, RddDesktop, RddPanelOverlay, useContextMenu, useFloatingWidgets,
  type Workspace, type ContextMenuAdapter, type ContextMenuHandle, type FloatingWidgetsApi, type ShowContextMenuOptions,
} from '../../index';

type AnyWindow = Window & typeof globalThis;
type Show = (options: ShowContextMenuOptions) => void;
const frames: HTMLIFrameElement[] = [];

function popup(): { win: AnyWindow; doc: Document; focused(on: boolean): void } {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  frames.push(frame);
  const win = frame.contentWindow as AnyWindow;
  const doc = frame.contentDocument!;
  let closed = false;
  let focused = false;
  // jsdom tears an iframe's document down on close(); a real pop-out's document stays readable.
  Object.defineProperty(win, 'closed', { get: () => closed, configurable: true });
  Object.defineProperty(win, 'close', { value: () => { closed = true; }, configurable: true });
  Object.defineProperty(win, 'focus', { value: () => {}, configurable: true });
  // Whether the user is in this window, as the browser reports it.
  Object.defineProperty(doc, 'hasFocus', { value: () => focused, configurable: true });
  return { win, doc, focused(on) { focused = on; } };
}

/** `show` as each kind of content got it when it mounted: what a map keeps in its menu hook. */
const kept: { panel: Show | null; widget: Show | null; outside: Show | null } = { panel: null, widget: null, outside: null };
let widgets: FloatingWidgetsApi | null = null;

const Keep: React.FC<{ as: keyof typeof kept }> = ({ as }) => {
  const show = useContextMenu();
  useEffect(() => { kept[as] = show; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};
const Grab: React.FC = () => { widgets = useFloatingWidgets(); return null; };
const Panel: React.FC = () => <RddPanelOverlay><Keep as="panel" /><Grab /></RddPanelOverlay>;

/** What a custom adapter's show() was called with. */
const adapterCalls: ShowContextMenuOptions[] = [];
const adapter: ContextMenuAdapter = {
  Component: forwardRef<ContextMenuHandle>(function Recorder(_props, ref) {
    useImperativeHandle(ref, () => ({ show(options) { adapterCalls.push(options); } }));
    return null;
  }),
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function mount(opts: { popOut?: boolean; adapter?: boolean } = {}): Workspace {
  const ws = createWorkspace({
    popOut: opts.popOut ?? true,
    panels: { c: { component: Panel, defaultOptions: { canPopOut: opts.popOut ?? true } } },
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <DockableDesktopProvider workspace={ws} contextMenuAdapter={opts.adapter ? adapter : undefined}>
        <Keep as="outside" />
        <RddDesktop />
      </DockableDesktopProvider>,
    );
  });
  act(() => { ws.openPanel('a', 'c'); });
  return ws;
}

const popOutA = (ws: Workspace) => {
  const p = popup();
  vi.spyOn(window, 'open').mockImplementation(() => p.win);
  act(() => { ws.popOutPanel('a'); });
  return p;
};
const items = [{ label: 'One', action: () => {} }];
const at = { x: 5, y: 5, items };
const eventIn = (doc: Document) => ({ target: doc.body, clientX: 5, clientY: 5 }) as unknown as MouseEvent;
const menuIn = (doc: Document) => doc.querySelector('.rdd-context-menu');
/** Where the menu is: 'page', 'popout', or 'none'. Then closes it, for the next one. */
const shownIn = (p: { doc: Document; win: AnyWindow } | null): string => {
  const where = menuIn(document) ? 'page' : p && menuIn(p.doc) ? 'popout' : 'none';
  act(() => {
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    p?.doc.body.dispatchEvent(new p.win.Event('pointerdown', { bubbles: true }));
  });
  return where;
};

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null; container = null; widgets = null;
  kept.panel = null; kept.widget = null; kept.outside = null;
  adapterCalls.length = 0;
  frames.splice(0).forEach(f => f.remove());
  vi.restoreAllMocks();
  document.getElementById('preserved-dom-container')?.remove();
  document.querySelectorAll('.rdd-context-menu').forEach(m => m.remove());
});

describe('MD1: useContextMenu() from a position opens in the panel\'s window', () => {
  it('in the page while the panel is there', () => {
    mount();
    act(() => { kept.panel!(at); });
    expect(shownIn(null)).toBe('page');
  });

  it('in the pop-out while the panel is out, and in the page again once it is back: the callback kept since mount', () => {
    const ws = mount();
    const show = kept.panel!;
    const p = popOutA(ws);
    // Whatever window the user is in: the panel's own decides.
    p.focused(false);
    act(() => { show(at); });
    expect(shownIn(p)).toBe('popout');

    act(() => { ws.returnPanel('a'); });
    act(() => { show(at); });
    expect(shownIn(p)).toBe('page');
  });

  it('a managed widget\'s content: its own window when it is out, its owner panel\'s otherwise', () => {
    const ws = mount();
    act(() => { widgets!.open('w', { title: 'W', content: <Keep as="widget" />, canPopOut: true, width: 200, height: 100 }); });
    const show = kept.widget!;
    act(() => { show(at); });
    expect(shownIn(null)).toBe('page');

    // The widget alone goes out: its menu follows it, its owner panel's stays in the page.
    const w = popup();
    vi.spyOn(window, 'open').mockImplementation(() => w.win);
    act(() => { widgets!.popOut('w'); });
    act(() => { show(at); });
    expect(shownIn(w)).toBe('popout');
    act(() => { kept.panel!(at); });
    expect(shownIn(w)).toBe('page');
    act(() => { ws.returnPanel('a/w'); });
    act(() => { show(at); });
    expect(shownIn(w)).toBe('page');
  });

  it('outside a panel there is no panel window: the window the user is in', () => {
    const ws = mount();
    const p = popOutA(ws);
    act(() => { kept.outside!(at); });
    expect(shownIn(p)).toBe('page');
    p.focused(true);
    act(() => { kept.outside!(at); });
    expect(shownIn(p)).toBe('popout');
  });
});

describe('MD2: workspace.showContextMenu() from a position opens in the window the user is in', () => {
  it('the pop-out while it has focus, the page otherwise', () => {
    const ws = mount();
    const p = popOutA(ws);
    p.focused(true);
    act(() => { ws.showContextMenu(at); });
    expect(shownIn(p)).toBe('popout');
    p.focused(false);
    act(() => { ws.showContextMenu(at); });
    expect(shownIn(p)).toBe('page');
  });
});

describe('MD3: the document option', () => {
  it('wins over the event\'s target and over the panel\'s window', () => {
    const ws = mount();
    const p = popOutA(ws);
    act(() => { ws.showContextMenu({ event: eventIn(document), document: p.doc, items }); });
    expect(shownIn(p)).toBe('popout');
    act(() => { kept.panel!({ ...at, document }); });
    expect(shownIn(p)).toBe('page');
  });

  it('is ignored once its window has closed: the page', () => {
    const ws = mount();
    const p = popOutA(ws);
    act(() => { ws.returnPanel('a'); });
    act(() => { ws.showContextMenu({ ...at, document: p.doc }); });
    expect(shownIn(p)).toBe('page');
  });
});

describe('MD4: a custom adapter receives the document', () => {
  it('the panel\'s for a position, the event\'s target\'s for an event, the page\'s otherwise', () => {
    const ws = mount({ adapter: true });
    const p = popOutA(ws);
    act(() => { kept.panel!(at); });
    act(() => { ws.showContextMenu({ event: eventIn(p.doc), items }); });
    act(() => { ws.showContextMenu(at); });
    expect(adapterCalls.map(c => c.document === p.doc ? 'popout' : c.document === document ? 'page' : 'none'))
      .toEqual(['popout', 'popout', 'page']);
  });
});

describe('MD5: without pop-outs', () => {
  it('a menu from a position opens in the page, from a panel and from the workspace', () => {
    const ws = mount({ popOut: false });
    act(() => { kept.panel!(at); });
    expect(shownIn(null)).toBe('page');
    act(() => { ws.showContextMenu(at); });
    expect(shownIn(null)).toBe('page');
  });
});
