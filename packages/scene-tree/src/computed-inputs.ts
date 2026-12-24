import type { ElementInstanceTypes } from '@asyra/utils'
import { readComputedField } from './components/computed.js'

export function validateComputedInputs(keys: readonly string[]) {
  const inputs = new Set<string>()

  for (const key of keys) {
    if (
      typeof key !== 'string' ||
      !key ||
      key in Object.prototype ||
      inputs.has(key)
    ) {
      throw new TypeError('[SceneTree] Expected unique computed field names')
    }

    inputs.add(key)
  }

  return [...inputs]
}

export function readComputedInputs(
  computed: ElementInstanceTypes['computed'],
  keys: readonly string[]
) {
  const values: Record<string, unknown> = {}

  for (const key of keys) {
    const value = readComputedField(computed, key)

    if (
      value === undefined ||
      (typeof value === 'number' && !Number.isFinite(value))
    ) {
      throw new Error('[SceneTree] Missing or invalid computed field ' + key)
    }

    values[key] = value
  }

  return values
}
