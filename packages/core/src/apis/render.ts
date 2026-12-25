import { renderIsReady } from '@asyra/reactive-events'
import type { PositionData } from '@asyra/utils'
import type {
  CreateRenderGradientFillOptions,
  RenderFillStyle,
  CreateMeshProjectionOptions,
  MeshProjection,
  RenderInteractionTarget,
  RenderInteractionHandlerRegistration,
  RenderInteractionEventType
} from '@asyra/render'
import type { EvenOddFillOptions, EvenOddFillResult } from '@asyra/render'
import type {
  RegisterRenderLayerOptions,
  RenderLayerRegistration
} from '../types/render.js'

export interface RenderRequests {
  getElementChangesInBounds: (
    bounds: import('@asyra/render').TrackedRegion
  ) => import('@asyra/render').RegionChanges
  getElementIdsInBounds: (
    bounds: import('@asyra/render').RenderRegion
  ) => string[]
  suspendElementPresentation: (elementId: string) => (() => void) | null
  measureText: (
    layout: import('@asyra/render-engine').RenderEngineTextLayout
  ) => import('@asyra/render-engine').RenderEngineTextMeasurement
  measureElementContentBounds: (
    elementIds: readonly string[]
  ) => import('@asyra/render').RenderContentMeasurement[]
  captureElementSnapshot: (
    elementId: string,
    maxDimension?: number,
    options?: Pick<
      import('@asyra/render-engine').RenderEngineSnapshotQuery,
      'nativeResolution' | 'region'
    >
  ) => import('@asyra/render-engine').RenderEngineSnapshotResult
  initRender: (width: number, height: number, color: number) => Promise<unknown>
  getViewportPosition: () => PositionData
  getViewportScale: () => number
  registerRenderLayer: (
    registration: RenderLayerRegistration,
    options?: RegisterRenderLayerOptions
  ) => void
  unregisterRenderLayer: (name: string) => boolean
  setRenderLayerOrder: (name: string, zIndex: number) => void
  createRenderGradientFillStyle: (
    options: CreateRenderGradientFillOptions
  ) => RenderFillStyle
  createEvenOddFillStyle: (
    options: EvenOddFillOptions
  ) => EvenOddFillResult | null
  createMeshProjection: (options: CreateMeshProjectionOptions) => MeshProjection
  registerRenderInteractionTargets: (
    targets: RenderInteractionTarget | RenderInteractionTarget[],
    options?: { override?: boolean }
  ) => void
  updateRenderInteractionTarget: (
    targetId: string,
    patch:
      | Partial<RenderInteractionTarget>
      | ((current: RenderInteractionTarget) => Partial<RenderInteractionTarget>)
  ) => void
  unregisterRenderInteractionTarget: (targetId: string) => boolean
  clearRenderInteractionTargets: () => void
  registerRenderInteractionHandler: (
    targetId: string | RegExp,
    registration: RenderInteractionHandlerRegistration
  ) => void
  unregisterRenderInteractionHandler: (
    targetId: string,
    eventType?: RenderInteractionEventType
  ) => void
}

export const createRenderAPIs = (requests: RenderRequests) => {
  return {
    getElementChangesInBounds: requests.getElementChangesInBounds,

    getElementIdsInBounds(bounds: import('@asyra/render').RenderRegion) {
      return requests.getElementIdsInBounds(bounds)
    },

    suspendElementPresentation(elementId: string) {
      return requests.suspendElementPresentation(elementId)
    },

    measureText(layout: import('@asyra/render-engine').RenderEngineTextLayout) {
      return requests.measureText(layout)
    },

    measureElementContentBounds(elementIds: readonly string[]) {
      return requests.measureElementContentBounds(elementIds)
    },

    captureElementSnapshot(
      elementId: string,
      maxDimension?: number,
      options?: Pick<
        import('@asyra/render-engine').RenderEngineSnapshotQuery,
        'nativeResolution' | 'region'
      >
    ) {
      return requests.captureElementSnapshot(elementId, maxDimension, options)
    },

    renderIsReady() {
      renderIsReady()
    },

    async initRender(width: number, height: number, color: number) {
      return await requests.initRender(width, height, color)
    },

    registerRenderLayer(
      registration: RenderLayerRegistration,
      options?: RegisterRenderLayerOptions
    ) {
      requests.registerRenderLayer(registration, options)
    },

    setRenderLayerOrder(name: string, zIndex: number) {
      requests.setRenderLayerOrder(name, zIndex)
    },

    unregisterRenderLayer(name: string) {
      return requests.unregisterRenderLayer(name)
    },

    createRenderGradientFillStyle(options: CreateRenderGradientFillOptions) {
      return requests.createRenderGradientFillStyle(options)
    },

    createEvenOddFillStyle(options: EvenOddFillOptions) {
      return requests.createEvenOddFillStyle(options)
    },

    createMeshProjection(options: CreateMeshProjectionOptions) {
      return requests.createMeshProjection(options)
    },

    registerRenderInteractionTargets(
      targets: RenderInteractionTarget | RenderInteractionTarget[],
      options?: { override?: boolean }
    ) {
      requests.registerRenderInteractionTargets(targets, options)
    },

    updateRenderInteractionTarget(
      targetId: string,
      patch:
        | Partial<RenderInteractionTarget>
        | ((
            current: RenderInteractionTarget
          ) => Partial<RenderInteractionTarget>)
    ) {
      requests.updateRenderInteractionTarget(targetId, patch)
    },

    unregisterRenderInteractionTarget(targetId: string) {
      return requests.unregisterRenderInteractionTarget(targetId)
    },

    clearRenderInteractionTargets() {
      requests.clearRenderInteractionTargets()
    },

    registerRenderInteractionHandler(
      targetId: string | RegExp,
      registration: RenderInteractionHandlerRegistration
    ) {
      requests.registerRenderInteractionHandler(targetId, registration)
    },

    unregisterRenderInteractionHandler(
      targetId: string,
      eventType?: RenderInteractionEventType
    ) {
      requests.unregisterRenderInteractionHandler(targetId, eventType)
    }
  }
}
