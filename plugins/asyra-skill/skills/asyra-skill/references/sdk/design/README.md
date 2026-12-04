<!-- Generated from sdk/design/README.md; edit the source and regenerate. External links may describe a newer revision. -->

# @asyra/design

Embed a vector editor with drawing tools, layers, a property inspector and Undo/Redo.
Use the built-in workspace or mount its controls in your own product. For sticky notes, arrows and frames, see the <a href="https://github.com/karote00/asyra/tree/main/sdk/whiteboard" target="_blank" rel="noopener noreferrer">Whiteboard SDK</a>.

This guide follows the source in this checkout. For development, install the
matching local SDK tarball to try features such as `unregisterShortcut` and
`defineNode`. For an npm installation, use the README bundled with your installed
version to check which APIs are available.

## Draw your first board in React

If your React 19 app already uses Design, keep its installed version and skip to the component below. To add Design to an app for the first time:

```sh
npm install @asyra/design
```

The Design SDK is free for commercial use. No account or license key required. <a href="https://github.com/karote00/asyra/blob/main/sdk/design/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>.

Paste this component into your app:

```tsx
import { AsyraDesign } from '@asyra/design/react'

export default function App() {
  return <AsyraDesign storageKey="my-board" />
}
```

Choose what you want to build. Each React example can replace `App.tsx` in the same project.

- [Save a drawing and reopen it](#save-a-drawing-and-reopen-it) with the one-line board above.
- [Build a custom sidebar](#show-position-in-a-react-sidebar) with the existing Position controls and Undo.
- [Build an editor for your product](#build-an-editor-for-your-product) with a ticket node and your own toolbar.

Using plain JavaScript? Start with [mounting a board in a container](#javascript).

## Save a drawing and reopen it

Run the `App.tsx` above. Choose Rectangle, drag to draw, then try Undo and Redo.
Reload the page. The same rectangle should reappear. The SDK loads its own
styles and fills its parent or the viewport. Give each local board a stable,
distinct `storageKey`. Omit the key for a temporary board.

**If the board reopens empty**, open DevTools in the host page after the toolbar
appears. In this single-board example, paste the following into the Console,
then draw again:

```javascript
const editor = document.querySelector('asyra-design').editor
const stop = editor.observe('localSave', state => console.log('Local save:', state))
```

Wait for `saved` before reloading. A `null` status means this board has no local
save key or uses collaboration. On `failed`, call `await editor.retrySaving()`
and check the status again. If you see `saved` and still open an empty board,
check that the page's origin and storage key match the previous session.
Call `stop()` when done. See [document and collaboration settings](#document-and-collaboration-settings).

## Show Position in a React sidebar

Keep the board mounted and render `<UI.PositionRow />` wherever the sidebar
belongs. The provider connects the row to the same editor as the board.

```tsx
import { useState } from 'react'
import { AsyraDesign, DesignEditorProvider, UI } from '@asyra/design/react'

export default function DrawingBoard() {
  const [open, setOpen] = useState(false)

  return (
    <DesignEditorProvider>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Close sidebar' : 'Open sidebar'}
      </button>
      <div style={{ display: 'flex', height: '70vh' }}>
        <main style={{ flex: 1, minWidth: 0 }}>
          <AsyraDesign />
        </main>
        {open && <aside aria-label="Position"><UI.PositionRow /></aside>}
      </div>
    </DesignEditorProvider>
  )
}
```

Select a shape and open the sidebar. Position moves out of the built-in
inspector. Change X, close the sidebar and use Undo. The row is back in the
inspector and shows the restored value. The selection and history belong to
the board throughout.

Type `UI.` to browse built-in React controls. In plain JavaScript, use
`components.positionRow.mount(editor, container)` from `@asyra/design/ui`.
See [the UI guide](UI.md) for a sidebar in a separate file, placement cleanup
and DevTools inspection.

**If the sidebar is empty**, select one rectangle, open the sidebar, then inspect
the host page's `aside` in DevTools. Look for `[data-inspector-row="positionRow"]`
and expand its open shadow root to see X and Y. If the row is still inside the
board's shadow root, check that the board and sidebar share one `DesignEditorProvider`.
See [Debug a moved row](UI.md#debug-a-moved-row).

## Build an editor for your product

This ticket editor uses the SDK for the document, history and autosave. Your
product owns the controls. Replace `App.tsx` with this example:

```tsx
import { createDesignBoard, DesignEditorProvider } from '@asyra/design/react'

const ticket = {
  id: 'ticket',
  node: { name: 'Ticket', fields: { status: 'open' } }
} as const

const { Board, useDesignEditor } = createDesignBoard({
  extensions: [ticket],
  actions: {
    addTicket: {
      label: 'Add ticket',
      run(editor) {
        const id = editor.createNode(ticket, { x: 40, y: 40, width: 160, height: 80 })
        if (id) {
          editor.select([id])
          console.log('Created ticket', id, editor.getElementProperties(id, ['status']))
        }
      }
    }
  }
})

function Toolbar() {
  const editor = useDesignEditor()
  return <nav aria-label="Ticket tools">
    <button disabled={!editor} onClick={() => editor?.runAction('addTicket')}>Add ticket</button>
    <button disabled={!editor} onClick={() => editor?.undo()}>Undo</button>
  </nav>
}

export default function App() {
  return <DesignEditorProvider>
    <Toolbar />
    <main style={{ height: '70vh' }}>
      <Board hideUI storageKey="tickets" />
    </main>
  </DesignEditorProvider>
}
```

Click **Add ticket** once. The ticket appears selected, and the Console shows
its ID and `{ status: 'open' }`. Click **Undo** and the ticket disappears.
When you split this example into files, export the configured `Board` and
`useDesignEditor` together so the toolbar retains the `addTicket` type hint.

**If the button stays disabled**, the hook is waiting for its board. Check the
provider around both components. To see a startup failure, add
`onMountError={error => console.error(error.message)}` to `Board`. To debug a
click, put a breakpoint in `addTicket.run` and inspect the returned ID and
properties. Keep the same node ID and definition when reopening saved tickets.
See [custom node fields](#store-a-domain-node) and [feature availability](#disable-editing-features-or-hide-the-built-in-ui).

## Integration reference

Find [editing commands and feature switches](./FEATURES.md), the
[UI composition guide](./UI.md) and [release notes](./RELEASE_NOTES.md).
Server-rendered React pages mount the editor after hydration. Reserve space on
the parent for a stable layout.

### Access the editor

For a toolbar or panel in another React file, share the board with a
`DesignEditorProvider`. Read the nearest board with `useDesignEditor()`.
Each provider owns one board binding and its consumers see `null` while
waiting for that board. See [Place and compose Design components](UI.md) for
a two-file example and the replacement and cleanup lifecycle.

Use `onMount` for initialization or when your product coordinates several
independent boards. The callback receives each ready editor once, including
a replacement when the board key changes.

```tsx
<AsyraDesign onMount={editor => editor.zoomFit()} />
```

For built-in commands, import `useDesignEditor` directly. For custom actions,
define the board once at module scope. Its hook infers action names from the
same options used to mount it. Each mounted instance still has its own provider.

```tsx
// ticket-board.ts
import { createDesignBoard } from '@asyra/design/react'

export const { Board, useDesignEditor } = createDesignBoard({
  extensions: [{
    id: 'ticket',
    actions: {
      addTicket: {
        label: 'Add ticket',
        run(editor) { editor.drawRectangle({ x: 40, y: 40, width: 160, height: 80 }) }
      }
    }
  }]
})
```

```tsx
// TicketToolbar.tsx
import { useDesignEditor } from './ticket-board'

export function TicketToolbar() {
  const editor = useDesignEditor()
  return <button disabled={!editor} onClick={() => editor?.runAction('addTicket')}>Add ticket</button>
}
```

Render `<TicketToolbar />` and the exported `<Board />` under the same
`<DesignEditorProvider>`. TypeScript completes `addTicket` and flags a typo in
the toolbar file. The hook returns `null` while the board is starting.
Pass `onMountError={error => setMessage(error.message)}` to either React
board to display a startup error. For example, a missing UI target names both
the row and the requested host. Correct the options to retry, and clear the
message in `onMount`. Without a handler the browser reports the error.

The configured `Board` also accepts a per-instance document or collaboration
session. Both instances share action types and registrations. Give each board
with sibling controls its own provider.

```tsx
<Board options={{ document: ticketSnapshot }} />
<Board storageKey="another-ticket" />
```

### Local autosave

The same option works with `createDesign(container, { storageKey: 'my-board' })`.
Committed edits, Undo and Redo are saved automatically. Reset clears the saved
board. Existing localStorage snapshots under the same key migrate on first open. The SDK validates the snapshot and waits for a successful IndexedDB import before removing the old value. New edits write only to IndexedDB. Use separate keys for independent boards. For a shared board, use the
collaboration service, which owns persistence for all participants.

### Choose an integration

| Product requirement | Starting point | Host responsibility |
| --- | --- | --- |
| Embed the Design app's vector, text, layer and appearance tools | React 19 component or the web component below | Size the container and choose a storage key for local autosave |
| Build branded controls for the full workspace | Pass a container to `createDesign(container, { hideUI: true })` | Call `editor.common` and subscribe to the keys in `editor.observeKeys` |
| Ship a separately installed tool and its controls | Supply an extension with actions and UI groups | Choose placement and apply each customer's feature availability |
| Add drawing to an existing HTML canvas | Pass that canvas to `createDesign(canvas)` | Use the lightweight rectangle, selection and history API |
| Add a persistent domain node with rectangle or oval geometry | Register a node extension | Give the type and fields stable IDs across document versions |
| Implement custom pointer gestures or a new renderer | Compose the underlying framework directly | Own input handling and rendering |
| Collaborate on a shared document | Configure `collaboration` with a file ID and endpoint | Operate the collaboration and persistence services, authorize access and measure the intended load |

### JavaScript

Place a sized container in your page. The SDK mounts into an open shadow root in the host document. Each workspace owns its own runtime and history. Composed events reach the host, so scope global shortcuts to avoid handling editor input twice.

```html
<main id="board" style="height:70vh"></main>
```

In your browser module, mount the workspace and keep its promise for later.

```js
import { createDesign } from '@asyra/design'

const boardReady = createDesign(document.getElementById('board'), {
  storageKey: 'my-board'
})
```

Your bundler serves the workspace assets. Inside an async event handler,
use `const editor = await boardReady` to access the editor. When the host
removes this view, await `editor.destroy()` in its cleanup handler.
A host using custom elements can import `@asyra/design/element` and place
`<asyra-design></asyra-design>` in its HTML. Both entries mount the workspace from
`apps/asyra-design`. It includes Select, Rectangle, Oval, Pen and Text,
path and text editing, the layer tree, grouping and hierarchy changes,
the property inspector, fills and strokes, gradient handles, pan, zoom,
keyboard shortcuts and Undo/Redo. Each editor owns its input, canvas,
menus and styles. The embedded workspace omits the conversation panel,
its shortcut and its agent runtime.

A host can put existing app commands in its own toolbar order. The buttons,
`runAction` and direct editor methods use the app's selection, history and viewport.

```js
import { createDesign } from '@asyra/design'

const editor = await createDesign(container, {
  toolbar: [
    'rectangle',
    'group',
    'ungroup',
    'deleteSelectedElement',
    'zoomFit',
    'undo'
  ]
})
await editor.runAction('zoomFit')
```

### Angular

```ts
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core'
import '@asyra/design/element'

@Component({
  selector: 'app-root',
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: '<asyra-design></asyra-design>'
})
export class App {}
```

The browser element starts a Design editor at its position and releases the
session on removal. Each instance owns a design document and its own history.
To move a live editor between containers with its selection and undo history,
use the browser's `parent.moveBefore(editorElement, null)`. The workspace stays in the host document. Await teardown before reusing a detached host.

Inside a sized panel the editor fills its content area and follows resizes
automatically. Without a definite parent height it uses the visible
viewport height. As the sole content of a page it fills the viewport by
default. Application-defined margins and padding are respected. The toolbar
and drawing surface share the available space.

Choose a drawing tool in the toolbar, then draw on the canvas.

Pass the initial `options` property to customize the actions and toolbar.
In React 19 pass the object as `options={options}`. A JavaScript host can assign the same object to the element’s `options` property.
The native element emits `design-ready` with the editor in `event.detail`
and exposes the mounted instance through its `editor` property.

## Mount on an existing container or canvas

```js
import { createDesign } from '@asyra/design'

const editor = await createDesign(container)
```

Set the container height to choose the size. Call `await editor.destroy()` to
release it. A container gets the full workspace. Passing an existing HTMLCanvasElement
selects the lightweight Rectangle/Select API and preserves the borrowed canvas
on disposal. In TypeScript, a known container such as an `HTMLDivElement`
exposes the workspace methods. With a general `HTMLElement`, narrow the
returned editor with `'toolGroups' in editor` before calling workspace methods.

For example, narrow a DOM lookup before mounting the full workspace:

```ts
import { createDesign } from '@asyra/design'

const host = document.getElementById('board')
if (!(host instanceof HTMLDivElement)) throw new Error('Expected <div id="board">')
const editor = await createDesign(host)
editor.getUI('positionRow')
```

If the host moves during initialization, retry mounting after the move settles.
If a resource fails to load during a reset, retry `await editor.reset()` on the
same editor. Feature changes issued during a reset apply to the reopened session.

## History and keyboard ownership

By default every editor owns a separate transaction history. Omit `factory`
for independent boards. To supply your own, use a compatible `@asyra/factory`
build that includes `bindTransactionEvents` and `stageRuntime`. Keep the
instance stable for the lifetime of the editor, including React renders.
The same options work on a borrowed canvas and with `attachDesignTools`.

```js
import { Factory } from '@asyra/factory'
import { createDesign } from '@asyra/design'

const factory = new Factory()
const editor = await createDesign(container, { factory })
const restore = editor.unregisterShortcut('Mod+KeyZ')
// The host can now handle Cmd+Z and Ctrl+Z. Toolbar and API actions still work.
await editor.undo()
restore()
```

Use physical keyboard codes such as `KeyR`, `Shift+Digit1`, or `Mod+Shift+KeyZ`.
Single letters and digits are accepted. Modifiers match exactly. `Mod` matches
either Meta or Ctrl. Use `Meta`, `Ctrl`, `Alt` and `Shift` for explicit chords.
Each call affects only this editor, survives document changes and returns an
idempotent restore function. Restore every registration to re-enable a chord.
The editor leaves the matching key event to the host and browser. Call
`preventDefault()` in your own handler when you replace the browser action.

> **Shared Factory risk.** You can pass one instance to multiple editors.
> They share undo, redo, transaction state and data channels. A later mount
> can redirect replay to its own document. Undo can affect another editor
> or fail. Reset, document replacement or destruction can clear history,
> registrations and subscriptions still needed by a sibling. This can lose
> unsaved work. Save each document before teardown. Use separate instances for
> independent boards and call the editor's own history methods to respect its
> permissions and active gestures.

### Manage shortcuts in one editor

Use the editor directly to run a command without installing a window listener.

```js
const restoreUndo = editor.overrideShortcut('Mod+KeyZ', async () => {
  if (canEdit()) await editor.undo()
})
const removeSave = editor.registerShortcut('Mod+Shift+KeyS', async () => {
  await saveDocument(editor)
})

// When the host feature closes
removeSave()
restoreUndo()
```

Handlers receive the native `KeyboardEvent` and run once per physical press.
The Input System prevents the browser action and skips the App command for
a custom handler. It ignores composition, editable fields and repeated
keydown events. Keyboard focus selects the editor. Keep permission checks
in host commands and use the public editor methods for edits.

| Method | Effect |
| --- | --- |
| `registerShortcut(chord, handler)`, `registerShortcuts({ KeyQ: handler })` | Install a host command. An existing active host handler rejects the entire batch. |
| `overrideShortcut(chord, handler)`, `overrideShortcuts({ KeyR: handler })` | Replace the active handler or App behavior until restored. |
| `unregisterShortcut(chord)`, `unregisterShortcuts(['KeyR', 'KeyT'])` | Release those chords to the host or browser. |
| `onShortcut(chord, listener)`, `offShortcut(chord, listener)` | Observe an eligible keydown without replacing the action. The first returns a removal function. The second returns whether it removed a listener. |
| `getShortcut(chord)`, `hasShortcut(chord)` | Look up active host commands. A combined Mod lookup returns a handler only if Ctrl and Meta resolve to the same one. |
| `getShortcuts()` | Inspect host settings by normalized physical chord. A released chord has an undefined handler. |
| `getShortcutBindings()` | Read snapshots of underlying Input System keyboard mappings, including event names, keys, modifiers and modes. Held mappings group keys and let the App decide which commands to run. |
| `resetShortcut(chord)` | Remove all host commands and releases for that chord. Listeners remain. |
| `clearShortcuts()` | Remove all host settings and listeners and restore App defaults. |

Register, override and unregister return a function that removes only that
call's changes. Cleanup order is independent. For example, overriding
`Ctrl+KeyZ` after `Mod+KeyZ` leaves the Meta binding intact. Prefer
`overrideShortcut` when replacing an App command. Both registration methods
take precedence over App mappings. No settings are written to the document.

## Customize the tools

For a React button used in one place, its `onClick` can call an editor method
directly. Register a named action when several controls should share the command
or the host needs to disable it by ID. Either button can display inline SVG or
an image. See [two complete React icon button examples](UI.md#add-a-custom-react-button).

Pass an ordered toolbar list to choose the built-in controls and add your own
named actions. A callback receives the same Design tools as the host. For
example, inserting a card below creates one undoable rectangle.

```js
const options = {
  actions: {
    card: {
      label: 'Add card',
      run(tools) {
        tools.drawRectangle({ x: 40, y: 40, width: 160, height: 80 })
      }
    }
  },
  toolbar: ['select', 'card', 'undo', 'redo']
}
```

Call `await editor.runAction('card')` to run that action from your application.
The default toolbar includes actions from action-only extensions in declaration order. Extensions with UI groups render their own controls.
An extension can export an object with its own `actions` and be shared across
products. Install one or more in a single call:

```js
const editor = await createDesign(container, {
  extensions: [cardTools, reviewTools]
})
```

Each extension receives the same workspace tools. Built-in feature IDs are
reserved. Use a unique action ID such as `insertBadge` and include that ID in
the toolbar. Reusing a built-in ID (including `group` or `fills`), or another
action's ID, fails at startup.

### Move a row into an existing container

Move a built-in row by naming its host element. Position moves into the
toolbar below. Dimension stays in its usual place.

```tsx
import { AsyraDesign } from '@asyra/design/react'

export function Board() {
  return <>
    <aside id="my-toolbar" />
    <AsyraDesign moveUITo={{ positionRow: 'my-toolbar' }} />
  </>
}
```

The target is an HTML element ID (use `my-toolbar` without a leading `#`).
In DevTools, inspect `#my-toolbar [data-inspector-row="positionRow"]` in
the host document and expand the row's **open shadow root** to see its
`data-inspector-field` inputs. A document-level `querySelector` stops at
that boundary. See [Debug a moved row](UI.md#debug-a-moved-row).

For explicit group ordering, import the row definitions from Design.
They describe the controls and their fields. Use the same definitions in a
plain JavaScript editor or in the React component's `options.ui`.

```js
import { createDesign } from '@asyra/design'
import { positionRow, dimensionRow } from '@asyra/design/inspector-rows'

const editor = await createDesign(container, {
  ui: [positionRow, dimensionRow],
  moveUITo: { [positionRow.id]: 'my-toolbar' }
})
```

React accepts `hideUI`, `disabledFeatures`, `moveUITo`, `toolbar`,
`panels` and `storageKey` directly. A direct prop overrides the same key in
`options`. Change presentation or feature props to update the current board.
Changing `storageKey` opens the corresponding board instead. In plain JS,
`editor.setPresentation({ panels: { layers: false } })` replaces the current
presentation settings; omitted keys return to their defaults.

Each row has one set of controls and follows the current selection.
Changing `moveUITo` moves the rows on the mounted React board. Remove an
entry to return that row to the inspector. In JavaScript use the same
initial options and pass the full map for later changes:

```js
editor.toolGroups.moveUITo({ positionRow: 'my-toolbar' })
editor.toolGroups.moveUITo({}) // Return Position to the inspector.
```

Each target must already exist in the host document. An unknown
group or missing element reports its ID. With `hideUI: true`, external
controls stay available and default inspector slots are hidden.

Use `disabledFeatures: ['geometry']` to block geometry edits. When you install
a row through `ui`, its ID also appears in `editor.features`, so you can make
that row read-only independently with `disabledFeatures`. The editor owns Undo and Redo
for edits from either location.

### Insert a control between X and Y

Call `editor.getUI('positionRow')` on a container editor, including the editor
received by React's `onMount`. Its `items` exposes X and Y; Dimension exposes
width and height. Both rows ship with Design and work in their default position.

Bind a numeric field to a registered node and insert it between X and Y.
The SDK reads the selected node, applies edits and follows Undo and Redo.

```js
import { createDesign, numberField } from '@asyra/design'

const marker = { id: 'marker', node: { name: 'Marker', fields: { abc: 0 } } }
const editor = await createDesign(container, { extensions: [marker] })
const position = editor.getUI('positionRow')
const z = numberField(marker, 'abc', { label: 'Z' })
const removeZ = position.insertAt(1, z)

const id = editor.createNode(marker, { x: 10, y: 20, width: 50, height: 40 })
if (id) editor.select([id])
```

Indices start at zero. Use the row length to append, `removeAt(index)` to
remove the current item at a position, or `removeZ()` to remove only your
own insertion. The field displays one selected marker's value and becomes
read-only when its feature is disabled. `editor.updateSelectedNodes(marker,
{ abc: 12 })` edits the selection in a single command when every selected
element is a marker. Document snapshots include the field value.

For example, a host that already has a numeric control descriptor can choose
the complete order or insert just its contribution:

```js
const position = editor.getUI('positionRow')
position.setItems([position.items.x, myCustomZ, position.items.y])
```

Independent extensions can use the smaller operation:

```js
const removeZ = position.insertAfter(position.items.x, myCustomZ)
// On extension teardown:
removeZ()
```

The template owns the grid, spacing, label and number input. Moving Position
with `moveUITo` moves all its current controls together. For a different
layout or a custom DOM component, use a [host-mounted UI group](#mount-extension-ui).

A numeric descriptor connects the control to your model. For a board with
a registered `marker` node and numeric `abc` field, this example edits one
selected marker. It refreshes on selection and committed changes, including Undo:

```js
function selectedValue() {
  const ids = editor.getSelection()
  if (ids.length !== 1) return null
  const value = editor.getElementProperties(ids[0], ['abc'])?.abc
  return typeof value === 'number' ? value : null
}

const myCustomZ = {
  kind: 'number',
  id: 'markerDepth',
  label: 'Z',
  getValue: selectedValue,
  subscribe(notify) {
    const offSelection = editor.observe('elementSelection', notify)
    const offEdit = editor.common.transaction.subscribeToTransactionStatus(event => {
      if (event.status === 'committed' && event.changeCount) notify()
    })
    return () => { offSelection(); offEdit() }
  },
  setValue(abc) {
    if (selectedValue() !== null) {
      editor.common.element.updateElementProperties(editor.getSelection(), { abc })
    }
  }
}
```

Returning `null` displays an unavailable input. The descriptor's subscription
is active while its control is mounted. Its write callback owns the edit.
Row composition is local to each editor and survives `reset()`. Saving a board
stores the resulting document values. The host supplies the UI composition
when it opens another editor.

Each item ID must be unique within its row. Relative insertion places the item
immediately after its anchor. The returned removal function is idempotent.
`setItems` replaces the whole order and retires earlier removal functions.
An invalid item, missing anchor, or duplicate ID leaves the row intact.

### Store a domain node

Supply a node definition alongside its actions. Here each approval has its
own persisted type and status. Drawing, selection, geometry and history use
the workspace's existing commands.

```js
const approval = {
  id: 'approval',
  node: {
    name: 'Approval',
    shape: 'oval',
    fillColor: '#e24989',
    fields: { status: 'pending', reviewed: false }
  },
  actions: {
    insertApproval: {
      label: 'Add approval',
      run(editor) {
        editor.common.element.createElement({
          type: 'approval',
          workspacePosition: { x: 140, y: 100 },
          width: 100,
          height: 60,
          fields: { reviewed: true }
        })
      }
    }
  }
}

const editor = await createDesign(container, {
  storageKey: 'reviews',
  extensions: [approval]
})
await editor.runAction('insertApproval')
```

Choose a unique alphanumeric node ID starting with a letter. Field names may
also use underscores after the first letter. Supply string, finite number or
boolean defaults. The current built-in geometries are `rectangle` (default)
and `oval`. Use `editor.common.element.updateElementProperties([id], {
status: 'approved' })` to edit a node. Read its fields with
`editor.getElementProperties(id, ['status'])`.

Install the same definition whenever opening the document. Disable its tools
with `await editor.setDisabledFeatures(['approval'])`. Existing approvals
retain their geometry, selection and readable fields. Creation, extension
actions and writes to approval-specific fields are blocked until re-enabled.

Use the same node definition for inspector bindings. These fields display the
selected node, write through its editor, and follow Undo and feature changes.

```js
import { textField, booleanField } from '@asyra/design'

editor.getUI('positionRow').setItems([
  textField(approval, 'status', { label: 'Status' }),
  booleanField(approval, 'reviewed', { label: 'Reviewed' })
])
```

### Mount extension UI

An extension can supply actions and one or more UI groups. Give each group a
stable ID, a placement and a synchronous mount function that releases its
listeners and DOM on cleanup. Create DOM in the supplied container's document.
Use the editor passed to that mount for commands and narrow subscriptions.

```js
const extension = {
  id: 'navigationTools',
  actions: { fit: { label: 'Fit drawing', run: editor => editor.zoomFit() } },
  ui: [{
    id: 'navigation',
    label: 'Navigation',
    placement: 'properties.top',
    mount({ container, editor }) {
      const button = container.ownerDocument.createElement('button')
      button.textContent = 'Fit drawing'
      button.onclick = () => editor.runAction('fit')
      container.append(button)
      const stop = editor.observe('disabledFeatures', () => {
        button.disabled = !editor.isFeatureEnabled('fit') || !editor.isFeatureEnabled('zoomFit')
      })
      return () => { stop(); button.remove() }
    }
  }]
}
const editor = await createDesign(host, {
  extensions: [extension],
  moveUITo: { navigation: 'my-toolbar' }
})
```

An extension can declare a unique feature ID. Pass that ID in `disabledFeatures` to disable its actions and keep its panels visible and read-only in their current targets. Renewing access re-enables the same controls. For a transient command palette that should disappear, declare `disabledBehavior: 'hide'` on that group. The same option works at creation and during a session. For example, a host can apply a subscription change with `await editor.setDisabledFeatures(paid ? [] : ['navigationTools'])`. If a tool group fails to mount during activation, the promise rejects and the previous feature policy remains active. Fix the mount and retry the same list. This replaces the entire disabled list. Include any other features the host wants to keep disabled. In React, update the option on the existing component:

```jsx
<AsyraDesign options={{ extensions: [extension], disabledFeatures: paid ? [] : ['navigationTools'] }} />
```

Built-in outlets are `properties.top`, `toolbar.top` and `selectionMenu`
(visible with a selection). Create the target element in the host document
before opening the board. To change it later, call
`editor.toolGroups.moveUITo({ navigation: 'other-toolbar' })`. Passing
`{}` restores each group's declared placement. To bind a DOM element directly,
use `const release = editor.toolGroups.mount('navigation', element)` and call
`release()` when finished. A group with `placement: 'manual'` waits for a
host target. External mounts also work with `hideUI: true`.

For a draggable toolbar, move the host container using the application's own
pointer handlers and CSS. Its mounted controls follow it automatically. The
host can store the container position as a user preference.

### Build the controls in your own UI

Mount the full workspace on a container and set `hideUI`. The following
example connects a host button and a selection label using ordinary DOM APIs.

```js
import { createDesign } from '@asyra/design'

const editor = await createDesign(document.querySelector('main'), {
  hideUI: true
})
document.querySelector('#insert-label').onclick = () =>
  editor.createText('Label', { x: 32, y: 40, width: 160, height: 40 })

const stop = editor.observe('elementSelection', (ids) => {
  document.querySelector('output').textContent = Array.from(ids).join(', ')
})
// When the host unmounts:
const close = async () => {
  stop()
  await editor.destroy()
}
```

`getLayers()` returns the workspace ID, ordered layer IDs and per-layer data.
`getElementProperties(id, fields?)` reads computed properties, including
fill and stroke records with the IDs used for editing. Use `observe(key, fn)`
for a current value and subsequent updates. Read `editor.observeKeys` for the
complete read-only list accepted by this workspace. It is built at startup from
registered sources and refreshed when the session is replaced. Disabling an
editing command keeps its readable document properties available. Examples include
`elementDataMap`, `flattenedElementIds`, `elementSelection`, `primaryTool`,
`hoveredElementId`, `viewportPosition`, `zoom`, `fills`, `strokes` and `collaboration`.
Observations survive reset, and unsubscribe or destroy releases them.
For a one-time read of the current interaction state, call
`editor.common.systemContext.getSnapshot()` on the workspace editor.

### TypeScript field completion

Declare node definitions with `as const satisfies WorkspaceExtension` to preserve their
field names in reusable modules. Inline registrations work too. Both `createDesign`
and a configured React board's `onMount` and `useDesignEditor()` infer the installed fields.

```ts
const ticket = {
  id: 'ticket',
  node: { name: 'Ticket', fields: { estimate: 0, approved: false } }
} as const satisfies WorkspaceExtension

const editor = await createDesign(host, { extensions: [ticket] })
const values = editor.getElementProperties(id, ['width', 'estimate', 'approved'])
values?.estimate?.toFixed() // number when present on this element
```

| API | Names available in the editor |
| --- | --- |
| `getElementProperties(id, fields)` | Built-in computed fields and fields declared by installed nodes. The result contains the requested keys. Omit the list to read all available fields. |
| `updateElement` and `common.design.editDesignElement` | Geometry and text fields accepted by the Design edit command. Use `updateSelectedNodes` for a specific custom node. |
| `common.element` | Installed element types, node-specific creation fields, computed property updates and typed fill, stroke and vector record patches. |
| `common.design.readDesignContext` | The context reader's supported columns. Use `getElementProperties` for custom node data. |
| `observe`, `features`, actions and UI | Each board's registered observations, features, commands and controls. |
| Host and document identifiers | DOM IDs, storage keys, room IDs, element IDs and user content are supplied at runtime. |

A field can be absent on a particular element. If installed nodes declare the same
field with different scalar types, narrow its value before using it. Annotating a
registration as a broad dictionary discards the literal names available to TypeScript.
A settings variable annotated as `WorkspaceOptions<'ticket'>` retains the node ID.
Its custom fields can be read by name and their values have type `unknown`.
Use `const settings = { extensions: [ticket] } satisfies WorkspaceOptions<'ticket'>`
to preserve field completion and spelling checks when sharing settings across files.

An independent `WorkspaceExtension<'addTicket', never, 'ticket'>` can create its own
`ticket` inside an action. If the action also needs the exact field names and types, use
`satisfies WorkspaceExtension<'addTicket', never, 'ticket', readonly [typeof ticket]>`
to give those action callbacks the same field checks before a host installs the extension.

Text creation, marquee bounds and path anchors use workspace coordinates.
`moveElements` takes absolute element positions in their parent.
`zoomTo(scale, center)` and gradient handle commands take pixel coordinates
relative to the embedded viewport. A gradient stored through `updateFill`
uses normalized gradient handles and stops. `moveLayers` takes ordered
element IDs, a target parent ID and a target insertion index.
The [feature map](./FEATURES.md) lists each editing command and availability flag.

Applications that already manage their own `createCanvas(target)` binding
can call `await attachDesignTools(binding)` from this package. That entry
provides the tools directly. The caller owns the UI and calls
`await binding.destroy()` to release the session.

## Document and collaboration settings

Choose one persistence owner: `storageKey` for browser autosave, `document` for a host-managed snapshot, or `collaboration` for a server-owned document. Omitting all three opens a temporary board. Subscribe to this editor's local save state to display progress and offer a retry after a failed write. Retry persists the current board, including edits made since the failure.

```js
const stop = editor.observe('localSave', state => {
  status.textContent = state ?? ''
  retry.hidden = state !== 'failed'
})
retry.onclick = () => editor.retrySaving()
```

The callback immediately receives `'saved'`, `'saving'` or `'failed'` on a keyed local board, and `null` on a temporary or collaborative board. Call `stop()` when removing the status control. In a collaborative session, `retrySaving()` delegates to the collaboration recovery service.
On the React or web component, a new `options.document` reference opens a
fresh editor, as does a change to the storage key or collaboration endpoint, file ID or actor
ID. Save pending edits before switching. Keep the snapshot reference stable
during unrelated renders. Wait for `design-ready` or read the current
element's `editor` after readiness before sending commands. A feature-only
update keeps the live editor. For two empty boards with no snapshot or room
identity, give the React component a different `key={boardId}`.

Register extensions, actions and UI definitions at mount. Keep those definitions
stable across renders, for example by declaring them at module scope.
Use `disabledFeatures` to switch their availability immediately. To install a
different catalog, save your edits and mount a fresh board with a new React
`key` and the saved document or the same storage key. Changing the catalog on
the running board produces a console warning and retains its installed catalog.
Supply the original node definitions when reopening a custom-node document.
An unregistered type in the load error identifies the definition to restore.

For a shared document, supply its service and identity at startup:

```js
const editor = await createDesign(container, {
  collaboration: {
    endpoint: 'wss://design.example.com/collaboration',
    fileId: 'board-7'
  }
})
```

Use the Design app's collaboration server and document persistence backend.
Configure the server to allow the host application's origin. The server owns
the shared document and recovery. Each editor generates its own actor ID by
default.

To hide a panel, pass `panels: { layers: false }` or
`panels: { properties: false }`. Set `toolbar: false` to hide the toolbar.
Workspace actions can use `setTool`, `drawRectangle`, `drawOval`, `select`,
`getSelection`, `updateElement`, `group`, `ungroup`, `undo`, `redo` and
`save`. The app owns validation and document history.

### Disable editing features or hide the built-in UI

```js
import { createDesign } from '@asyra/design'

const editor = await createDesign(container, {
  disabledFeatures: ['text'],
  hideUI: true
})
```

Omit both options for the complete default workspace. The custom element accepts
the same object through its `options` property before connection.

A disabled feature stays registered and its code stays in the bundle.
For example, disabling `fills` blocks fill edits in the built-in Inspector
and through SDK commands called by custom controls.
Existing fills still render, load and save. A custom Inspector can keep reading
them through `editor.observe('fills', listener)`.

| Question | Workspace API |
| --- | --- |
| Which feature IDs does this editor accept, including disabled IDs and registered extensions? | `editor.features` |
| Can the user choose the pen tool now? | `editor.isFeatureEnabled('pen')` |
| Is the pen the active tool? | `editor.getTool() === 'pen'` |

`setDisabledFeatures(ids)` replaces the **entire** disabled list on the mounted
editor. Keep every restriction that still applies in the next array:

```js
// Text editing stays disabled while fill editing is switched off and back on.
await editor.setDisabledFeatures(['text', 'fills'])
await editor.setDisabledFeatures(['text'])

// Enable all registered features.
await editor.setDisabledFeatures([])
```

The document and collaboration connection stay open during these changes.
Custom controls can subscribe with `editor.observe('disabledFeatures', listener)`.
TypeScript users can import `WorkspaceFeature` for built-in workspace IDs.

The full workspace accepts these feature IDs:

- Primary tools: `select`, `rectangle`, `oval`, `pen`, `text`. Pen includes
  path editing. Text includes the inline editor and typography fields.
- Commands: `undo`, `redo`, `group`, `ungroup`, `deleteSelectedElement`, `reset`.
- Gestures: `hoverElement` (element hover feedback), `moveElements` (canvas drag), `moveLayerHierarchy` (Layers drag),
  `pan`, `zoom` (wheel zoom), `zoomFit`.
- Property edits: `geometry` (numeric position, dimensions and rotation),
  `fills` (including gradient controls), `strokes`, `lock`, `visibility`, `rename`.
- IDs of actions registered by the host or its extensions.

A borrowed canvas supports `select`, `rectangle`, `undo`, `redo` and its
registered action IDs. The editor reports a null tool when no tool is active.
Selection produced by an enabled editing command, such as grouping, belongs
to that command. General geometry and appearance controls can still operate
on objects originally created by a disabled tool.

`hideUI: true` hides the toolbar, panels, context menu and session notices.
Active tools retain their canvas feedback and inline text input. Keyboard
commands and the SDK continue to work. Hosts can observe `collaboration` and show their own recovery controls when
`recoveryAvailable` is true. Await `retrySaving()` to persist and reopen the
session, or call `downloadRecoveryFile()` to export its recovery document.

See the [feature map](./FEATURES.md) for each editing entry, shortcut and document flow.

## Compose a workspace with JSX

Use React 19 and React DOM 19 in the host. This example adds a ticket tool
and an Undo button. Focus the canvas, press J, then click the canvas to place a ticket.

```tsx
import {
  DesignEditorProvider, Design, Node, Toolbar, Tool, Action, Properties, useSelection
} from '@asyra/design/react'

const ticket = { id: 'ticket', node: { name: 'Ticket', fields: { status: 'Open' } } }

function SelectionCount() {
  const ids = useSelection()
  return <span>Selected {ids.length}</span>
}

export default function App() {
  return (
    <DesignEditorProvider>
      <header>
        <Toolbar>
          <Tool id="select" />
          <Tool id="place" label="Ticket" shortcut="KeyJ"
            onPointerUp={({ editor, point }) => {
              editor.createNode(ticket, { ...point, width: 200, height: 100 })
            }}
          />
          <Action id="undo" />
        </Toolbar>
      </header>
      <Design style={{ height: 600, display: 'block' }} options={{ hideUI: true }}>
        <Node id={ticket.id} {...ticket.node}
          component={({ fields, update }) => (
            <button onClick={() => update({ status: 'Done' })}>
              {fields.status}
            </button>
          )}
        />
      </Design>
      <Properties><SelectionCount /></Properties>
    </DesignEditorProvider>
  )
}
```

`Toolbar` and `Properties` render as divs in JSX order. Use your own layout,
`className` or `style` without a target ID. Wrap siblings in one `DesignEditorProvider`
per editor. Inside `Design` the editor scope is already available. Context menus
and popups keep their canvas positioning.

Declare each `Node` directly under `Design` or in a fragment. Its ID, field
defaults and geometry enter the native catalog once. Change the workspace
`key` to open different initial options or schemas. To keep local Hook state
across parent renders, pass a stable component such as `component={Ticket}`.
Type its props with `NodeProps<{ status: string }>`. Views use portals under
your providers, retire offscreen and are excluded from native image export.
Save durable values through `update` so native Undo and persistence apply.

Children mount after editor readiness. `useEditor()` returns the nearest
workspace editor. `useSelection()` subscribes to its selected IDs. Place
React children in `Toolbar`, `Properties`, `ContextMenu` and `Popup`. Call
`editor.showPopup()` to open the popup. A Tool or Action without a handler
references a registered command. Supply `onPointerUp` or `run` to register
one. Render `<Shortcut command="rectangle" keys="KeyQ" />` to remap a
command or `<Extension value={plugin} />` to install a stable native
extension. Conditional removal releases that registration. Keep native
controls visible by omitting the hide setting.

## Customize one workspace

Pass a sized div typed as `HTMLDivElement`. A generic `HTMLElement` may also be a borrowed canvas. The shared customization API belongs to a full
workspace. The borrowed Canvas binding keeps its existing minimal contract.

```ts
import { createDesign, defineNode, defineExtension } from '@asyra/design'

const ticket = defineNode({
  id: 'ticket',
  node: { name: 'Ticket', fields: { status: 'Open' } },
  render(host, { fields, update }) {
    const button = host.ownerDocument.createElement('button')
    button.style.pointerEvents = 'auto'
    button.textContent = String(fields.status)
    button.onclick = () => update({ status: 'Done' })
    host.append(button)
  }
})

const controls = defineExtension({
  id: 'workflow',
  actions: [{
    id: 'details',
    label: 'Details',
    shortcut: 'KeyJ',
    run(editor) { editor.showPopup() }
  }],
  tools: [{
    id: 'place',
    label: 'Place ticket',
    onPointerUp({ editor, point }) {
      editor.createNode(ticket, { ...point, width: 200, height: 100 })
    }
  }],
  toolbar: ['select', 'place', 'details'],
  contextMenu: ['details'],
  popup: ['undo', 'redo']
})

const editor = await createDesign(container, {
  extensions: [ticket],
  customization: { shortcuts: { rectangle: 'KeyK' } }
})
const remove = editor.installExtension(controls)
const restore = editor.setShortcut('rectangle', 'KeyQ')

// Later, release only these contributions.
restore()
remove()
await editor.destroy()
```

Use the same `customization` object for JSON lists of command IDs, shortcuts
and startup `plugins`. The additional toolbar, properties, contextMenu and
popup accept ordered ID lists or `slots` callbacks receiving a DOM host,
the editor and a command button binder. Call `bindCommand(button, id)`
and release its return value on cleanup. Return a cleanup function for subscriptions. To replace native
chrome, hide it with `hideUI: true` and supply the desired controls. Keep extension IDs
unique. The ID `workspace` belongs to the mount configuration.

- Use `getCommands()` and `observeCommands(listener)` for shortcut help.
  `setShortcut` remaps the primary chord and updates native tool hints. It
  rejects collisions with declared primary chords and registered handlers.
  Secondary App gestures remain independent. Use the lower-level keyboard
  API for explicit overrides. Keep the returned release functions.
- `defineAction`, `defineTool` and `defineExtension` describe contributions.
  `registerAction`, `registerTool` and `installExtension` install them and
  return removers. `executeAction(id)` dispatches through the same command as
  the UI. Activate or stop custom tools with `activateTool` and `deactivateTool`.
  Tools receive onActivate, onPointerDown, onPointerMove, onPointerUp,
  onCancel and onDeactivate. Pointer points are in workspace coordinates.
- Register node schemas at startup. Use a view callback for host content,
  with pointer events enabled only on interactive children. The native App
  owns document edits and Undo. Register the schema again when reopening.
  Views are transient DOM, excluded from native image exports. They retire
  when offscreen or smaller than eight CSS pixels on either axis. A field
  or size change remounts the view. Return a cleanup function when needed.
- For React, import `renderWithRoot` from the same SDK and pass
  `render: renderWithRoot(createRoot, context => <Ticket {...context} />)`
  with your own `createRoot` from `react-dom/client`. The host controls the
  React runtime and supplies any required providers.

Design keeps its native rectangle and oval geometry and field validation.
Use the existing `extensions` catalog for schemas, inspector templates and
feature policy. Named connection ports are specific to Whiteboard.

## Repository integration

For a complete editor, use this package's native or React entry. Its typed
extension helpers use the same native definitions as SDK Components. Use
the shared React canvas only when you want to supply your own tool session.
Check the installed package version before using repository examples.
