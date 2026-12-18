# Host controls

The built-in UI lives inside the workspace's shadow root. Layout follows
container size. Use `hideUI` for a viewport with host controls, or set
`toolbar`, `header`, `panels` and `viewCube` individually. They default to true.
`editor.setPresentation({ panels: false })` replaces the presentation options.
Call `editor.setPresentation({})` to restore the full layout. Hiding controls
does not revoke editing permissions. With `hideUI`, transient status messages
remain available through `read('status')` and `observe('status', listener)` without
drawing over the host's controls. Use `editor.setTheme('dark')` or
`editor.setTheme('light')` without changing the page theme.

## A React toolbar and live position

```tsx
import { BimEditorProvider, BimWorkspace, useBimEditor, useBimValue } from '@asyra/bim/react'

function Controls() {
  const editor = useBimEditor()
  const x = useBimValue('x')
  return <>
    <button disabled={!editor} onClick={() => editor?.createComponent('beam')}>Beam</button>
    <button disabled={!editor} onClick={() => editor?.undo()}>Undo</button>
    <output>{typeof x === 'number' ? x + ' m' : x ?? 'No selection'}</output>
  </>
}

export default function Site() {
  return <BimEditorProvider>
    <Controls />
    <BimWorkspace hideUI style={{ height: '70vh' }} onMountError={console.error} />
  </BimEditorProvider>
}
```

Mount one workspace per provider. Each hook returns null before the browser
mount completes. During file replacement, a render can read null until the
new session supplies its initial values. Check `editor.ready` before issuing
commands and await the pending load. Theme and presentation changes during
loading apply to the new session. The optional `onMount` callback receives the editor. React
unmount releases it. Changing the model input or storage key starts a fresh
workspace. To update an open model, use commands on the current editor.

## JavaScript and the custom element

```js
import { bimTag } from '@asyra/bim/element'

const host = document.createElement(bimTag)
host.style.height = '70vh'
host.options = { theme: 'dark', storageKey: 'site-7' }
host.addEventListener('bim-ready', event => event.detail.fit())
host.addEventListener('bim-mount-error', event => {
  event.preventDefault()
  console.error(event.detail)
})
document.querySelector('#site').append(host)
```

Read `host.editor` after `bim-ready`. Removing the element releases the editor
and emits `bim-release`. The element and React require a browser for mounting.

## Observe only the fields you display

`editor.read(key)` returns a UI Context value. `editor.observe(key, listener)`
delivers its current value and subsequent changes. The returned function
unsubscribes. Subscriptions reattach after file and demo replacement.

- `x`, `y`, `z` give live positions in metres, `'mixed'` or null.
- `selection`, `hovered`, `tool` and `treeIds` describe editor state.
- `revision` counts completed document changes within the session. It resets
  with the workspace. Drag previews do not publish individual revisions.
- `dirty`, `saved`, `saveError` and `status` expose the App's local state.
  A previous save can exist while a later edit is dirty.

Use the editor's shortcut API for focused commands. A registration returns
a release function. Call it when the control is removed.

```js
const release = editor.registerShortcut('KeyQ', () => editor.fit())
```

For existing bindings use `overrideShortcut` or `unregisterShortcut`.
Keyboard ownership follows the focused workspace. Native inputs retain text editing.
