import { useId, useRef, useState } from 'react'
import { Icon } from './icons'

export function DraftField({
  label,
  value,
  onCommit,
  suffix = '',
  hiddenLabel = false,
  numeric = false
}: {
  label: string
  value: string | undefined
  onCommit(value: string): void
  suffix?: string
  hiddenLabel?: boolean
  numeric?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const skipBlur = useRef(false)
  const errorId = useId()

  function commit() {
    if (draft === null) {
      return true
    }

    try {
      onCommit(draft)
      setDraft(null)
      setError('')

      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))

      return false
    }
  }

  return (
    <label className="grid min-w-0 flex-1 self-start gap-1.5 text-[11px] text-slate-500">
      <span className={hiddenLabel ? 'sr-only' : ''}>{label}</span>
      <span
        className={`flex min-w-0 items-center gap-1 rounded-md bg-slate-100/80 px-2 ring-inset focus-within:ring-1 ${error ? 'ring-1 ring-red-500' : 'focus-within:ring-blue-500'}`}
      >
        <input
          aria-label={label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          type="text"
          inputMode={numeric ? 'decimal' : 'text'}
          value={draft ?? value ?? ''}
          placeholder={value === undefined ? 'Mixed' : undefined}
          onChange={(event) => {
            setDraft(event.target.value)
            setError('')
          }}
          onBlur={() => {
            if (skipBlur.current) {
              skipBlur.current = false
            } else {
              commit()
            }
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return
            }

            if (event.key === 'Enter') {
              event.preventDefault()
              if (commit()) {
                skipBlur.current = true
                event.currentTarget.blur()
              }
            }

            if (event.key === 'Escape') {
              event.preventDefault()
              setDraft(null)
              setError('')
              skipBlur.current = true
              event.currentTarget.blur()
            }
          }}
          className="h-8 w-full min-w-0 border-0 bg-transparent text-xs tabular-nums text-slate-800 outline-none placeholder:text-slate-400"
        />
        {suffix && (
          <span aria-hidden className="text-[10px] text-slate-400">
            {suffix}
          </span>
        )}
      </span>
      {error && (
        <span
          id={errorId}
          role="alert"
          className="break-words text-[11px] leading-4 text-red-600"
        >
          {error}
        </span>
      )}
    </label>
  )
}

export function ColorField({
  label,
  value,
  onCommit
}: {
  label: string
  value: string | undefined
  onCommit(value: string): void
}) {
  const empty = value === 'none' || value === undefined

  return (
    <div className="grid min-w-0 gap-1.5">
      <span className="text-[11px] text-slate-500">{label}</span>
      <div className="flex min-w-0 items-start gap-2">
        <label className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white text-slate-400 focus-within:ring-1 focus-within:ring-inset focus-within:ring-blue-500">
          <span
            aria-hidden
            className="absolute inset-1 rounded-sm"
            style={{ backgroundColor: empty ? undefined : value }}
          />
          {empty && <Icon name="none" size={18} />}
          <input
            type="color"
            aria-label={label}
            value={empty ? '#ffffff' : value}
            onChange={(event) => onCommit(event.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <DraftField
          label={`${label} hex`}
          hiddenLabel
          value={value}
          onCommit={onCommit}
        />
      </div>
    </div>
  )
}
