import core from '@asyra/core'
import { pose, type Frame } from '../domain/simulation'
import type { Atlas } from '../views/cartography'
import { connectMonitor } from './link'
import type { Monitor } from './monitor-contract'

export const compareKeys = { open: 'compare.open', time: 'compare.liveTime' }

export function comparison(
  atlas: Atlas,
  source: () => { frame: Frame; edge: number; angle: boolean },
  complete: (now: number) => void
) {
  let view: Monitor | undefined
  let closed = false
  let previous = -1
  let linked = false
  let visible = false

  core.defineUIProperty(compareKeys.open, { defaultValue: false })
  core.defineUIProperty(compareKeys.time, { defaultValue: 0 })

  function submit() {
    if (!view || closed || !visible) {
      return
    }

    const { frame, edge, angle } = source()
    // In live mode reuse the already evaluated focus. While replaying,
    // the independent monitor only needs the selected aircraft at the edge.
    const time = frame.live ? frame.time : edge
    const sample = frame.live
      ? frame
      : {
          ...frame,
          time,
          edge,
          live: true,
          rate: 1,
          focus: pose(frame.exercise.aircraft[frame.selected], time)
        }

    view.show(sample, angle)
    const second = Math.floor(time)

    if (second !== previous) {
      previous = second
      core.setUIProperty(compareKeys.time, second)
    }
  }

  async function detach() {
    const retired = view

    view = undefined
    await retired?.dispose()
  }

  return {
    sync(frame: Frame) {
      if (frame.live || linked) {
        submit()
      }

      linked = frame.live
    },

    async prepare(host: HTMLElement) {
      view = await connectMonitor(host, 'flight', {
        atlas,

        seek: () => {
          throw new Error('The live view has no replay controls')
        },

        rendered() {
          if (!view || closed || !visible) {
            return
          }

          complete(performance.now())
          if (!source().frame.live) {
            submit()
          }
        }
      })
    },

    toggle() {
      if (!view || closed) {
        throw new Error('Comparison unavailable')
      }

      visible = !visible
      core.setUIProperty(compareKeys.open, visible)
      if (visible) {
        submit()
      }

      return visible
    },

    async dispose() {
      closed = true
      await detach()
    }
  }
}
