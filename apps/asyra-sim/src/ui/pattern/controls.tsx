import { useState } from 'react'
import { NumericInput } from '../shared/numeric-input'
import { formatSeconds } from '../../presentation/format-seconds'
import type { PatternStudy } from '../../analysis/pattern/study'
export interface Editor {
  study: PatternStudy
  edit: (change: Partial<PatternStudy>) => void
  warn: (message: string) => void
}

export function Field({
  label,
  value,
  onValue,
  digits = 2,
  step = 'any'
}: {
  label: string
  value: number
  onValue: (n: number) => void
  digits?: number
  step?: string
}) {
  const [draft, set] = useState<string | null>(null)

  return (
    <label>
      {label}
      <NumericInput
        aria-label={label}
        value={draft ?? value}
        step={step}
        fractionDigits={digits}
        onChange={(e) => set(e.target.value)}
        onBlur={() => {
          if (
            draft !== null &&
            draft !== '' &&
            Number.isFinite(Number(draft))
          ) {
            onValue(Number(draft))
          }

          set(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur()
          }

          if (e.key === 'Escape') {
            set(null)
          }
        }}
      />
    </label>
  )
}

export function Times({
  label,
  values,
  set,
  warn
}: {
  label: string
  values: number[]
  set: (n: number[]) => void
  warn: Editor['warn']
}) {
  const [draft, change] = useState<string | null>(null)

  return (
    <label>
      {label}
      <input
        aria-label={label}
        value={draft ?? values.map(formatSeconds).join(', ')}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur()
          }

          if (e.key === 'Escape') {
            change(null)
          }
        }}
        onBlur={() => {
          if (draft !== null) {
            const parts = draft.split(',').map((v) => v.trim())

            if (parts.some((p) => !p || !Number.isFinite(Number(p)))) {
              warn('Enter times in seconds separated by commas.')
            } else {
              set(parts.map(Number))
            }
          }

          change(null)
        }}
      />
    </label>
  )
}
