import * as lodashModule from 'lodash'

const isEqual = (lodashModule.default ?? lodashModule).isEqual

// A different own numeric field proves inequality for ordinary records.
// Never unwrap values, evaluate getters or infer equality from a prefix.
function differentNumericField(a: unknown, b: unknown): boolean {
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === b ||
    Object.getPrototypeOf(a) !== Object.prototype ||
    Object.getPrototypeOf(b) !== Object.prototype ||
    '__wrapped__' in a ||
    '__wrapped__' in b ||
    Symbol.toStringTag in a ||
    Symbol.toStringTag in b
  ) {
    return false
  }

  for (const key in a) {
    const left = Object.getOwnPropertyDescriptor(a, key)
    const right = Object.getOwnPropertyDescriptor(b, key)

    if (
      left?.enumerable &&
      right?.enumerable &&
      typeof left.value === 'number' &&
      typeof right.value === 'number' &&
      left.value !== right.value &&
      !(Number.isNaN(left.value) && Number.isNaN(right.value))
    ) {
      return true
    }
  }

  return false
}

/** Compare property values without generic traversal state for numeric arrays. */
export function arePropertyValuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true
  }

  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) {
      return false
    }

    for (let index = 0; index < left.length; index++) {
      const a: unknown = left[index]
      const b: unknown = right[index]

      if (typeof a !== 'number' || typeof b !== 'number') {
        return !differentNumericField(a, b) && isEqual(left, right)
      }

      if (a !== b && !(Number.isNaN(a) && Number.isNaN(b))) {
        return false
      }
    }

    return true
  }

  return isEqual(left, right)
}
