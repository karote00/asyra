<!-- Generated from sdk/design/UI.md; edit the source and regenerate. External links may describe a newer revision. -->

# Place and compose Design components

## Put a control in your own layout

For a React sidebar that opens and closes, render `<UI.PositionRow />` inside
the sidebar. Keep the board and provider mounted. The sidebar can live in
its own file and use the editor supplied by the nearest provider.

```tsx
// BoardScreen.tsx
import { AsyraDesign, DesignEditorProvider } from '@asyra/design/react'
import { PositionSidebar } from './PositionSidebar'

export function BoardScreen({ sidebarOpen }: { sidebarOpen: boolean }) {
  return (
    <DesignEditorProvider>
      <AsyraDesign />
      {sidebarOpen && <PositionSidebar />}
    </DesignEditorProvider>
  )
}
```

```tsx
// PositionSidebar.tsx
import { UI } from '@asyra/design/react'

export function PositionSidebar() {
  return <aside aria-label="Position"><UI.PositionRow /></aside>
}
```

Select a shape to see its coordinates. Opening the sidebar moves the Position
row there. Closing it releases the placement and returns the row to the visible
inspector. Undo follows the edit across both locations. See the
[working toggle in the README](README.md#show-position-in-a-react-sidebar).

The JSX name is the registered ID with its first letter capitalized. For example,
`penToolIcon`, `positionRow` and `layers` correspond to `UI.PenToolIcon`,
`UI.PositionRow` and `UI.Layers`. Type `UI.` for completion. Each component
mounts when its provider has a ready editor.

For a toolbar that calls registered actions, import the zero-argument hook and
board from the same product module created with `createDesignBoard(options)`.
The [React configuration example](README.md#access-the-editor) shows the
module boundary and how to display an asynchronous mount error.

The nearest provider supplies the editor. Its snapshot starts at `null`,
becomes the ready editor, and returns to `null` during document replacement
or after the board unmounts. Closing a toolbar releases its own UI. The board
owns editor disposal. For your own subscriptions, use an effect with
`[editor]` and return the unsubscribe function.

Render two `BoardScreen` instances for independent boards. A nested provider
owns its own board. Put each hook consumer inside its provider. Calling the
hook outside a provider, or mounting two boards directly in one scope, raises
a configuration error. A standalone `<AsyraDesign />` still works on its own.

For commands spanning boards, the product chooses the targets. For example,
two boards can pass separate `onMount` callbacks to register their ready
editors with a comparison screen. Providers and `onMount` can be used together. For a long-lived shared
toolbar, pass a product-owned `register` function to a child in each scope.
The child can cleanly unregister on replacement or removal:

```tsx
const editor = useDesignEditor()
useEffect(() => {
  if (editor) return register(boardId, editor)
}, [boardId, editor, register])
```

Here `register` stores the live instance by board ID and returns a function
that removes that registration. The shared toolbar can operate on one ID or
iterate over the currently registered boards.

## Add a custom React button

Both examples add one undoable rectangle and log its ID in the browser console.
Choose how to handle the click independently of how the icon looks.

### Call the editor from one button

Use this for an operation local to a component. The button reads the editor from
the nearest provider and calls its drawing API directly.

```tsx
import { AsyraDesign, DesignEditorProvider, useDesignEditor } from '@asyra/design/react'

function AddCardButton() {
  const editor = useDesignEditor()

  return (
    <button type="button" aria-label="Add card" disabled={!editor} onClick={() => {
      if (!editor) return
      const id = editor.drawRectangle({ x: 40, y: 40, width: 160, height: 80 })
      console.log('Card created:', id)
    }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="M8 12h8m-4-4v8" />
      </svg>
    </button>
  )
}

export default function App() {
  return (
    <DesignEditorProvider>
      <aside><AddCardButton /></aside>
      <AsyraDesign />
    </DesignEditorProvider>
  )
}
```

### Register a command shared by several controls

Use a named action when other controls will call `runAction('addCard')` or the
product needs to disable `addCard` or its owner `cardTools`. The board and
its typed hook come from the same definition. This example uses an image you
supply at `/icons/add-card.png` (in Vite, `public/icons/add-card.png`).

```tsx
import { createDesignBoard, DesignEditorProvider } from '@asyra/design/react'

const { Board, useDesignEditor } = createDesignBoard({
  extensions: [{
    id: 'cardTools',
    actions: {
      addCard: {
        label: 'Add card',
        run(editor) {
          const id = editor.drawRectangle({ x: 40, y: 40, width: 160, height: 80 })
          console.log('Card created:', id)
        }
      }
    }
  }]
})

function AddCardButton() {
  const editor = useDesignEditor()

  return (
    <button type="button" aria-label="Add card" disabled={!editor}
      onClick={() => editor?.runAction('addCard')}>
      <img src="/icons/add-card.png" alt="" width="20" height="20" />
    </button>
  )
}

export default function App() {
  return (
    <DesignEditorProvider>
      <aside><AddCardButton /></aside>
      <Board toolbar={false} />
    </DesignEditorProvider>
  )
}
```

The second example hides the entire built-in toolbar and shows the sidebar
button. Rendering `<Board />` alone instead gives this action an automatic
text button labeled **Add card** in the top toolbar. A custom `toolbar` list
controls which actions appear. An action requires a nonempty string `label`;
the built-in button displays that text. Your JSX controls what the sidebar
button displays. Keep its accessible name on the button with `aria-label`;
either example can use the inline SVG or an `<img>` pointing to an SVG, PNG,
JPEG, GIF or WebP file.

JSX places a product-owned button directly in its parent. For an icon shipped
with a reusable extension and displayed in the built-in toolbar, register a
[UI group](README.md#mount-extension-ui) with `placement: 'toolbar.top'` and
mount your icon button there. An extension with its own UI group supplies its
own default controls. Use `moveUITo` when you want to **move** registered UI
to another host element.

## Move UI into an existing container

If your product already renders a toolbar container, give it an ID and pass
`moveUITo={{ positionRow: 'my-toolbar' }}` to the board. The element with
`id="my-toolbar"` must exist when the mapping is applied. If the container
appears later, supply the mapping when it appears. Removing the mapping returns
the row to its usual inspector. See the [React and JavaScript setup](README.md#move-a-row-into-an-existing-container).

Installed extension panels and action buttons also appear in `editor.uiKeys`.
Use their exact IDs with either placement API. For example, with a group named
`reviewPanel`, use `moveUITo: { reviewPanel: 'details', penToolIcon: 'tools' }`
when mounting the board. To temporarily move the panel later, call
`const release = editor.getUI('reviewPanel').mount(element)`. Calling
`release()` restores its configured target. Clearing the target restores its
declared placement. Target IDs refer to elements in the host document.

In plain JavaScript, supply the host element directly. The Pen control keeps
its native icon, active state, feature policy and command handler.

```js
import { createDesign } from '@asyra/design'
import { components } from '@asyra/design/ui'

const editor = await createDesign(document.querySelector('main'))
const release = components.penToolIcon.mount(editor, document.querySelector('aside'))
// When the host removes its toolbar:
release()
```

The framework-independent `components` catalog includes all built-in group and
leaf IDs. A definition can be shared by several editors. For an action registered
on an individual editor, use its live handle, for example
`editor.getUI('action.undo').mount(target)`. React also accepts that handle in
`<DesignUI component={handle} />`. Use `editor.getUI(id)` for item composition.

To move the Position row on a live editor, use `components.positionRow.mount(editor, target)`.
To configure row order at startup, use the row definitions from
`@asyra/design/inspector-rows` in the board's `ui` option.

Each component has one explicit destination per editor. A new mount takes over.
An older release callback cannot undo that newer placement. Releasing the active
mount returns the control to its configured home when visible. Destroying the
editor removes its mounted controls. With `hideUI: true`, an explicit mount
still works. A selection-specific inspector, an open gradient picker, a
recovery prompt or a virtualized layer depends on its live app state. A handle
for a repeated control places the currently rendered instances together.
Document element, fill and stroke IDs identify individual records.

## Discover and edit a section

A container editor owns a catalog of live UI components. Inspect
`editor.uiKeys` or use completion inside `editor.getUI('…')`. A component
handle stays bound to that editor for its lifetime.

```js
const tools = editor.getUI('drawingTools')
Object.keys(tools.items) // All native items in this group
tools.getOrder()        // Current template order, including custom items

const { selectToolIcon, penToolIcon } = tools.items
tools.setItems([selectToolIcon, penToolIcon])
tools.removeAt(1)
tools.insertAfter(selectToolIcon, penToolIcon)

const view = editor.getUI('view')
const restore = view.insertAt(0, editor.getUI('penToolIcon'))
restore()
```

A group has native item names and ordered composition methods. A leaf such
as `penToolIcon` has a mounting handle. Position and Dimension also support
their numeric field descriptors. A host-defined item supplies an ID and a
mount function. Its cleanup runs when it leaves the template.

```js
const heading = editor.getUI('fillHeading')
const remove = heading.insertAt(1, {
  id: 'brandLabel',
  mount(container) {
    const label = container.ownerDocument.createElement('small')
    label.textContent = 'Brand colors'
    container.append(label)
    return () => label.remove()
  }
})
```

| Start with | Examples of available items |
| --- | --- |
| `workspace` | `toolbar`, `layers`, `properties`, `canvasMenu`, `selectionMenu` |
| `commands` | `drawingTools`, `toolbarExtensions`, `toolbarActions` |
| `toolbarActions` | `action.undo`, `action.redo`, and actions installed on this editor |
| `layerRows` | `layerIdentity`, `layerActions` |
| `geometry` | `positionRow`, `dimensionRow`, `rotationRow` |
| `appearance` | `fills`, `strokes` |
| `textFields` | Font family, style, spacing and alignment rows |
| `vectorPoint` | `pointHeading`, `anchorSettings`, `pointCoordinates` |
| `gradient` | `gradientType`, `gradientStrip`, `gradientStops` |
| `colorControls` | `colorSaturation`, `colorSliders`, `colorChannels` |
| `canvasMenu` | `groupCommand`, `ungroupCommand` |
| `feedback` | `notifications`, `recovery` |

To inspect every group installed on a particular editor:

```js
console.table(editor.uiKeys.map(id => {
  const component = editor.getUI(id)
  return { id, items: 'items' in component ? Object.keys(component.items).join(', ') : '' }
}))
```

## Look up the control selected in DevTools

Select a native element in Elements and use the editor that owns it:
```js
const marker = $0.closest('[data-component], [data-inspector-row]')
const component = editor.getUI(marker.dataset.component ?? marker.dataset.inspectorRow)
```

For an externally mounted inspector row, select its marked host across the
open shadow boundary. Host-defined items use `data-template-item` and their
host-supplied ID. Canvas text input, selection handles and the drawing surface
follow canvas coordinates and the document editing session.

In the Elements panel, select the wrapper marked
`data-inspector-row="positionRow"`. The value is the exact ID to pass to the
editor that owns the row:

```js
const position = editor.getUI('positionRow')
Object.keys(position.items) // ['x', 'y']
```

| Row ID | Default fields in display order | Panel |
| --- | --- | --- |
| `positionRow` | `x`, `y` | Properties |
| `dimensionRow` | `width`, `height` | Properties |

Use completion inside `editor.getUI('…')` to see available templates and
`position.items.` for the native anchors. A custom input inserted into a row
gets its own `data-inspector-field`. For example, binding the numeric field
`abc` of a `marker` node produces `data-inspector-field="marker.abc"`.
The fields currently visible in the DOM reflect the order configured for that
editor. The native anchors remain available on `items`.

## Find the right document

Use the editor returned by `await createDesign(host)` or delivered to React's
`onMount`. Each editor has its own registry and an open shadow root in the host document.
In Elements, expand the workspace host. React's `<asyra-design>` has an outer
shadow root around that host. For example, in the console
with one React board on the page:

```js
const board = document.querySelector('asyra-design')
const editor = board.editor // available after design-ready
const workspace = board.shadowRoot.querySelector('[data-workspace-host]').shadowRoot
const rows = workspace.querySelectorAll('[data-inspector-row]')
console.table(Array.from(rows, row => ({ row: row.dataset.inspectorRow })))
```

With the plain JS container API, use `host.querySelector('[data-workspace-host]').shadowRoot`.
Select an element on the canvas to see its properties. Closing a panel or
setting `hideUI` removes the built-in panel from that workspace.

## Debug a moved row

Given `moveUITo: { positionRow: 'my-toolbar' }`, `positionRow` identifies
the control and `my-toolbar` is the HTML ID of a host container. Inspect that
container in the host document:

```js
const target = document.getElementById('my-toolbar')
const row = target.querySelector('[data-inspector-row="positionRow"]')
const template = editor.getUI(row.dataset.inspectorRow)
```

Expand the open shadow root **inside the row** to inspect its styled inputs.
A document-level CSS query stops at a shadow boundary. In DevTools, selecting
an input and evaluating `$0.dataset.inspectorField` reveals its field ID.
Clear the target entry to return the row to its panel with the same ID.

### Updating existing selectors

| Previous selector | Current selector |
| --- | --- |
| `[data-tool-group="positionRow"]` | `[data-inspector-row="positionRow"]` |
| `[data-tool-group="dimensionRow"]` | `[data-inspector-row="dimensionRow"]` |
| `[data-tool-group="myCommands"]` for a custom group | `[data-extension-group="myCommands"]` |
| `[data-tool-slot="properties.top"]` | `[data-ui-slot="properties.top"]` |

## Workspace marker reference

Use the nearest `data-component` wrapper for the SDK lookup. The following
attributes identify individual controls, placement and document records. Repeated controls can be scoped to the
owning panel, fill, stroke or layer.

| UI | What to look for |
| --- | --- |
| Workspace and panels | `data-editor-workspace="design"` contains panels identified by `data-editor-panel`. Panel values are `toolbar`, `layers`, `properties` and `canvas`. |
| Toolbar | `data-toolbar-section="commands"` or `"view"`, `data-toolbar-action` with the tool or action ID, and `data-toolbar-readout="zoom"`. The borrowed-canvas toolbar also marks its panel and actions. |
| Extension mounts | `data-ui-slot` identifies a default outlet, e.g. `properties.top`. `data-extension-group` identifies a host-supplied group by its registered ID. The extension supplies its inner DOM. |
| Layers | `data-layer-list="tree"`, `data-layer-element-id` with the document element ID, and `data-layer-action` for group disclosure, lock or visibility. Virtualized rows appear while rendered. `data-layer-status` marks projection feedback. |
| Properties | `data-inspector-section` identifies geometry, typography, fills, strokes and vector-point controls. `data-inspector-field` identifies editable properties, including rotation and typography. `data-inspector-status` marks empty selection. |
| Typography and vectors | `data-text-action`, `data-text-alignment`, `data-vector-setting` and `data-vector-field`. Number steppers use `data-number-step`. |
| Fills and strokes | Scope a query with `[data-fill-id]` or `[data-stroke-id]`. Within it use `data-fill-field`, `data-stroke-field`, `data-fill-action` or `data-stroke-action`. List-level add buttons belong to the section; empty and mixed feedback use `data-fill-status` or `data-stroke-status`. |
| Color picker | `data-color-picker="root"` contains the trigger. The open `data-color-picker="popover"` is rendered in a portal. `data-color-control` identifies toggle, eyedropper, saturation, hue, alpha and format. `data-color-channel` is the zero-based channel index for the current format. |
| Gradients | `data-fill-mode` selects solid or gradient. The open `data-gradient-editor` carries the fill ID. `data-gradient-control`, `data-gradient-field`, `data-gradient-action` and `data-gradient-readout` identify its controls. `data-gradient-stop` and `data-gradient-handle` carry the current stop index. |
| Canvas interactions | `data-canvas-editor="text"`, `data-context-menu="canvas"` and `data-menu-command`. `data-ui-slot="selectionMenu"` is the selection outlet. |
| Notifications and recovery | `data-canvas-overlay` identifies notifications or recovery. Find an individual message by `data-toast-id` and controls by `data-notification-action` or `data-recovery-action`. |

The standalone Design app also marks its conversation panel and drawing
progress. Conversation uses `data-conversation-section`, `data-conversation-field`
and `data-conversation-action`. Saved tool entries use `data-library-tool` and
`data-library-action`. The packed editor contains the non-conversation workspace.
Canvas-drawn shapes, handles and guides are pixels on the drawing surface;
inspect document elements through the editor APIs.

## Contribute workspace controls

Use [workspace customization](./README.md#customize-one-workspace) for
ordered command buttons or a host renderer in the toolbar, properties,
contextMenu and popup slots. These extra controls share the command registry
with semantic shortcuts. Continue using the native component APIs above
to move or compose existing Design controls.
