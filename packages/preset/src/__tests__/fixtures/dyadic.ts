/** Exact finite IEEE-754 values, without rounding source coordinates to Float32. */
export function dyadicScalar(value: number) {
  if (!Number.isFinite(value)) {
    throw new Error('Non-finite dyadic coordinate')
  }

  const view = new DataView(new ArrayBuffer(8))

  view.setFloat64(0, value)
  const bits = view.getBigUint64(0)
  const encoded = Number((bits >> 52n) & 2047n)
  const significand =
    ((bits & ((1n << 52n) - 1n)) | (encoded ? 1n << 52n : 0n)) *
    (bits >> 63n ? -1n : 1n)

  return { significand, exponent: encoded ? encoded - 1075 : -1074 }
}

export function integerCoordinates(values: ArrayLike<number>) {
  const terms = Array.from(values, dyadicScalar)
  const minimum = terms.reduce(
    (minimum, term) =>
      term.significand ? Math.min(minimum, term.exponent) : minimum,
    Infinity
  )

  return terms.map((term) =>
    term.significand ? term.significand << BigInt(term.exponent - minimum) : 0n
  )
}
