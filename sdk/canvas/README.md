# @asyra/canvas

Bind a caller-owned HTML canvas without drawing or registering input handlers.
The host controls the DOM, layout and choice of tools.

```sh
npm install @asyra/canvas
```

The Canvas SDK is free for commercial use. No account or license key required. [MIT License](LICENSE).

Given a `<canvas></canvas>` in the page, bind it in your browser module.

```js
import { createCanvas } from '@asyra/canvas'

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
