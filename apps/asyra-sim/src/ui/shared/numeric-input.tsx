import { useState, type ComponentProps } from 'react'
import { formatMeasurement } from '../../presentation/format-measurement'

type Props = Omit<ComponentProps<'input'>, 'value'> & {
  value: number | string
  fractionDigits?: number
}

export function NumericInput({
  value,
  fractionDigits,
  min,
  max,
  onFocus,
  onBlur,
  ...props
}: Props) {
  const [focused, setFocused] = useState(false)
  // A string is an edit in progress, including an empty or rejected draft.
  const display =
    fractionDigits !== undefined && !focused && typeof value === 'number'

  return (
    <input
      {...props}
      type="number"
      value={display ? formatMeasurement(value, fractionDigits) : value}
      min={
        display && min !== undefined
          ? formatMeasurement(Number(min), fractionDigits)
          : min
      }
      max={
        display && max !== undefined
          ? formatMeasurement(Number(max), fractionDigits)
          : max
      }
      onFocus={(event) => {
        setFocused(true)
        onFocus?.(event)
      }}
      onBlur={(event) => {
        onBlur?.(event)
        setFocused(false)
      }}
    />
  )
}
