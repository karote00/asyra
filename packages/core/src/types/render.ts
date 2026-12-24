import type {
  CreateRenderGradientFillOptions,
  RenderFillStyle,
  EvenOddFillOptions,
  EvenOddFillResult,
  CreateMeshProjectionOptions,
  MeshProjection,
  RenderInteractionTarget,
  RenderInteractionHandlerRegistration,
  RenderInteractionEventType,
  RenderLayerRegistration
} from '@asyra/render'

export type { RenderLayerRegistration } from '@asyra/render'

export interface RegisterRenderLayerOptions {
  override?: boolean
}

export interface RenderRawAPIs {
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
  renderIsReady: () => void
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

export type RegisterRenderLayer = RenderRawAPIs['registerRenderLayer']
export type RenderAPIs = RenderRawAPIs
