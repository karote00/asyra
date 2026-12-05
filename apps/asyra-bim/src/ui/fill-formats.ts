import {
  type ColorFormatDefinition,
  hsvaToRgba,
  rgbaToHsva,
  rgbaToHex,
  parseColor,
  hsvaToHsla,
  hslaToHsva
} from '@asyra/design-system'

/** App-selected formats; conversions use the shared ColorPicker implementation. */
export const fillFormats: ColorFormatDefinition[] = [
  {
    id: 'hex',
    label: 'HEX',

    toValues: (value) => [
      rgbaToHex({ ...hsvaToRgba(value), a: 1 }).replace('#', '')
    ],

    fromValues: (values, current) => {
      if (!/^[0-9a-f]{6}$/i.test(values[0])) {
        return null
      }

      const color = parseColor(`#${values[0]}`)

      return color ? { ...rgbaToHsva(color), a: current.a } : null
    }
  },
  {
    id: 'rgb',
    label: 'RGB',

    toValues: (value) => {
      const { r, g, b } = hsvaToRgba(value)

      return [r, g, b].map((n) => String(Math.round(n)))
    },

    fromValues: (values, current) => {
      const [r, g, b] = values.map(Number)

      if (![r, g, b].every((n) => Number.isFinite(n) && n >= 0 && n <= 255)) {
        return null
      }

      return rgbaToHsva({ r, g, b, a: current.a })
    }
  },
  {
    id: 'hsl',
    label: 'HSL',

    toValues: (value) => {
      const { h, s, l } = hsvaToHsla(value)

      return [h, s * 100, l * 100].map((n) => String(Math.round(n)))
    },

    fromValues: (values, current) => {
      const [h, s, l] = values.map(Number)

      if (
        !Number.isFinite(h) ||
        ![s, l].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
      ) {
        return null
      }

      return hslaToHsva({ h, s: s / 100, l: l / 100, a: current.a })
    }
  }
]
