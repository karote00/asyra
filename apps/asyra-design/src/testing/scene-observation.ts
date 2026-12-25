import { FillKinds, isRecord, type FillAttrs } from '@asyra/utils'
import { isVectorTopology } from '../common-apis/element/vector-topology'

export function readBounds(value: unknown) {
  if (!isRecord(value)) {
    throw new Error('Missing computed geometry')
  }

  const { x, y, width, height } = value

  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    ![x, y, width, height].every(Number.isFinite)
  ) {
    throw new Error('Invalid computed geometry')
  }

  return { x, y, width, height }
}

export function readVector(value: unknown) {
  if (!isRecord(value)) {
    throw new Error('Missing vector data')
  }

  const { pointCoordinateSpace, closed, fills } = value

  if (!isVectorTopology(value)) {
    throw new Error('Missing computed vector topology')
  }

  return {
    ...readBounds(value),
    points: value.points,
    segments: value.segments,
    networks: value.networks,
    pointCoordinateSpace,
    closed,
    fills
  }
}

// Observe the strategy input independently of canonical data and canvas pixels.
export function readRenderSnapshot(graphic: unknown) {
  if (
    !graphic ||
    typeof graphic !== 'object' ||
    !('__renderDataSnapshot' in graphic)
  ) {
    return undefined
  }

  const snapshot = graphic.__renderDataSnapshot

  return isRecord(snapshot) ? snapshot : undefined
}

type ObservedFill = Pick<
  FillAttrs,
  'id' | 'color' | 'kind' | 'visible' | 'opacity' | 'gradient'
>

export function readFills(value: unknown) {
  if (
    !Array.isArray(value) ||
    !value.every(
      (row): row is ObservedFill =>
        isRecord(row) &&
        typeof row.id === 'string' &&
        typeof row.color === 'string' &&
        (row.kind === FillKinds.SOLID || row.kind === FillKinds.GRADIENT) &&
        typeof row.opacity === 'number' &&
        typeof row.visible === 'boolean' &&
        (row.gradient === null ||
          (isRecord(row.gradient) &&
            typeof row.gradient.gradientType === 'string' &&
            Array.isArray(row.gradient.gradientStops) &&
            row.gradient.gradientStops.every(
              (stop) =>
                isRecord(stop) &&
                typeof stop.position === 'number' &&
                typeof stop.color === 'string' &&
                typeof stop.opacity === 'number'
            ) &&
            Array.isArray(row.gradient.gradientHandles) &&
            row.gradient.gradientHandles.every(
              (point) =>
                isRecord(point) &&
                typeof point.x === 'number' &&
                typeof point.y === 'number'
            )))
    )
  ) {
    throw new Error('Invalid computed fills')
  }

  return value
}
