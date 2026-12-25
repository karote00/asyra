import type { createSession } from '../init/session'
import { routePosition } from '../domain/arrow-label'
import type { Point } from '../domain/model'

export interface LabelDrag {
  id: string
  offset: number
  sample?: { point: Point; revision: number; commit?: () => void }
}

export function createLabelDrag(session: ReturnType<typeof createSession>) {
  const position = (id: string, point: Point) =>
    routePosition(session.projection.routes.get(id)?.points ?? [], point)

  const value = (drag: LabelDrag, point: Point) =>
    Math.max(0, Math.min(1, position(drag.id, point) + drag.offset))

  function move(drag: LabelDrag, point: Point) {
    const last = drag.sample

    if (
      last &&
      last.point.x === point.x &&
      last.point.y === point.y &&
      last.revision === session.projection.revision
    ) {
      return last.commit
    }

    const position = value(drag, point)
    const commit = session.interactionCommands.preview([
      { id: drag.id, values: { labelPosition: position } }
    ])

    drag.sample = { point, commit, revision: session.projection.revision }

    return commit
  }

  return {
    begin(id: string, point: Point): LabelDrag | null {
      const node = session.projection.get(id)

      return !session.readOnly && node?.kind === 'arrow' && node.text
        ? { id, offset: node.labelPosition - position(id, point) }
        : null
    },

    move,

    end(drag: LabelDrag, point: Point) {
      move(drag, point)?.()
    },

    cancel(drag: LabelDrag) {
      session.interactionCommands.restorePreview([drag.id])
    }
  }
}
