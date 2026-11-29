# Workspace

The workspace is the central object for `react-dockable-desktop`. It holds your panel catalog, the initial layout string, and the imperative API. You create one with `createWorkspace()` **outside React** and pass it to the provider via `workspace={workspace}`.

The pattern mirrors **TanStack QueryClient** and **Redux store**: all configuration and imperative access live on the workspace; the React provider is a thin rendering shell.

A page can hold several workspaces, each with its own provider; they share nothing but what is mirrored onto `<html>`. See [Multiple providers on one page](./advanced#multiple-providers-on-one-page).

## `createWorkspace()`

```ts
const workspace = createWorkspace(config?: WorkspaceConfig)  // → Workspace
```

### WorkspaceConfig

| Property | Type | Description |
|----------|------|-------------|
| `panels` | `Record<string, PanelDefinition>` | Declarative panel catalog. Keys are the component identifiers used in `openPanel()` and serialized layouts. |
| `initialState` | `string \| null` | JSON string from a previous `saveLayout()`. Pass `null` or omit for an empty canvas. |
| `formatMessage` | `MessageFormatter` | Custom i18n formatter for all built-in strings. |
| `messages` | `Record<string, MessageDescriptor>` | Override any subset of the built-in message table (see `defaultMessages`). |
| `dir` | `'ltr' \| 'rtl'` | Layout direction. If omitted, the provider's `dir` prop is used, else `'ltr'`. |
| `defaultSplitRatio` | `number` | Fraction (0.1–0.9) the new panel takes when dropped on a panel's top/bottom/left/right cross target. Default: `0.5`. |
| `defaultEdgeSplitRatio` | `number` | Fraction (0.1–0.9) the new panel takes when dropped on the workspace's outer edge. Default: `0.2`. |
| `zIndexBase` | `number` | Starting z-index for floating windows and the library's own chrome overlays (context menu, toolbar flyout, modal stack, toast, workspace edge zones) — all shift together via `--rdd-z-base`. Set this above/below a host app's own modal z-index range to control stacking against it. Default: `1000`. |
| `canDrop` | `(drop: PanelDrop) => boolean` | Veto where users can move panels: return `false` and that target isn't offered while dragging, and the move doesn't happen. Runs after the panel type's `canFloat` / `canDock`, and only for what the user does. See [Controlling where users can move panels](/guide/layout#controlling-where-users-can-move-panels). (7.9.0) |
| `popOut` | `boolean` | Lets panels move into their own browser window, for a second monitor. A panel type opts in with `defaultOptions.canPopOut`. Set once, here. Default: `false`. See [Pop-out Windows](./popout-windows). (7.12.0) |

**Workspace config wins over provider props.** `dir`, `zIndexBase`, `messages` and `formatMessage` can be given here or as [`DockableDesktopProvider` props](#dockabledesktopprovider-props); when both are given, the value here is used and the provider prop is ignored — including later changes to it. One exception: message-descriptor labels in **your own** context-menu items are formatted only with the provider's `formatMessage` (the built-in items — Float, Minimize, Close… — use the workspace's), so pass `formatMessage` to the provider too if your custom items use descriptors. For a direction that changes at runtime, either leave `dir` out of `createWorkspace()` and drive the provider's `dir` prop, or call `workspace.setDirection()`.

## Imperative API

The workspace is live from the moment `createWorkspace()` returns: every method applies immediately, whether or not a `<DockableDesktopProvider>` has mounted yet. Inside React, `useWorkspace()` returns the workspace of the nearest provider — a stable object, so a component that only calls actions never re-renders because of it:

```tsx
import { useWorkspace } from 'react-dockable-desktop';

function OpenMapButton() {
  const workspace = useWorkspace();
  return <button onClick={() => workspace.openPanel('map-1', 'map')}>Map</button>;
}
```

### Panel lifecycle

```ts
workspace.openPanel(id, componentKey, options?)  // open / focus a panel; a minimized one is restored where it was
workspace.closePanel(id)                          // close immediately (no guard)
workspace.minimizePanel(id)                       // send to taskbar
workspace.restorePanel(id, { focus? })            // restore from taskbar (focus defaults to true)
workspace.focusPanel(id)                          // bring to front / select tab; a minimized one stays minimized
workspace.focusPanel(id, { restore: true })       // ...and restore a minimized one first (7.11.0)
```

### Pop-out windows (7.12.0)

With `createWorkspace({ popOut: true })` and a type with `defaultOptions.canPopOut`:

```ts
workspace.popOutPanel(id)       // → PopOutResult: into its own browser window; call it inside the user's click
workspace.returnPanel(id)       // → { ok: boolean }: back where it was
workspace.focusPanelWindow(id)  // → { ok: boolean }: bring the window that holds it forward, best effort
```

`focusPanel(id)` on a panel in its own window brings that window forward too. `maximizePanel` and
`floatPanel` are ignored while it is out; `minimizePanel` and the dock calls bring it back first. The
events `panel:popping-out` and `panel:returning` come just before a move, `panel:popped-out` and
`panel:returned` once the panel is laid out in its new place. See [Pop-out Windows](./popout-windows).

### `openPanel` options

| Option | Type | Description |
|---|---|---|
| `title` | `string \| MessageDescriptor \| (() => string)` | Overrides the panel tab/window title. A function is called each time the title renders, and isn't saved in a layout. |
| `initialTarget` | `'floating' \| 'docked' \| 'tabbed'` | Initial placement. Defaults to `'docked'` when a grid exists. `'tabbed'` is the same as `'docked'`: a tab in the active group. To open it beside a particular panel, use `dockTo`. |
| `anchor` | `FloatAnchor \| null` | Pin a new floating window to a workspace corner. No effect when docked/tabbed. |
| `focus` | `boolean` | Set `activePanelId` to this panel. Default `true`. |
| `props` | `object` | Custom per-instance data spread onto the panel component alongside `panelId` — see **Per-panel props** below. Unconstrained, matching the `props` argument of `useModals().open` and `useSidePanels().openLeft`/`openRight`. |
| `dedupeKey` | `string` | If another open panel of the same `componentKey` already has this exact key, that panel is focused instead of opening a new one — see **Instance dedup** below. |
| `dockTo` | `{ panel: string; position: DropPosition; size?: number }` | Dock the new panel beside an open, docked panel: as a tab in its group (`position: 'center'`), or in a new group split off on one side (`'left'`, `'right'`, `'top'`, `'bottom'`). `size` is the new group's share of that split, 0.1–0.9. Wins over `initialTarget`; applies only to a newly opened panel — see [Opening beside another panel](/guide/layout#opening-beside-another-panel). (7.8.0) |

## Per-panel props

```ts
workspace.openPanel('doc-1', 'markdownDocument', { props: { filename: 'notes.md', content: '# Hi' } });
```

`props` is spread onto the component the same way modals and side drawers spread theirs — `<Component {...props} panelId={id} />` (props first, so a prop literally named `panelId` can never shadow the injected one). There's **no type restriction** on `props` — a function, a `ReactNode`, a class instance, anything is accepted.

Whether a specific `props` value survives a `saveLayout()` call is a **runtime fact**, not a compile-time guarantee:

- Every panel has a `serializable: boolean` field (readable via `useWorkspaceState(s => s.panels[id].serializable)`), computed by recursively checking `props` for anything that can't round-trip through `JSON.stringify`/`JSON.parse` — functions, symbols, React elements, class instances, `Map`/`Set`, or `undefined` anywhere in the tree. (`Date` is treated as serializable-enough, matching `JSON.stringify`'s own behavior, even though it doesn't round-trip back to a `Date` instance.)
- A panel with `serializable: false` **keeps working normally on screen** — it's simply excluded from the *next* `saveLayout()` call, pruned from the grid/floating/minimized structures in that saved snapshot so a later `loadLayout()` never references a panel it has no data to recreate.
- `saveLayout()` publishes `'layout:panels-excluded'` (see **Event bus** below) whenever a specific call excludes at least one panel — subscribe to it if you want to tell the user ("2 panels couldn't be saved") rather than relying on them noticing something's missing after a reload.

```ts
import { isSerializable } from 'react-dockable-desktop';

// Check before opening, if you want to warn early instead of discovering it at save time:
if (!isSerializable(myProps)) { /* ... */ }
```

### Changing them later: `updatePanelProps` (7.11.0)

```ts
workspace.updatePanelProps('section-1', { line: newLine });            // replace them
workspace.updatePanelProps('section-1', prev => ({ ...prev, zoom: 2 })); // or derive them
```

The panel re-renders with the new props, `serializable` is re-checked against them (so the next
`saveLayout()` saves or excludes the panel accordingly), and `layout:changed` is published. It does
nothing for a panel that isn't open, or for a managed widget's own panel, which has no props of its
own ([Widgets Out of the Panel](./widgets-out-of-the-panel)).

### Reporting state pulled fresh at save time

Static `props` are frozen at open time — fine for identity/config, but they can't capture state a panel accumulates *after* opening (scroll position, an in-progress edit, a view-mode toggle). A panel can instead report its *current* state with `useSaveState()`, which `saveLayout()` calls every time:

```tsx
import { useRef } from 'react';
import { useSaveState } from 'react-dockable-desktop';

function MyPanel() {
  const scrollLineRef = useRef(0);

  useSaveState(() => ({ scrollLine: scrollLineRef.current }));

  // ...
}
```

Return `undefined` (or pass `null` instead of a function) to fall back to the panel's static `props` for that save. The returned value is re-checked against the same serializability rule on **every** save — a provider-backed panel's exclusion status can flip from one save to the next. Only meaningful for docked/floating panels; left/right side panels and modals already have a complete, different answer to this (their own `props` argument plus `update(id, …)` on `useModals()` / `useSidePanels()`).

## Instance dedup

```ts
workspace.openPanel('doc-1', 'markdownDocument', { props: { path: '/notes.md' }, dedupeKey: '/notes.md' });
workspace.openPanel('doc-2', 'markdownDocument', { dedupeKey: '/notes.md' }); // focuses doc-1 instead — doc-2 never exists
```

Re-opening the exact same `id` already focuses the existing panel rather than duplicating it — `dedupeKey` covers the case where multiple call sites might not agree on the same literal `id` for what is semantically the same entity. When a match is found, the redirect entirely ignores the new call's `id`/`props`.

```ts
workspace.findPanelId('markdownDocument', '/notes.md')  // → the matching panel's id, or null
```

### Floating / docking

```ts
workspace.floatPanel(id, rect?)                   // detach to floating window
workspace.dockPanel(id, targetLeafId?)            // dock back to grid
workspace.maximizePanel(id)                       // toggle a floating window's maximized state (a minimized one is restored, floated and maximized)
workspace.dockPanelToGroup(id, leafId, position)  // dock into a group, or split it ('center' | 'left' | 'right' | 'top' | 'bottom')
workspace.dockPanelToWorkspaceEdge(id, side)      // dock along an outer edge of the workspace
workspace.movePanelOrder(id, leafId, index)       // re-order a tab (or move it into another group)
await workspace.closeLeafGroup(leafId, { onConfirm? }) // close every tab in a group, then the group
```

The panel that was moved becomes the active one. Floating, docking, docking to a group or an edge, and re-ordering each publish `layout:changed`; `closeLeafGroup` publishes it only when it removed the group (each closed tab publishes its own), and `maximizePanel` only when it restored a minimized panel — toggling a floating window's maximized state publishes nothing.

`closeLeafGroup` closes each tab the way its own × does: a close guard can refuse, and a dirty tab stays open unless `onConfirm` resolves `true`. A tab that stays open keeps its group. The returned promise settles once every tab has been dealt with.

### Title, icon and dirty state

From outside the panel — inside it, [`usePanel()`](/guide/forms-and-panels) does the same:

```ts
workspace.updatePanelTitle(id, title)             // a string or a message descriptor
workspace.setPanelIcon(id, icon)                  // tab, floating title bar and taskbar icon; null restores the registration's; never saved
workspace.setPanelDirty(id, dirty, options?)      // marks unsaved changes; options customise the close confirmation
await workspace.requestClosePanel(id, { force?, onConfirm? })
```

`requestClosePanel` closes the way a tab's × does: close guards run first, and a dirty panel closes only if `onConfirm` resolves `true` — without `onConfirm`, a dirty panel stays open. `force: true` skips both. `closePanel(id)` closes at once, with no checks.

### Low-level

Rarely needed from app code — the panel-side hooks (`useBeforeClose`, `useSaveState`) and the user's own drags cover them:

```ts
workspace.registerCloseGuard(id, () => boolean | Promise<boolean>)   // what useBeforeClose() does
workspace.unregisterCloseGuard(id)
workspace.registerStateProvider(id, () => props)                     // what useSaveState() does
workspace.unregisterStateProvider(id)
workspace.updateSplitSizes(path, sizes)                              // set a split's ratios
workspace.updateFloatingPosition(id, { x?, y?, width?, height?, anchor? })
workspace.showContextMenu({ x, y, items, event?, dir?, document? })             // the shared menu, opened from code
```

### Layout serialization

```ts
const json = workspace.saveLayout();              // → JSON string
workspace.loadLayout(json);                       // restore from JSON string
```

A panel in its own window (7.12.0) is saved at the place it would come back to, so the saved layout is the one from before it left; no window reopens after a load. `loadLayout()` closes every pop-out window.

### Query methods

```ts
workspace.isOpen(id)                        // → boolean — is this panel currently open?
workspace.getOpenPanelIds()                 // → string[] — IDs of all open panels
workspace.findPanelId(componentKey, dedupeKey) // → string | null — see Instance dedup above
```

### Event bus

```ts
workspace.publish('my-event', { value: 42 });
const unsubscribe = workspace.subscribe('my-event', (data) => console.log(data));
```

The built-in events (`panel:opened`, `layout:changed`, …) are listed in [Event Bus & Communication](./event-bus#built-in-event-payloads); 7.12.0 adds `panel:popping-out`, `panel:popped-out`, `panel:returning` and `panel:returned` for pop-out windows.

### Typed event bus

Pass a custom event map as the generic type parameter to get fully-typed `publish` and `subscribe` calls:

```ts
interface AppEvents {
  'layer:toggle':  { layerId: string; visible: boolean };
  'selection:set': { ids: string[] };
}

const workspace = createWorkspace<AppEvents>({ panels: { ... } });

workspace.publish('layer:toggle', { layerId: 'markers', visible: true }); // typed ✓
workspace.publish('layer:toggle', { wrong: true });                        // TS error ✓

// Built-in lifecycle events are also available on typed workspaces:
workspace.subscribe('panel:opened', data => console.log(data.id, data.component));
```

The default (`createWorkspace()` without a type parameter) accepts any string key with `unknown` data. The matching type annotation is `Workspace<AppEvents>`, and `useWorkspace<AppEvents>()` returns the same typed API inside React.

Two more built-in events, added alongside per-panel props:

```ts
// Fires when the panels' placement changes: open, close, minimize, restore, float, dock,
// dock to a group or an edge, re-order, a dedupe redirect, a props change (updatePanelProps),
// and a managed widget moving out of its panel or back — one signal for autosave-style
// consumers. It does NOT fire for split-divider drags, floating-window moves and resizes,
// maximizing a floating window, title/icon/dirty changes, loadLayout(), or a useSaveState
// value changing on its own (that's a pull, unobservable without the panel notifying separately).
workspace.subscribe('layout:changed', () => { /* ... */ });

// Fires from inside saveLayout() itself, only when that call excluded at least one panel.
workspace.subscribe('layout:panels-excluded', data => console.log(data.panels)); // { id, component }[]
```

### Lifecycle convenience methods

```ts
const unsub = workspace.onPanelOpen((id, component) => { /* ... */ });
const unsub = workspace.onPanelClose(id => { /* ... */ });
const unsub = workspace.onPanelMinimize(id => { /* ... */ });
const unsub = workspace.onPanelRestore(id => { /* ... */ });
const unsub = workspace.onLayoutChanged(() => { /* ... */ });
const unsub = workspace.onPanelsExcluded(panels => { /* ... */ });
```

Each returns an unsubscribe function. See [Lifecycle convenience methods](/guide/event-bus#lifecycle-convenience-methods) for patterns.

### Misc

```ts
workspace.setDirection('rtl');
```

## `useWorkspaceState` — state selectors

`useWorkspaceState` is a React hook that reads from the workspace state. Pass a selector to subscribe only to the slice you care about:

```ts
import { useWorkspaceState } from 'react-dockable-desktop';

// No selector — returns the full state. Re-renders on any change.
const state = useWorkspaceState();

// With selector — re-renders only when the selected value changes.
const panelCount  = useWorkspaceState(s => Object.keys(s.panels).length);
const isMapOpen   = useWorkspaceState(s => 'map-1' in s.panels);
const activePanel = useWorkspaceState(s => s.activePanelId);
```

## `RddDesktop` props

`RddDesktop` is the rendering component that draws the grid, tabs, and floating windows. Its full TypeScript type is `RddDesktopProps` — import it when building a wrapper component:

```ts
import type { RddDesktopProps, TaskbarVisibility } from 'react-dockable-desktop';
```

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `skin` | `string` | `'vscode'` | Built-in visual theme or any custom skin name. Built-ins: `vscode`, `macos`, `chrome`, `slate`, `nord`, `obsidian`, `tokyo`. See [Custom Theming →](/guide/theming). |
| `defaultPanelIcon` | `ReactNode` | — | Fallback icon used when a panel definition has no `icon`. |
| `taskbarVisibility` | `TaskbarVisibility` | `'autohide'` | When the minimized-panels taskbar is shown. `'always'` keeps a permanent strip at the bottom. `'compact'` shows it only while at least one panel is minimized, or in its own window (7.12.0). `'autohide'` shows it only then too, collapsed to an 8px peek strip (12px on touch screens) at the bottom of the workspace: it expands when the pointer reaches it, collapses 400ms after the pointer leaves — never while the pointer is on it — and opens for 2s when a panel is minimized. |
| `animations` | `boolean` | `true` | Enables the library's own transitions/animations (tab hover, dock preview, etc.). Set to `false` to disable them — scoped to only the library's own elements, never the host page's. |
| `emptyWorkspace` | `ReactNode` | the built-in "Empty Workspace Section" message | What the workspace shows while no panel is docked: a welcome screen, a logo, "Open a file" buttons. It fills the empty group; floating windows still show over it, and a window can still be dropped onto it to dock. Other empty groups in a split keep the built-in message. (7.8.0) |
| `renderTabContent` | `(tab: TabContentProps) => ReactNode` | the built-in icon, title and dirty marker | Your own content for each tab in the grid. See [Your own tab content](#your-own-tab-content). (7.10.0) |

```tsx
<RddDesktop skin="nord" taskbarVisibility="autohide" defaultPanelIcon={<FolderIcon />} />

<RddDesktop emptyWorkspace={<WelcomeScreen />} />
```

To change only the text of the built-in empty message, override `emptyGroup` in `messages` instead.

### Your own tab content

`renderTabContent` replaces what's inside each tab in the grid: the icon, the title and the dirty
marker. Use it for a badge, a status dot, a two-line title, a different icon per state. It's set once,
on the desktop; branch on `component` for a per-type look.

```tsx
<RddDesktop
  renderTabContent={(tab) => (
    <>
      {tab.icon} {tab.title}
      {tab.dirty && <span className="unsaved-dot" />}
      {tab.component === 'inbox' && <Badge count={unread} />}
    </>
  )}
/>
```

It receives a `TabContentProps`:

| Field | Type | |
|---|---|---|
| `panelId` | `string` | The panel's instance id. |
| `component` | `string` | The panel's registered kind. |
| `title` | `string` | The title, formatted: messages resolved, functions called. |
| `icon` | `ReactNode` | The icon the built-in content shows: set at runtime, else the registration's, else the default. |
| `dirty` | `boolean` | Has unsaved changes. |
| `selected` | `boolean` | The tab shown in its group. |
| `focused` | `boolean` | The workspace's active panel. |

The built-in content is `{tab.icon} {tab.title}{tab.dirty && ' *'}`, so starting from it is one line.

The tab itself stays the library's: dragging, keyboard navigation, `role="tab"`, its context menu,
its state attributes and classes, the header actions and the close button all keep working. Keep the
content non-interactive (no buttons or links): it sits inside the tab, which is the control.
Floating-window title bars and the taskbar are unchanged.

A managed widget's own tab ([Widgets Out of the Panel](./widgets-out-of-the-panel), 7.11.0) arrives
with `component: 'rdd:widget'`. Its built-in icon opens the widget's menu; with your content in its
place, a right-click on the tab and the menu key still do.

## `DockableDesktopProvider` props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `workspace` | `Workspace` | a new empty workspace | The workspace to render, from `createWorkspace()`. Omit it and the provider creates one (register panels through `useWorkspace().registry`). |
| `messages` | `Record<string, MessageDescriptor>` | — | Overrides any subset of the built-in messages. |
| `formatMessage` | `MessageFormatter` | uses `defaultMessage` | Your i18n formatter. It is also the one that formats message-descriptor labels in your own context-menu items. |
| `dir` | `'ltr' \| 'rtl'` | `'ltr'` | Layout direction. |
| `zIndexBase` | `number` | `1000` | Starting z-index for floating windows and the chrome overlays (see `WorkspaceConfig.zIndexBase`). |
| `contextMenuAdapter` | `ContextMenuAdapter` | the built-in menu | Replaces the context menu component — see [Context Menus →](/guide/context-menus). |
| `popoutUrl` | `string` | a blank window | The app's own same-origin page (an empty `<body>`) that a pop-out window opens. Set it when a third-party embed refuses a blank window (a YouTube player shows error 153). See [Pop-out Windows](./popout-windows#the-page-the-window-opens-popouturl). (7.12.0) |
| `popoutWrapper` | `ComponentType<PopoutWrapperProps>` | — | Rendered around every panel's content while the workspace has `popOut`, given `{ window, document, children }` of the panel's window: for CSS-in-JS in a pop-out. In a pop-out also around the window's frame, a menu and the toasts shown there. See [CSS-in-JS needs `popoutWrapper`](./popout-windows#css-in-js-needs-popoutwrapper). (7.12.0) |
| class props | `string` | — | See below. |

`messages`, `formatMessage`, `dir` and `zIndexBase` given to `createWorkspace()` win over these props — see [WorkspaceConfig](#workspaceconfig) — except that message-descriptor labels in your own context-menu items always use this `formatMessage` prop.

## CSS class overrides

`DockableDesktopProvider` accepts six class props that let you apply custom CSS classes to the overlay containers. The full TypeScript type is `DockableDesktopProviderProps`:

```ts
import type { DockableDesktopProviderProps } from 'react-dockable-desktop';
```

Pass the class names as regular string props:

```tsx
<DockableDesktopProvider
  workspace={workspace}
  modalClass="my-modal-wrapper"
  modalBodyClass="my-modal-body"
  sidePanelClass="my-drawer-wrapper"
  sidePanelBodyClass="my-drawer-body"
  windowClass="my-floating-window"
  windowBodyClass="my-floating-window-body"
>
  ...
</DockableDesktopProvider>
```

| Prop | Applied to |
|------|-----------|
| `modalClass` | The outer wrapper element of every modal. |
| `modalBodyClass` | The inner content area of every modal. |
| `sidePanelClass` | The outer wrapper of left/right drawers. |
| `sidePanelBodyClass` | The inner content area of drawers. |
| `windowClass` | The outer wrapper of floating windows. |
| `windowBodyClass` | The inner content area of floating windows. |

Use these when you need to override library default styles without touching the built-in CSS variables.

## Scoped registry

Each workspace has its own `PanelRegistry` instance, `workspace.registry`. There is no global registry, so several independent workspaces can share a page.

```ts
workspace.registry.register('custom-panel', CustomComponent);
```

## Multiple workspaces

You can mount several independent `<DockableDesktopProvider>` trees on the same page, each with its own workspace:

```tsx
const workspaceA = createWorkspace({ panels: { ... } });
const workspaceB = createWorkspace({ panels: { ... } });

<DockableDesktopProvider workspace={workspaceA}>...</DockableDesktopProvider>
<DockableDesktopProvider workspace={workspaceB}>...</DockableDesktopProvider>
```

Inside each tree, `useWorkspace()` returns that tree's workspace. A provider rendered without `workspace` creates an empty one of its own.
