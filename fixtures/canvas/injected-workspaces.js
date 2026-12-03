import { createDesign } from '@asyra/design'
import { createBoard } from '@asyra/whiteboard'
import { Factory } from './host-factory.js'

const { document } = globalThis

document.body.replaceChildren()
globalThis.factories = [new Factory(), new Factory(), new Factory()]
globalThis.share = async () => {
  const host = document.createElement('section')

  host.style.cssText = 'height:360px;width:720px'
  document.body.append(host)

  return createBoard(host, { factory: globalThis.factories[0] })
}

globalThis.openIndependent = async () => {
  const editors = await Promise.all(
    Array.from({ length: 5 }, async (_, index) => {
      const host = document.createElement('section')

      host.style.cssText = 'height:260px;width:420px'
      document.body.append(host)
      const editor =
        index % 2 ? await createDesign(host) : await createBoard(host)

      return {
        create() {
          if (index % 2) {
            editor.drawRectangle({ x: 10, y: 10, width: 50, height: 50 })
          } else {
            editor.create('rectangle')
          }
        },

        count: () =>
          index % 2 ? editor.getLayers().ids.length : editor.getIds().length,

        editor
      }
    })
  )

  for (const item of editors) {
    item.create()
  }

  await editors[2].editor.undo()
  await editors[3].editor.undo()
  await editors[2].editor.redo()
  const counts = editors.map((item) => item.count())

  await Promise.all(editors.map((item) => item.editor.destroy()))

  return counts
}

globalThis.ready = Promise.all(
  globalThis.factories.map((factory, index) => {
    const target = document.createElement(index === 2 ? 'canvas' : 'section')

    target.style.cssText = 'display:block;height:360px;width:720px'
    document.body.append(target)

    return index === 1
      ? createBoard(target, { factory })
      : createDesign(target, { factory })
  })
)
