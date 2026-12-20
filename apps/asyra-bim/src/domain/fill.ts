import { FillKinds, type FillAttrs } from '@asyra/utils'

/** The supported spatial material subset of the shared Fill contract. */
export type SolidFill = Readonly<
  Pick<FillAttrs, 'color' | 'opacity'> & { kind: typeof FillKinds.SOLID }
>

export const fillKeys = ['fillColor', 'fillOpacity'] as const

export interface FillFields {
  fillColor: string
  fillOpacity: number
}

export const isFillColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

export const isFillOpacity = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 1

export const fillFields = (fill: SolidFill): FillFields => ({
  fillColor: fill.color,
  fillOpacity: fill.opacity
})

export const fillValue = (color: unknown, opacity: unknown): SolidFill => ({
  kind: FillKinds.SOLID,
  color: color as string,
  opacity: opacity as number
})

export function solidFill(color: number): SolidFill {
  if (!Number.isInteger(color) || color < 0 || color > 0xffffff) {
    throw new Error('Fill color must be a 24-bit RGB value')
  }

  return Object.freeze({
    kind: FillKinds.SOLID,
    color: `#${color.toString(16).padStart(6, '0')}`,
    opacity: 1
  })
}

export function admitFill(value: unknown): SolidFill {
  if (!value || typeof value !== 'object') {
    throw new Error('Expected solid Fill')
  }

  const fill = value as Record<string, unknown>

  if (
    Object.keys(fill).length !== 3 ||
    fill.kind !== FillKinds.SOLID ||
    !isFillColor(fill.color) ||
    !isFillOpacity(fill.opacity)
  ) {
    throw new Error('Fill requires a hex RGB color and opacity from 0 to 1')
  }

  return Object.freeze({
    kind: FillKinds.SOLID,
    color: fill.color.toLowerCase(),
    opacity: fill.opacity
  })
}
