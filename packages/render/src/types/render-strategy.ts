import type { RenderElementData } from '../types.js'
import type { RenderGraphics } from './render-object.js'
import type { DataTypes } from '@asyra/utils'

export interface DirectFieldChange {
  readonly key: string
  readonly before: DataTypes
  readonly after: DataTypes
}

export interface DirectFieldRow {
  readonly id: string
  readonly changes: readonly DirectFieldChange[]
}

// Optional for a uniform update. Values are absolute and valid only during
// the strategy call. Order identifies the same verified element sequence.
export interface FieldUpdateBatch {
  readonly keys: readonly [string, string]
  readonly after: readonly [Float64Array, Float64Array]
  readonly order: object
}

export type DirectFieldRowsUpdate = (
  graphics: readonly RenderGraphics[],
  rows: readonly DirectFieldRow[],
  batch?: FieldUpdateBatch
) => boolean

export interface RenderStrategyCapabilities {
  /** Opt in for an ordered group of distinct direct fields. Singletons,
   * mixed inputs and repeated keys keep their ordinary dispatch semantics. */
  readonly directPropertyBatch?: {
    readonly keys: readonly string[]
    readonly updateMany?: DirectFieldRowsUpdate
    readonly update: (
      graphic: RenderGraphics,
      changes: readonly DirectFieldChange[]
    ) => void
  }
  readonly directPropertyKeys?: readonly string[]
  readonly updateProperty?: (
    graphic: RenderGraphics,
    key: string,
    before: DataTypes,
    after: DataTypes
  ) => void
}

/**
 * @deprecated Use `RenderGraphics`. This independent structural facade keeps
 * existing Pixi-annotated callbacks source-compatible without importing Pixi.
 */
export interface RenderStrategyGraphic {
  bezierCurveTo(
    controlPoint1X: number,
    controlPoint1Y: number,
    controlPoint2X: number,
    controlPoint2Y: number,
    destinationX: number,
    destinationY: number
  ): RenderStrategyGraphic
  clear(): RenderStrategyGraphic
  closePath(): RenderStrategyGraphic
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number
  ): RenderStrategyGraphic
  fill(style: unknown): RenderStrategyGraphic
  lineTo(x: number, y: number): RenderStrategyGraphic
  moveTo(x: number, y: number): RenderStrategyGraphic
  rect(
    x: number,
    y: number,
    width: number,
    height: number
  ): RenderStrategyGraphic
  stroke(style: unknown): RenderStrategyGraphic
  hitArea?: unknown
  renderable: boolean
  visible: boolean
  x: number
  y: number
}

export type EngineNeutralRenderStrategy<
  TAppData extends object = Record<never, never>
> = ((graphic: RenderGraphics, data: RenderElementData & TAppData) => void) &
  RenderStrategyCapabilities

/**
 * @deprecated Use `EngineNeutralRenderStrategy`. This bivariant compatibility
 * signature keeps existing explicitly annotated Graphics-like callbacks
 * assignable during the migration window without importing a concrete SDK.
 */
export type RenderStrategy = {
  bivarianceHack(graphic: RenderStrategyGraphic, data: RenderElementData): void
}['bivarianceHack'] &
  RenderStrategyCapabilities
