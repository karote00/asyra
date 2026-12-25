import type { Page } from '@playwright/test'
import type { Point } from './area-input'

/** Replay the same path without browser pacing. No render flush or history in the loop. */
export function measureAreaComputation(
  page: Page,
  from: Point,
  to: Point,
  deep: boolean,
  steps: number
) {
  return page.evaluate(
    async ({ from, to, deep, steps }) => {
      const { core } = await import('../src/testing/runtime-access')
      const { selectionApis } = await import('../src/common-apis/selection')
      const { captureCanvasSelectionScope } =
        await import('../src/controllers/canvas-hierarchy-target')
      const selection = core.getSelection('element')

      if (!selection || selection.getSelectedIds().size) {
        throw new Error('Expected empty selection')
      }

      const scope = captureCanvasSelectionScope()

      if (!scope) {
        throw new Error('Missing canvas selection scope')
      }

      const point = (x: number, y: number) =>
        core.getMousePosInWorkspace({ clientX: x, clientY: y })

      const start = point(from.x, from.y)
      const end = point(to.x, to.y)

      if (!start || !end) {
        throw new Error('Missing workspace coordinates')
      }

      const samples: number[] = []
      const queries: number[] = []
      const preview = selectionApis.beginAreaSelection([], scope)
      const query = core.getElementChangesInBounds

      core.getElementChangesInBounds = (...args) => {
        const began = performance.now()
        const result = query.apply(core, args)

        queries.push(performance.now() - began)

        return result
      }

      const members: number[] = []
      const bounds = {
        x: start.x,
        y: start.y,
        width: end.x - start.x,
        height: end.y - start.y
      }
      let elapsed: number
      let ids: string[]

      try {
        const began = performance.now()

        for (let i = 1; i <= steps; i++) {
          const at = performance.now()

          preview.update(
            {
              ...bounds,
              width: (bounds.width * i) / steps,
              height: (bounds.height * i) / steps
            },
            deep
          )
          samples.push(performance.now() - at)
          members.push(selection.getSelectedIds('snapshot').size)
        }

        elapsed = performance.now() - began
        ids = [...selection.getSelectedIds()]
      } finally {
        core.getElementChangesInBounds = query
        preview.cancel()
      }

      if (selection.getSelectedIds().size) {
        throw new Error('Unclosed preview')
      }

      const expected = selectionApis.getAreaMembers(bounds, [], scope, deep)

      if (
        expected.length !== ids.length ||
        expected.some((id, i) => id !== ids[i])
      ) {
        throw new Error('Incremental and direct query disagree')
      }

      return { ids, elapsed, queries, samples, members }
    },
    { from, to, deep, steps }
  )
}
