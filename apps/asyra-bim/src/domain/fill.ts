import { FillKinds, type FillAttrs } from '@asyra/utils'

/** The supported spatial material subset of the shared Fill contract. */
export type SolidFill = Readonly<
  Pick<FillAttrs, 'color' | 'opacity'> & { kind: typeof FillKinds.SOLID }
>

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
    typeof fill.color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(fill.color) ||
    typeof fill.opacity !== 'number' ||
    !Number.isFinite(fill.opacity) ||
    fill.opacity < 0 ||
    fill.opacity > 1
  ) {
    throw new Error('Fill requires a hex RGB color and opacity from 0 to 1')
  }

  return Object.freeze({
    kind: FillKinds.SOLID,
    color: fill.color.toLowerCase(),
    opacity: fill.opacity
  })
}
