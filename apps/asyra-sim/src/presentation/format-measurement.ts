export const formatMeasurement = (value: number, fractionDigits = 2): string =>
  value.toFixed(fractionDigits)

// Keep residual oxide distinguishable from a cleared opening at display precision.
export function formatOxideThickness(nanometers: number): string {
  const text = formatMeasurement(nanometers)

  return nanometers > 0 && text === '0.00' ? '<0.01' : text
}
