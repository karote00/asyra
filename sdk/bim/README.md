# BIM SDK

Embed the building and bridge editor in a browser application. The editor uses
WebGPU, supports model files from the BIM App and includes the Taipei 101 and
Danjiang Bridge reconstructions. Use a WebGPU-capable browser on HTTPS or a
loopback origin. The host needs a container with a resolved size.

This is an unpublished local candidate. Install the archive from your checkout
in the consuming project. No separate Framework or CSS installation is needed.

```sh
npm install ./asyra-bim-0.1.0-alpha.0.tgz
```

## JavaScript

Put `<div id="site" style="height: 75vh"></div>` on your page. In a browser
module managed by your bundler, mount one editor per attached container.

```js
import { createBim } from '@asyra/bim'

const editor = await createBim(document.getElementById('site'), {
  storageKey: 'site-42'
})
const stop = editor.observe('selection', ids => console.log(ids))

// Run this on an explicit user action to replace the current model.
document.querySelector('#show-tower')?.addEventListener('click', async () => {
  await editor.loadDemo('taipei')
}, { signal: editor.signal })

// Call when leaving the page.
async function closeEditor() {
  stop()
  await editor.destroy()
}
```

Omit `storageKey` for a temporary editor. With a key, completed edits save
automatically to that exact localStorage key. Give each document a distinct
key on the same origin. A supplied `document` string takes precedence at mount
and will replace the key's prior contents. Loading a file or demo also replaces
the current model, resets history and frames it. To keep the previous file,
export it before switching.

## React 19

```tsx
import { BimWorkspace } from '@asyra/bim/react'

export default function Site() {
  return <BimWorkspace storageKey="site-42" style={{ height: '75vh' }} />
}
```

Use [the UI guide](UI.md) for custom panels, React hooks, the native element,
keyboard commands and error handling. See [the feature catalog](FEATURES.md)
for the command surface, units, selection semantics and model limitations.

## Create and edit a model

Run these commands on a temporary editor. Lengths use metres. Y points up.

```js
const id = await editor.createComponent('column', { x: 2, top: 5 })
editor.updateMember(id, { x: 7 })
await editor.undo()
console.log(editor.getMember(id).position[0]) // 2
await editor.redo()
editor.fit()
const json = await editor.save()
await editor.load(json)
```

Treat returned fields and arrays as read-only. Use commands for edits. Keep
the returned editor across replacements and await each asynchronous operation.
Call `await editor.destroy()` before reusing the same container. Pass an
`AbortSignal` as `signal` to cancel startup or close a mounted editor.

## Source review

In the checkout, begin with `docs/ai/sdk/bim.md` for a file-by-file review route.
Start with the public entry for the integration you use.

| Area | Source |
| --- | --- |
| Native API and editor types | `src/index.ts`, `src/types/` |
| Mounting, replacement, disposal and subscriptions | `src/runtime/` |
| Custom element | `src/element.ts`, `src/ui/` |
| React component and hooks | `src/react.ts`, `src/react/` |
| BIM commands and live fields | `apps/asyra-bim/src/workspace/` from the repository root |
| Package construction | `app.definition.mjs`, `build-inputs/`, `build.mjs` |
| Host setup and behavioral checks | Repository paths `fixtures/bim/host/`, `fixtures/bim/scenarios/` and `fixtures/bim/standalone/` |

The generated declarations and workspace files in `dist/` are build output.
See [candidate notes](RELEASE_NOTES.md) for verification and distribution.
