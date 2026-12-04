<!-- Generated from sdk/whiteboard/README.md; edit the source and regenerate. External links may describe a newer revision. -->

# Asyra Whiteboard SDK

Embed the Whiteboard App in a browser product. Version **0.1.0**, MIT.
It includes drawing tools, text, sticky notes, arrows, frames, images, selection,
Figma-style transform handles, appearance controls, Undo/Redo and local autosave.
The workspace bundles the native canvas binding from SDK Components, runtime and CSS. React is optional.
Pass an attached, sized HTML container to `createBoard`. The editor mounts its
own canvas in the host document. No separate Canvas installation is needed.

Desktop Chrome is qualified for v0.1.0. Safari, Firefox, touch and stylus are not
yet qualified. Ordered collaboration requires a host service; general CRDT merging
and selective Undo are outside this version. Registry publication is deferred.

## Try it without writing application code

To build the archive from an Asyra source checkout, run these commands at the repository root:

```sh
yarn install --immutable
yarn turbo run build:whiteboard --filter=@asyra/whiteboard --concurrency=1
yarn workspace @asyra/whiteboard pack --out "$PWD/asyra-whiteboard-0.1.0.tgz"
```

Place the resulting archive in the example folder. Install the release archive and Vite in an empty folder, then launch the included
example. Node.js must already be installed. No API key or backend is needed.

```sh
npm init -y
npm install ./asyra-whiteboard-0.1.0.tgz vite@6
npx vite node_modules/@asyra/whiteboard/examples --host 127.0.0.1
```

The Whiteboard SDK is free for commercial use. No account or license key required. <a href="https://github.com/karote00/asyra/blob/main/sdk/whiteboard/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>.

Open the local URL printed by Vite. Choose Rectangle, drag on the canvas, then use
the right panel to change fill and border. Select an object and drag a + handle
to another object to connect them; drag an arrow endpoint to rebind or detach it.
Bound connections route around objects and update during dragging. Pinch to zoom
the canvas and scroll with two fingers to pan. Escape cancels a drag.
Press Shift+1 to fit all objects inside the canvas, clear of the visible controls.
Click the board title to rename it.
Use the fill eye icon to hide/show a fill while retaining its color and opacity.
Undo reverses your last edit. Edits save automatically; there is no confirmation
button. Longer writes show activity, and a persistent warning exposes details and
retry if storage fails. Reload restores the saved board. Browser storage belongs
to this browser profile and origin; export JSON
from the document menu to keep a portable copy. Changing the local server port
changes the storage origin. This repository does not publish the archive for you.
After a registry release, `npm install @asyra/whiteboard@0.1.0 vite@6` is equivalent.

### Edit a label on the canvas

Select a shape, sticky note or arrow and press Enter, or double-click the
selected object. Type directly on it. Enter inserts a line break, Cmd/Ctrl+Enter
accepts the label, and Escape discards the draft. An arrow leaves a gap behind
its label so the board shows through. Undo an accepted edit to restore the
previous text.

### Adjust a connection

Select a bound arrow and drag a segment beside the label to adjust its path.
Dragging the label itself moves the text along the arrow. Move a connected
shape to see the path recalculate, then select the arrow again. Escape during a drag
cancels it; Escape when idle clears the selection. A selected arrow is outlined
along its path. Choose **Reset route** in the inspector to return to automatic
routing, then Undo to restore your adjustment. See [Connection routing](#connection-routing)
for the stored fields and the equivalent SDK command.

## JavaScript quickstart

Give the attached host a height. Serve through a bundler such as Vite; opening
an HTML file directly with `file://` is unsupported.

```html
<div id="board" style="height: 640px"></div>
<script type="module" src="/main.js"></script>
```

```js
import { createBoard } from '@asyra/whiteboard'

const editor = await createBoard(document.querySelector('#board'), {
  storageKey: 'my-first-board',
  onError: (error) => console.error(error)
})

// Before removing the host during application navigation:
// await editor.destroy()
export { editor }
```

No storage option means temporary state. A storage key enables IndexedDB
checkpoint/journal recovery and durable image storage. Reuse a key to reopen its
board; do not pass an initial `document` when that key already contains data.
Each simultaneously mounted board needs its own key.

## React quickstart

Install `react` and `react-dom` in the host application. Import the optional entry:

```tsx
import { Board } from '@asyra/whiteboard/react'

export function App() {
  return (
    <Board
      options={{ storageKey: 'react-board' }}
      style={{ height: 640 }}
      onReady={(editor) => console.log(editor.getTitle())}
      onError={(error) => console.error(error)}
    />
  )
}
```

`Board` mounts after hydration, handles Strict Mode and awaits asynchronous cleanup.
Options are initial configuration for a mount. Change documents with
`editor.replaceDocument`, or use a new React `key` to create a new mount.
Await `editor.setReadOnly(true)` to cancel edits and return to selection.
Use `editor.updateUI(ui)` for live presentation changes. Keep a real
height on the host. `onReady` receives the public editor only after startup.
Mount errors appear in an accessible alert and are sent to `onError`.
An initial `options.signal` cancels pending startup or disposes a ready board;
React unmount also cancels startup and awaits owned cleanup. A cancelled startup
never calls `onReady`. Use a fresh signal when mounting again.

### Share the editor with React controls

Use one `BoardEditorProvider` per board. The hook returns `null` until the board
is ready and when it closes. Use `onReady` for the exact custom node types.

```tsx
import { Board, BoardEditorProvider, useBoardEditor } from '@asyra/whiteboard/react'

function SelectAll() {
  const editor = useBoardEditor()
  return <button disabled={!editor}
    onClick={() => editor?.select(editor.getIds())}>Select all</button>
}

export function Workspace() {
  return <BoardEditorProvider>
    <SelectAll />
    <Board style={{ height: 640 }} />
  </BoardEditorProvider>
}
```

## Typed domain nodes

A custom node uses a builtin rectangle, ellipse or sticky note and your scalar
fields. Its shape, clipboard, history and persistence use the same App pipeline.
Registration is required whenever loading its document; unknown types reject
without erasing the saved board. The container editor also supports interactive views and normalized
convex outlines. See the customization example below.

```ts
import { createBoard } from '@asyra/whiteboard'

const nodes = [
  {
    id: 'ticket',
    name: 'Ticket',
    shape: 'note',
    fields: { status: 'open', estimate: 0, approved: false }
  }
] as const
const editor = await createBoard(document.querySelector('#board')!, { nodes })
const id = editor.createNode(
  'ticket',
  { x: 80, y: 120, text: 'Ship the prototype' },
  { estimate: 3 }
)
editor.updateFields('ticket', [id], { status: 'done' })
const ticket = editor.getNode(id, 'ticket')
console.log(ticket?.fields.estimate) // number
const stop = editor.observeNode(id, () =>
  console.log(editor.getNode(id, 'ticket'))
)
// stop() unsubscribes. destroy() also releases subscriptions.
```

Field values are strings, finite numbers and booleans. Definitions establish their
types and defaults. `createNode` accepts a partial field record; `updateFields`
merges a partial record into canonical values. Unknown fields, wrong scalar types
and mixed-type batches reject before writes. A node's type cannot be changed.

## History and keyboard ownership

By default every editor owns a separate transaction history. Omit `factory`
for independent boards. To supply your own, use a compatible `@asyra/factory`
build that includes `bindTransactionEvents` and `stageRuntime`. Keep the
instance stable for the lifetime of the editor, including React renders.
A failed document replacement leaves the original history in place. A successful replacement starts a new history on the supplied Factory.

```js
import { Factory } from '@asyra/factory'
import { createBoard } from '@asyra/whiteboard'

const factory = new Factory()
const editor = await createBoard(container, { factory })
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

## Editing and observations

Drag from empty canvas to select visible, unlocked objects as soon as the
marquee touches a fill, stroke or text box. Empty corners of overlapping
bounds do not count. Hold Shift to toggle each hit relative to the
selection at drag start. Moving back out restores its original state. You
can select objects on a read-only board. Use `getSelection()` for the current
IDs and `observeSelection` to refresh a host control when selection changes.
Create, paste, duplicate and group each select their result in the same edit.
Undo restores the previous selection and Redo restores the result.

A drawing or marquee preview is transient. Press Escape to cancel the gesture
without creating a document edit. Await teardown before reusing the host so
in-flight clipboard and image operations can drain before their providers close.

`fillVisible` controls fill visibility independently of `fill` and `fillOpacity`.
For example, `editor.update([id], { fillVisible: false })` hides the fill while
preserving its settings through Undo, autosave, reload and export. Set it to
`true` to show the retained color. A color of `'none'` still means no color fill;
assign a color when enabling one through the API. The UI's Show fill action
initializes the node kind's default color for that explicit empty-color state.
Custom node style defaults may also set `fillVisible`.

- `create(kind, properties)`, `update(ids, properties)`, `remove(ids)` edit builtin
  nodes. Use `insertImage(blob)` for PNG/JPEG/WebP (up to 8 MiB), and `group(ids)` /
  `ungroup(id)` for groups. Invalid values throw; read-only editing is rejected.
- `select(ids)`, `setTool(tool)`, `rename(title)`, `undo()`, `redo()` share App behavior.
  During a pointer gesture, content mutations reject with a busy error; finish or
  cancel the gesture before issuing them. Tool, permission and history changes
  cancel transient previews before taking effect.
  `copy(ids)` returns portable clipboard nodes; `paste(nodes)` creates new identities.
- `getIds()`, `getSelection()`, `getNode(id)`, `getTitle()`, `getTool()`,
  `getSaveStatus()` and `getReadOnly()` read public state. Returned node data is copied.
- `observeIds`, `observeSelection`, `observeNode(id, listener)`, `observeTitle`,
  `observeTool` and `observeSaveStatus` notify changes and return an unsubscribe
  function. They do not fire immediately; read once before subscribing. A node
  observation does not rebuild unrelated nodes. Observer exceptions reach `onError`.
- `getDocument()` returns the portable document including image assets.
  `exportPng()` returns a PNG data URL. These are explicit whole-document operations;
  normal edits and observations do not serialize the board.
- `flush()` drains or retries pending journal writes. Await `destroy()` before
  removing or reusing the container. Disposal errors remain observable; keep a
  portable backup if a provider cannot persist. Browser unload cannot promise
  completion of asynchronous network writes.

### Connection routing

Automatic connections avoid object bodies. Dragging a bound orthogonal segment
switches to manual routing. Only the adjacent legs stretch. Dragging a terminal
leg leaves a short stub at the port. You can pull a line across a shape, including
its own target. Display, picking, labels and export use the same path.
Manual routes store one local midpoint per interior segment with `manual: true`
and alternating perpendicular tangents. Paths with diagonal leads store local
vertices marked `manual: "corner"` without tangents. Keep each list together on copy.
Endpoints stay on the target borders when objects move. The contextual
Reset route button clears manual adjustments; the public equivalent is
`editor.update([arrowId], { waypoints: [] })`.

`waypoints` accepts up to 256 local-space points. Each may include `tangent`, a
finite local-space angle in radians from `-Math.PI` to `Math.PI`. In automatic mode the prepared
route passes the point with an incident segment on the nearest world cardinal
axis. Rotation transforms the angle; uniform group scaling preserves it. Plain
points constrain position only. Covered preferences project to the nearest free
boundary without changing saved values. Undo, clipboard, autosave and reload
retain authored preferences, not generated bends. Physically enclosed ports
report a blocked connection. Preferred spacing may shrink in an open narrow gap;
objects remain hard obstacles. Global crossing minimization and shared-edge lane
layout are outside this single-connection router's contract.

## Host UI and accessibility

`ui: { hideUI: true }` hides default chrome while preserving the interactive canvas.
The built-in toolbar and inspector expose named controls. For browser tests,
locate a field by its accessible name, such as **Edit text**, and scope it to
the board region. The compact inspector omits redundant visible section titles.
After switching away and back, canvas shortcuts use the current modifier state.
Trackpad pinch keeps the point under the pointer in place. Rounded shapes retain
smooth fill and stroke in both the canvas and PNG.

Individual `toolbar`, `inspector` and `documentActions` flags can be false.
Set `ui.tools` and `ui.inspectorSections` to order and limit the native controls.
Supply nonempty arrays of unique IDs. Omit either list to restore its default.
These options control presentation only. They leave keyboard shortcuts and
command permissions unchanged. Each `updateUI` replaces the entire presentation.

```js
editor.updateUI({
  tools: ['select', 'hand', 'rectangle', 'arrow', 'note'],
  inspectorSections: ['stroke', 'position', 'text']
})
```

Tool IDs are `select`, `hand`, `rectangle`, `ellipse`, `note`, `text`, `draw`, `arrow`
and `frame`. Sections are `position`, `fill`, `stroke` and `text`. Selection rules
still apply. For example, a selection containing an arrow omits fill controls.

For a custom inspector, read the same computed field as the App. Values are in
document units. Opacity uses 0 to 1 and rotation uses radians. A field can be
`mixed`, `unavailable` or a shared `value`. Subscribe once and release on unmount.

```js
function showWidth(output, editor) {
  const refresh = () => {
    const field = editor.getInspectorValue('width')
    output.textContent = field.state === 'value' ? String(field.value) : field.state
  }
  refresh()
  return editor.observeInspectorValue('width', refresh)
}
```

Use `editor.update(editor.getSelection(), { width: 240 })` to commit through
normal validation and Undo. The editor's `signal` aborts when closing starts.
Await `destroy()` for completion. Replacement preserves the editor, active
observations and UI settings, including policy changes made during loading.

`label` names the workspace region for assistive technology. Builtin icon buttons have labels,
keyboard shortcuts and focus treatment. Scope host shortcuts to avoid handling editor events twice.

`slots: { header, footer, sidebar }` accepts functions `(container, editor)` which
mount host controls and optionally return cleanup functions. These are separate
grid tracks around the canvas, so they do not cover drawing tools. Use the host's
CSS and accessible buttons; keep sidebars narrow or hide them on small screens.
Register observations to keep controls current and return their cleanup. React
applications may render their own controls alongside `Board`, using `onReady` and
public observations, or mount a React root in a slot and unmount it in cleanup.
Slots and observations survive document replacement. A slot that throws fails
startup visibly and releases the attempted editor.

## Host persistence, assets and collaboration

Use `storage` instead of `storageKey` for a host journal. Its methods are:

```ts
import type { BoardJournal, AssetRepository } from '@asyra/whiteboard'
// BoardJournal:
// read(): Promise<{ checkpoint: CoreDocument | null, records: { sequence: number, publication: SharedPublication }[] }>
// initialize(checkpoint): Promise<void>
// append(publication): Promise<void>
// close(): void | Promise<void>
// AssetRepository:
// get(id): Promise<{ id: string, blob: Blob } | undefined>
// put({ id, blob }): Promise<void>
// close(): void | Promise<void>
```

Use the exported interfaces for the exact data types. `initialize` creates the
first checkpoint, then `append` acknowledges ordered document deltas. `read`
returns the checkpoint and its ordered journal records. Host methods must resolve
only after their durable operation succeeds. Failed writes remain queued for
`flush()` retry. A host journal without an `assets` provider stores images in
local IndexedDB; provide both for portable remote persistence. Image writes are
acknowledged before a document references them. Providers belong to one mount;
`destroy()` awaits their close operations. No provider is called after disposal.

`subscribeDocument(listener)` emits local document publications.
`await applyPublication(publication, ownAcknowledgement = false)` admits ordered
inbound changes without echo or local Undo history. Hosts own authentication,
server ordering, durable outbox, acknowledgements and deduplication. Deliver
and await publications in order; a listener is a synchronous handoff, not a
network-delivery guarantee. There is no included collaboration server or general
CRDT merge. Ordinary Undo can overwrite a later remote edit to the same field,
matching the first Whiteboard App release.

The SDK journal automatically records local edits. `applyPublication` only
applies an incoming message: it does not append that message to `storage` or
`storageKey`. The transport must acknowledge durable inbound storage before
delivery and supply the authoritative checkpoint/ordered records when reopening.
For a receiving client with a host journal, the handoff is:

```js
await journal.append(publication) // host-owned durable, deduplicated server log
await editor.applyPublication(publication)
```

Keep optimistic local edits/outbox separate from the authoritative server log
when the server can reorder them. Do not use a local-only `storageKey` as the
recovery authority for a collaborative room; reopen from the server checkpoint
and ordered stream. The installed expert fixture verifies inbound recovery and
non-echo through a host journal.

## Replace a document safely

```js
const document = await editor.getDocument()
await editor.replaceDocument(document) // new temporary board; original storage is retained
// Or choose a NEW, empty destination:
// await editor.replaceDocument(document, { storageKey: 'copied-board' })
```

Replacement validates and opens the candidate before retiring the active board.
Invalid schemas/assets leave the active board available. It awaits old provider
cleanup and serializes concurrent replacements. If that old provider fails to close,
the ready replacement remains usable and the promise rejects with the close error. Reusing the live storage key or
provider objects is rejected. Subscription registrations follow the new document;
new state notifications fire after replacement. Await replacement before issuing
edits. Saved data at the previous destination is never silently replaced.

## Runtime and deployment

Each board mounts directly in the host document with its own open shadow root.
Each instance owns independent Core state, input and history. Composed events
reach the host. Use the editor API for commands and observations. Shadow DOM
scopes styles but does not provide a security boundary. Serve the emitted
JavaScript modules and CSS on the same origin and permit them in the host CSP
along with inline canvas styles. Keep the mounted host attached and destroy it
before moving it to another document. The browser shares the runtime module
and creates one session per mount. Root and React imports are SSR-safe;
only mounting needs a browser. `dist/THIRD_PARTY_NOTICES.txt` contains bundled licenses.

## Help an AI assistant integrate it

Give the assistant `llms.txt`, this README, the installed declarations and the
product brief in `examples/AI_BRIEF.md`. Require it to run the example, typecheck,
production build, persistence reload and cleanup checks. API names are the public
contract; no private App imports, speculative SDK methods or workspace aliases.

Formal five-role fixtures cover these recipes and failure paths from installed
release archives in development and production. They are reproducible integration
checks, not a claim of recruited human usability studies or independent model
success rates. See the repository's `fixtures/whiteboard` for executable criteria.

## Compose a workspace with JSX

Use React 19 and React DOM 19 in the host. This example adds a ticket tool
and an Undo button. Focus the canvas, press J, then click the canvas to place a ticket.

```tsx
import {
  BoardEditorProvider, Whiteboard, Node, Toolbar, Tool, Action, Properties, useSelection
} from '@asyra/whiteboard/react'

const ticket = { id: 'ticket', node: { name: 'Ticket', fields: { status: 'Open' } } }

function SelectionCount() {
  const ids = useSelection()
  return <span>Selected {ids.length}</span>
}

export default function App() {
  return (
    <BoardEditorProvider>
      <header>
        <Toolbar>
          <Tool id="select" />
          <Tool id="place" label="Ticket" shortcut="KeyJ"
            onPointerUp={({ editor, point }) => {
              editor.createNode(ticket.id, { ...point, width: 200, height: 100 })
            }}
          />
          <Action id="undo" />
        </Toolbar>
      </header>
      <Whiteboard style={{ height: 600, display: 'block' }} options={{ ui: { hideUI: true } }}>
        <Node id={ticket.id} {...ticket.node}
          component={({ fields, update }) => (
            <button onClick={() => update({ status: 'Done' })}>
              {fields.status}
            </button>
          )}
        />
      </Whiteboard>
      <Properties><SelectionCount /></Properties>
    </BoardEditorProvider>
  )
}
```

`Toolbar` and `Properties` render as divs in JSX order. Use your own layout,
`className` or `style` without a target ID. Wrap siblings in one `BoardEditorProvider`
per editor. Inside `Whiteboard` the editor scope is already available. Context menus
and popups keep their canvas positioning.

Declare each `Node` directly under `Whiteboard` or in a fragment. Its ID, field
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

Pass a sized HTML container. The shared customization API belongs to a full
workspace. The borrowed Canvas binding keeps its existing minimal contract.

```ts
import { createBoard, defineNode, defineExtension } from '@asyra/whiteboard'

const ticket = defineNode({
  id: 'ticket',
  name: 'Ticket', fields: { status: 'Open' },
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
      editor.createNode('ticket', { ...point, width: 200, height: 100 })
    }
  }],
  toolbar: ['select', 'place', 'details'],
  contextMenu: ['details'],
  popup: ['undo', 'redo']
})

const editor = await createBoard(container, {
  nodes: [ticket],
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
chrome, hide it with `ui: { hideUI: true }` and supply the desired controls. Keep extension IDs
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

For a diamond, add `polygon: [[0.5,0],[1,0.5],[0.5,1],[0,0.5]]` to a
rectangle node. The normalized polygon must be strictly convex and contain
its center. Add `ports: { input: [0,0.5], output: [1,0.5] }` to restrict
connections to named perimeter directions. Use
`resize: { minWidth: 100, minHeight: 50, proportional: true }` for manual
resize constraints. Polygon rendering, picking and marquee tests share
the App outline.

## Repository integration

For a complete editor, use this package's native or React entry. Its typed
extension helpers use the same native definitions as SDK Components. Use
the shared React canvas only when you want to supply your own tool session.
Check the installed package version before using repository examples.
