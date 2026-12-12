import type { EmbeddedEditor } from '../runtime.js'
import type { Surface } from '../shared/types/node-views.js'

export function boardSurface(
  source: EmbeddedEditor,
  current: () => EmbeddedEditor
): Surface {
  return {
    viewport: () => source.getViewport(),

    *visible(width, height, types) {
      const { position, scale } = source.getViewport()

      for (const n of source.getVisibleNodes(
        {
          x: -position.x / scale,
          y: -position.y / scale,
          width: width / scale,
          height: height / scale
        },
        [...types]
      )) {
        yield {
          id: n.id,
          type: n.nodeType,
          fields: n.fields,
          scale,
          width: n.width,
          height: n.height,
          rotation: n.rotation,
          x: position.x + n.x * scale,
          y: position.y + n.y * scale
        }
      }
    },

    update(type, id, patch) {
      if (current() !== source || source.getNode(id)?.nodeType !== type) {
        throw new Error('Retired node')
      }

      source.updateFields([id], patch)
    },

    observe(fn) {
      const releases = [
        source.observeViewport(fn),
        source.subscribeDocument(fn),
        source.observeIds(fn)
      ]

      return () => releases.forEach((off) => off())
    }
  }
}
