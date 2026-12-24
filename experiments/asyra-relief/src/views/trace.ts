import core from '@asyra/core'
import { createOverlayLayerRegistration } from '@asyra/render'
import { baseline, timelineRuler } from './ruler'
import { point, clamp } from '../domain/exercises'
import type { Frame } from '../domain/simulation'
import type { MonitorOptions, MonitorView } from '../runtime/monitor-contract'
import { flatLayer } from '../runtime/flat'
import { registerNavigation } from '../runtime/input'

export function traceView(
  host: HTMLElement,
  options: MonitorOptions
): MonitorView {
  let width = 1,
    height = 1
  let current: Frame | undefined
  const invalidate = flatLayer('exercise.timeline', (canvas) => {
    if (!current) {
      return
    }

    const { time, edge, reports } = current
    const x = (time / edge) * width
    const mid = baseline(height)
    const base = point(0, mid)

    canvas.line(base, point(x, mid), { color: 0x44d9b7, width: 3 })
    for (const report of reports) {
      const at = (report.time / edge) * width
      const color = report.priority === 'Urgent' ? 0xff8264 : 0xffcb70

      canvas.polygon(
        [
          point(at - 5, mid),
          point(at, mid - 5),
          point(at + 5, mid),
          point(at, mid + 5)
        ],
        color,
        { color: 0x132125, width: 1 }
      )
    }

    const handle = clamp(x, 6, width - 6)

    canvas.line(point(handle, mid - 17), point(handle, mid + 12), {
      color: 0xe4fff6,
      width: 2
    })
    canvas.circle(point(handle, mid), 5, 0xf2fffb)
  })

  const ruler = timelineRuler()

  core.registerRenderLayer(
    createOverlayLayerRegistration({
      name: 'exercise.scale',
      zIndex: -1,

      update: (canvas) => ruler(canvas, width, height)
    })
  )

  const jump = (x: number, edge: number) =>
    options.seek(clamp(x / width, 0, 1) * edge)

  const release = registerNavigation(host, (start) => {
    const before = current

    if (before) {
      jump(start.x, before.edge)
    }

    const move = ({ x }: { x: number }) => {
      if (before) {
        jump(x, before.edge)
      }
    }

    return {
      start,
      move,
      end: move,

      cancel() {
        if (before) {
          options.seek(before.time)
        }
      }
    }
  })

  return {
    show(frame) {
      current = frame
      invalidate()
    },

    resize(size) {
      width = size.width
      height = size.height
      invalidate()
    },

    dispose: release
  }
}
