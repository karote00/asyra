import type { DesignEditor, WorkspaceNode } from '../index.js'
import type { Surface, Fields } from '../shared/types/node-views.js'

export function designSurface(
  editor: DesignEditor<string>,
  nodes: Map<string, WorkspaceNode>,
  session: Pick<import('./workspace-session.js').Session, 'nodePose'>
): Surface {
  const element = editor.common.element

  return {
    viewport: () => editor.getViewport(),

    *visible(width, height, types) {
      const { position, scale } = editor.getViewport()

      for (const id of element.getElementIdsInBounds({
        x: -position.x / scale,
        y: -position.y / scale,
        width: width / scale,
        height: height / scale
      })) {
        const type = element.getElementType(id)

        if (!type || !types.has(type)) {
          continue
        }

        const pose = session.nodePose(id)

        if (!pose) {
          continue
        }

        const fields = nodes.get(type)?.fields ?? {}
        const data = editor.getElementProperties(id, [
          'width',
          'height',
          ...Object.keys(fields)
        ])

        if (!data) {
          continue
        }

        const values: Fields = {}

        for (const name of Object.keys(fields)) {
          const value = data[name]

          if (
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean'
          ) {
            values[name] = value
          }
        }

        yield {
          type,
          id,
          fields: values,
          scale,
          width: Number(data.width),
          height: Number(data.height),
          rotation: pose.rotation,
          x: position.x + pose.x * scale,
          y: position.y + pose.y * scale
        }
      }
    },

    update(type, id, patch) {
      const fields = nodes.get(type)?.fields

      if (
        !fields ||
        element.getElementType(id) !== type ||
        Object.entries(patch).some(
          ([name, value]) =>
            !Object.hasOwn(fields, name) || typeof value !== typeof fields[name]
        )
      ) {
        throw new Error('Invalid node update')
      }

      element.updateElementProperties([id], patch)
    },

    observe(fn) {
      const offs = [
        editor.observe('viewportPosition', fn),
        editor.observe('zoom', fn),
        editor.common.design.observeDesignChanges(fn)
      ]

      return () => offs.forEach((off) => off())
    }
  }
}
