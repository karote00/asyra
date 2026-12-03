import { useId, useRef, useState, useSyncExternalStore } from 'react'
import type { createSession } from '../init/session'

export function DocumentTitle({
  session
}: {
  session: ReturnType<typeof createSession>
}) {
  const name = useSyncExternalStore(session.title.subscribe, session.title.get)
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const errorId = useId()
  const skipBlur = useRef(false)

  function commit() {
    if (draft === null) {
      return true
    }

    try {
      session.commands.rename(draft)
      setDraft(null)
      setError('')

      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))

      return false
    }
  }

  return (
    <div
      className={`relative grid h-8 min-w-0 max-w-52 ${draft !== null ? 'w-52' : ''}`}
    >
      <span
        aria-hidden="true"
        className="invisible overflow-hidden whitespace-pre px-2 text-[13px] font-semibold"
      >
        {name}
      </span>
      <input
        aria-label="Board name"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        readOnly={session.readOnly}
        maxLength={120}
        value={draft ?? name}
        onFocus={() => {
          if (!session.readOnly) {
            if (draft === null) {
              setDraft(name)
            }
          }
        }}
        onChange={(e) => {
          setDraft(e.target.value)
          setError('')
        }}
        onBlur={() => {
          if (skipBlur.current) {
            skipBlur.current = false
          } else {
            commit()
          }
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) {
            return
          }

          if (e.key === 'Enter') {
            e.preventDefault()
            if (commit()) {
              skipBlur.current = true
              e.currentTarget.blur()
            }
          }

          if (e.key === 'Escape') {
            e.preventDefault()
            setDraft(null)
            setError('')
            skipBlur.current = true
            e.currentTarget.blur()
          }
        }}
        title={name}
        className="absolute inset-0 h-8 w-full min-w-0 rounded-md px-2 text-[13px] font-semibold text-slate-800 outline-none hover:bg-slate-50 focus:bg-slate-50 focus:ring-1 focus:ring-inset focus:ring-blue-500"
      />
      {error && (
        <p
          id={errorId}
          role="alert"
          className="absolute left-0 top-full z-50 w-60 rounded-lg bg-white p-2 text-xs text-red-600 shadow-lg"
        >
          {error}
        </p>
      )}
    </div>
  )
}
