export interface RenderLayerRegistration {
  name: string
  layer: unknown
  zIndex?: number
  shouldUpdate?: () => boolean
  update?: () => boolean | undefined
  /** Observe presentation state; Render owns demand scheduling and retirement. */
  subscribe?: (changed: () => void) => () => void
}
