import { useEffect, useRef, useState } from 'react'
import { mountWorkspace } from '../workspace'
import { openDocument } from '../init/open-document'

export default function App() {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const container = host.current

    if (!container) {
      return
    }

    const lifetime = new AbortController()
    const opening = mountWorkspace(container, {
      open: () => openDocument(new URL(location.href)),

      signal: lifetime.signal
    })

    void opening
      .then(() => {
        if (!lifetime.signal.aborted) {
          setReady(true)
        }
      })
      .catch((error) => {
        if (!lifetime.signal.aborted) {
          setError(String(error))
        }
      })

    return () => {
      lifetime.abort()
      void opening
        .then((workspace) => workspace.destroy())
        .catch(() => undefined)
    }
  }, [])

  return (
    <main className="relative h-dvh w-full bg-slate-50">
      <div ref={host} className="absolute inset-0" />
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <section className="w-80 max-w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            {error ? (
              <>
                <h2 className="text-sm font-semibold">
                  Unable to open this board
                </h2>
                <p
                  role="alert"
                  className="mt-3 break-words text-xs leading-5 text-slate-600"
                >
                  {error}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    aria-label="Retry opening board"
                    onClick={() => location.reload()}
                    className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Try again
                  </button>
                  <a
                    href="/"
                    className="text-xs font-medium text-blue-600 hover:underline"
                  >
                    Create a local board
                  </a>
                </div>
              </>
            ) : (
              <p role="status" className="text-sm text-slate-500">
                Opening board…
              </p>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
