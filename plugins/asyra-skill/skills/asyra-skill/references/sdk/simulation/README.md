<!-- Generated from sdk/simulation/README.md; edit the source and regenerate. External links may describe a newer revision. -->

# @asyra/simulation

Add timed playback to a canvas in your browser app. Use matching local archives for this repository candidate. Published versions retain their declared peer dependencies.

```sh
npm install ./asyra-sdk-components-0.1.0.tgz ./asyra-simulation-0.1.0.tgz
```

The Simulation SDK is free for commercial use. No account or license key required. <a href="https://github.com/karote00/asyra/blob/main/sdk/simulation/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>.

Place a canvas in your page.

```html
<canvas width="160" height="40"></canvas>
```

In your browser module, move a square over one second. The SDK supplies elapsed
time, including the exact endpoint. Your application renders each sample.

```js
import { createCanvas } from '@asyra/sdk-components'
import { attachSimulationTools } from '@asyra/simulation'

async function playExample() {
  const canvas = document.querySelector('canvas')
  const context = canvas.getContext('2d')
  const surface = createCanvas(canvas)
  try {
    const playback = await attachSimulationTools(surface)
    await new Promise(resolve => {
      playback.play(0, 1, seconds => {
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.fillRect(100 * seconds, 10, 10, 10)
      }, resolve)
    })
  } finally {
    await surface.destroy()
  }
}

playExample().catch(console.error)
```

For interactive playback, retain the returned tools in your view. Call
`playback.pause()` to stop sampling and `surface.destroy()` when the view is
removed. Destroy cancels the outstanding frame. The low-level `PlaybackClock`
accepts a custom frame scheduler.
