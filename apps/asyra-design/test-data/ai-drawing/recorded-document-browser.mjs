/* global requestAnimationFrame */
import { setTimeout } from 'node:timers'
import { recordedDocumentReady } from './taipei-101-live-contract.mjs'

export const waitForRecordedDocument = async (page, expectedCount) => {
  const until = Date.now() + 60000

  while (Date.now() < until) {
    const state = await page.evaluate(async () => {
      const { core, getActiveCollaborationHandle } =
        await import('/src/testing/runtime-access.ts')

      return {
        connected: getActiveCollaborationHandle()?.getStatus() === 'connected',
        workspaceId: core.getCurrentWorkspaceId(),
        elementCount: core.deps.sceneTree.getAllElements().size
      }
    })

    if (recordedDocumentReady(state, expectedCount)) {
      await page.evaluate(async () => {
        const { getActiveCollaborationHandle } =
          await import('/src/testing/runtime-access.ts')

        await getActiveCollaborationHandle()?.whenIdle()
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
      })

      return state
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw new Error(
    'The recorded document did not finish loading within 60 seconds.'
  )
}
