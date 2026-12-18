import core from '@asyra/core'
import { startSurface } from './runtime/surface'
import type { MonitorView } from './runtime/monitor-contract'

window.startMonitor = async (name, options) => {
  const host = document.getElementById('surface')

  if (!host) {
    throw new Error('Missing monitor container')
  }

  let view: MonitorView | undefined
  let stop: (() => void) | undefined
  let unsubscribe: (() => void) | undefined
  let closed = false

  async function dispose() {
    if (closed) {
      return
    }

    closed = true
    stop?.()
    unsubscribe?.()
    view?.dispose()
    await core.destroy()
  }

  try {
    if (name === 'flight') {
      const { flightView } = await import('./views/flight')

      view = flightView(options)
    } else {
      const { traceView } = await import('./views/trace')

      view = traceView(host, options)
    }

    stop = await startSurface(host, view.resize, name === 'trace')
    unsubscribe = core.subscribeToFrameComplete(options.rendered)
    const display = view.show

    return {
      show(frame, angle) {
        if (!closed) {
          display(frame, angle)
        }
      },

      dispose
    }
  } catch (error) {
    await dispose()
    throw error
  }
}
