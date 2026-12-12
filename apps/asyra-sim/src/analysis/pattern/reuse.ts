import { grid, sampleMask } from './mask'
import { spreadKernel } from './image'
import type { PatternStudy } from './study'

export const cacheBytes = 8 * 1024 ** 2

function raster(source: PatternStudy) {
  const layout = grid(source.columns)
  const mask = sampleMask(layout, source.apertures)
  const kernel = spreadKernel(layout.pitch)

  return { layout, mask, kernel }
}

// A Worker is the lifetime boundary. A mask revision retires the entire tree.
// For one fixed grid every cached field has exactly the same byte length.
export class StudyFields {
  private key = ''

  private base?: ReturnType<typeof raster>

  private readonly fields = new Map<string, Float64Array>()

  private capacity = 0

  begin(study: PatternStudy) {
    const key = JSON.stringify([study.columns, study.apertures])

    if (!this.base || this.key !== key) {
      const next = raster(study)

      this.fields.clear()
      this.base = next
      this.key = key
      this.capacity = Math.floor(
        (cacheBytes - next.kernel.byteLength - next.mask.byteLength) /
          (next.layout.size * 8)
      )
    }

    return this.base
  }

  field(key: string, solve: () => Float64Array) {
    const stored = this.fields.get(key)

    if (stored) {
      this.fields.delete(key)
      this.fields.set(key, stored)

      return stored
    }

    const value = solve()
    const oldest = this.fields.keys().next()

    if (!oldest.done && this.fields.size >= this.capacity) {
      this.fields.delete(oldest.value)
    }

    this.fields.set(key, value)

    return value
  }
}
