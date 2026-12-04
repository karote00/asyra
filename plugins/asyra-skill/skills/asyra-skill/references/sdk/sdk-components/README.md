<!-- Generated from sdk/sdk-components/README.md; edit the source and regenerate. External links may describe a newer revision. -->

# @asyra/sdk-components

This repository candidate replaces the standalone canvas package for new builds.
Published @asyra/canvas 0.1.0 installations keep their existing imports.
Use matching local archives until the new package is available on the registry.

Bind a caller-owned HTML canvas without drawing or registering input handlers.
The host controls the DOM, layout and choice of tools.

```sh
npm install ./asyra-sdk-components-0.1.0.tgz
```

The package is free for commercial use. No account or license key required. <a href="https://github.com/karote00/asyra/blob/main/sdk/sdk-components/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>.

Given a `<canvas></canvas>` in the page, bind it in your browser module.

```js
import { createCanvas } from '@asyra/sdk-components'

const surface = createCanvas(document.querySelector('canvas'))
// Call this from the host view's cleanup handler.
export function dispose() {
  return surface.destroy()
}
```

A product SDK calls surface.mount(setup). The callback receives the original
element and returns a session with tools and a destroy function. Mount resolves
to the tools. Each binding admits one product session. Destroy waits for startup
and product cleanup before releasing the element. After a failed setup the
binding may retry; the setup owner cleans up partially acquired resources.

For a ready drawing workspace, choose `@asyra/design`. For timed playback
of a host model, choose `@asyra/simulation`. Each is an independent optional package.

## React canvas

With React 19 and React DOM installed, use the React entry to own a canvas.

```tsx
import { AsyraCanvas } from '@asyra/sdk-components/react'

function setup(target: HTMLCanvasElement) {
  const context = target.getContext('2d')
  context?.fillRect(8, 8, 24, 24)
  return { tools: { context }, destroy() { context?.clearRect(8, 8, 24, 24) } }
}

export function Preview() {
  return <AsyraCanvas width={160} height={60} setup={setup} />
}
```

Keep setup stable. Changing it retires the previous session before the next mount.
Use onReady for active tools and onMountError for failures. Omit setup for a plain canvas.

## Extension authors

The native entry exports defineNode, defineTool, defineAction, defineExtension
and renderWithRoot. Use the editor-specific helpers for typed product operations.
The React entry exposes createReactAdapter for SDK authors. It combines editor
lifetime, selection observation, providers and JSX controls. Import native
definitions directly when building an adapter for a different UI framework.
