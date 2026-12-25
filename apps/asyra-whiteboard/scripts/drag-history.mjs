/* global window, performance */
import {
  undoWithRenderPolicy,
  redoWithRenderPolicy
} from '@asyra/reactive-events'

// Compare replay with a normal plural move on the same document. The control
// deliberately adds a new action and runs only after both history assertions.
export async function measureDragHistory({
  history,
  expected,
  phases,
  links,
  progressive
}) {
  const { session, controller } = window.board
  const { core, projection } = session
  const selected = new Set(
    expected.filter(({ dx, dy }) => dx || dy).map(({ id }) => id)
  )

  function checkSelection(name) {
    const ids = controller.get('selected')

    if (
      ids.length !== selected.size ||
      ids.some((id) => !selected.has(id)) ||
      new Set(ids).size !== ids.length
    ) {
      throw new Error(name + ' changed selection membership')
    }
  }

  checkSelection('release')
  const timings = {}

  async function check(name, apply, moved, depth) {
    if (window.profileStage === name) {
      await window.startReleaseProfile()
    }

    phases?.start(name)
    const start = performance.now()

    await apply()
    timings[name + 'SettledMs'] = performance.now() - start
    await window.next()
    timings[name + 'Ms'] = performance.now() - start
    if (window.profileStage === name) {
      timings.cpu = await window.endReleaseProfile()
    }

    checkSelection(name)
    if (core.getUndoHistoryDepth() !== history + depth) {
      throw new Error(name + ' changed the expected history')
    }

    const saved = await core.save()

    for (let i = 0; i < expected.length; i++) {
      const { id, x, y, dx, dy } = expected[i]
      const data =
        saved.props[saved.sceneTree.elements['node-' + i].props.position]
      const node = projection.get(id)
      const point = core.elementLocalToWorkspace(id, { x: 0, y: 0 })
      const targetX = x + (moved ? dx : 0)
      const targetY = y + (moved ? dy : 0)

      if (
        data.x !== targetX ||
        data.y !== targetY ||
        node.x !== targetX ||
        node.y !== targetY ||
        point.x !== targetX ||
        point.y !== targetY
      ) {
        throw new Error(name + ' did not restore ' + id)
      }
    }

    for (let i = 0; i < links; i++) {
      const [source, target, arrow] = [0, 1, 2].map((n) =>
        projection.get('node-' + (3 * i + n))
      )
      const path = core.getElementComputedData(arrow.id, [
        'resolvedPoints'
      ]).resolvedPoints

      if (
        arrow.x + path[0].x !== source.x + 80 ||
        arrow.y + path[0].y !== source.y + 30 ||
        arrow.x + path.at(-1).x !== target.x ||
        arrow.y + path.at(-1).y !== target.y + 30
      ) {
        throw new Error(name + ' detached ' + arrow.id)
      }
    }

    await window.next()
  }

  // The pointer session already ended. Ask Core to expose each actual paint
  // boundary without changing the recorded delivery sequence or slice size.
  const replay = (action, run) => {
    if (!progressive) {
      return session[action]()
    }

    const key = action + 'Paints'

    timings[key] = 0

    return run({
      mode: 'progressive',

      waitForPaint: async () => {
        await window.next()
        timings[key]++
      }
    })
  }

  await check('undo', () => replay('undo', undoWithRenderPolicy), false, 0)
  await check('redo', () => replay('redo', redoWithRenderPolicy), true, 1)
  const updates = expected
    .filter(({ dx, dy }) => dx || dy)
    .map(({ id, x, y }) => ({ id, x, y }))

  await check('inverseMove', () => session.commands.move(updates), false, 2)

  return timings
}
