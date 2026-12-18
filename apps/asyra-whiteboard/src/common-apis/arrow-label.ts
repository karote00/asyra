import type { createSession } from '../init/session'
import { routePosition } from '../domain/arrow-label'
import type { Point } from '../domain/model'

export interface LabelDrag {
  id: string
  offset: number
}

export function createLabelDrag(session: ReturnType<typeof createSession>) {
  const position = (id: string, point: Point) =>
    routePosition(session.projection.routes.get(id)?.points ?? [], point)

  const value = (drag: LabelDrag, point: Point) =>
    Math.max(0, Math.min(1, position(drag.id, point) + drag.offset))

  return {
    begin(id: string, point: Point): LabelDrag | null {
      const node = session.projection.get(id)

      return !session.readOnly && node?.kind === 'arrow' && node.text
        ? { id, offset: node.labelPosition - position(id, point) }
        : null
    },

    move(drag: LabelDrag, point: Point) {
      session.interactionCommands.preview([
        { id: drag.id, values: { labelPosition: value(drag, point) } }
      ])
    },

    end(drag: LabelDrag, point: Point) {
      const labelPosition = value(drag, point)

      if (session.projection.get(drag.id)?.labelPosition !== labelPosition) {
        session.interactionCommands.preview([
          { id: drag.id, values: { labelPosition } }
        ])
      }

      session.interactionCommands.update([drag.id], { labelPosition })
    },

    cancel(drag: LabelDrag) {
      session.interactionCommands.restorePreview([drag.id])
    }
  }
}
