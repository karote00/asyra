import { createDrawingFraming } from './drawing-framing-controller.mjs'

export const installDrawingFraming = async () => {
  const [{ core }, { viewportApis }, { observeDesignChanges }] =
    await Promise.all([
      import('../../src/testing/runtime-access.ts'),
      import('../../src/common-apis/viewport.ts'),
      import('../../src/common-apis/design-review.ts')
    ])

  return createDrawingFraming({
    observeChanges: observeDesignChanges,

    observeFrames: (listener) => core.subscribeToFrameComplete(listener),

    isSettled: () => core.isTransactionBoundaryIdle(),

    readBounds: () => core.getAllElementsBounds(),

    readArea: () =>
      globalThis.document
        .getElementById('viewport-anchor')
        ?.getBoundingClientRect(),

    readViewport: () => ({
      ...viewportApis.getPosition(),
      scale: viewportApis.getScale()
    }),

    fit: () => viewportApis.zoomFit()
  })
}
