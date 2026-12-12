import * as lodashModule from 'lodash'

const isEqual = (lodashModule.default ?? lodashModule).isEqual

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
        return isEqual(left, right)
      }

      if (a !== b && !(Number.isNaN(a) && Number.isNaN(b))) {
        return false
      }
    }

    return true
  }

  return isEqual(left, right)
}
