/* global document, window */
import { createFixtureWriter } from './board-fixture.mjs'
import { measureDragHistory } from './drag-history.mjs'
import { profileDrag } from './drag-phases.mjs'
import { mountWorkspace } from '../src/workspace'
import { createValues } from '../src/domain/model'

window.profileDrag = profileDrag
window.measureDragHistory = measureDragHistory

const mount = (options) =>
  mountWorkspace(document.body, {
    open: async () => ({
      options,

      activate: () => undefined,

      cancel: async () => undefined
    })
  })

window.openBoard = async (count, links, shapesOnly) => {
  const seed = await mount({})
  const seedId = seed.session.commands.create('rectangle')
  const data = await seed.session.core.save()

  await seed.destroy()
  const tree = data.sceneTree
  const workspace = tree.elements[tree.workspace]
  const template = tree.elements[seedId]
  const writeNode = createFixtureWriter(data, template)

  workspace.children = []
  tree.elements = { [workspace.id]: workspace }
  for (let i = 0; i < count; i++) {
    const id = 'node-' + i,
      prop = 'prop-' + i
    const pair = Math.floor(i / 3)
    const x = 320 + (pair % 40) * 460,
      y = 200 + Math.floor(pair / 40) * 160
    const values =
      i < 3 * links
        ? [
            createValues('rectangle', { x, y, width: 80, height: 60 }),
            createValues('rectangle', { x: x + 240, y, width: 80, height: 60 }),
            shapesOnly
              ? createValues('rectangle', {
                  x: x + 80,
                  y: y + 30,
                  width: 160,
                  height: 1
                })
              : createValues('arrow', {
                  x: x + 80,
                  y: y + 30,
                  width: 160,
                  height: 1,
                  points: [
                    { x: 0, y: 0 },
                    { x: 160, y: 0 }
                  ],
                  start: { targetId: 'node-' + (i - 2), u: 1, v: 0.5 },
                  end: { targetId: 'node-' + (i - 1), u: 0, v: 0.5 }
                })
          ][i % 3]
        : createValues(['rectangle', 'ellipse', 'note'][i % 3], {
            x: 320 + (i % 200) * 120,
            y: 200 + Math.ceil(links / 40) * 160 + Math.floor(i / 200) * 100,
            width: 80,
            height: 60,
            text: i % 3 === 2 ? 'N' + i : ''
          })

    writeNode(id, prop, values)
    workspace.children.push(id)
  }

  // Keep the grabbed source on top even within the low-zoom hit tolerance.
  workspace.children.push(workspace.children.shift())
  window.board = await mount({ document: data })
}
