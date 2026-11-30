import { useState, useSyncExternalStore } from 'react'
import type { createSession } from '../init/session'

export function DocumentTitle({
  session
}: {
  session: ReturnType<typeof createSession>
}) {
  const name = useSyncExternalStore(session.title.subscribe, session.title.get)
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')

  function commit() {
    if (draft === null) {
      return
    }

    try {
      session.commands.rename(draft)
      setDraft(null)
      setError('')
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div className="relative w-44 min-w-0">
      <input
        aria-label="Board name"
        readOnly={session.readOnly}
        maxLength={120}
        value={draft ?? name}
        onFocus={() => {
          if (!session.readOnly) {
            setDraft(name)
          }
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) {
            return
          }

          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }

          if (e.key === 'Escape') {
            e.preventDefault()
            setDraft(null)
            setError('')
          }
        }}
        className="w-full min-w-0 rounded px-1 py-0.5 text-[13px] font-semibold text-slate-800 outline-none hover:bg-slate-50 focus:bg-slate-50"
      />
      <div className="px-1 text-[10px] text-slate-400">
        {session.readOnly ? 'View only' : 'Asyra Whiteboard'}
      </div>
      {error && (
        <p
          role="alert"
          className="absolute left-0 top-full z-50 w-60 rounded-lg bg-white p-2 text-xs text-red-600 shadow-lg"
        >
          {error}
        </p>
      )}
    </div>
  )
}
