import { useEffect, useRef, useState, type RefObject } from 'react'
import type { createSession } from '../init/session'
import { createSharedLinks, type ShareLinks } from '../controllers/document'
import { Dialog } from './dialog'
import { Icon, IconButton } from './icons'

export function ShareDialog({
  session,
  anchor,
  onClose
}: {
  session: ReturnType<typeof createSession>
  anchor: RefObject<HTMLElement | null>
  onClose(): void
}) {
  const [links, setLinks] = useState<ShareLinks | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const [attempt, setAttempt] = useState(0)
  const alive = useRef(true)

  useEffect(() => {
    const abort = new AbortController()

    alive.current = true
    setError('')
    setLinks(null)
    void createSharedLinks(session, abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) {
          setLinks(value)
        }
      })
      .catch((error) => {
        if (!abort.signal.aborted) {
          setError(error instanceof Error ? error.message : String(error))
        }
      })

    return () => {
      alive.current = false
      abort.abort()
    }
  }, [session, attempt])

  async function copy(kind: keyof ShareLinks) {
    if (!links) {
      return
    }

    try {
      await navigator.clipboard.writeText(links[kind])
      if (alive.current) {
        setCopied(kind)
        setError('')
      }
    } catch {
      if (alive.current) {
        setError('Copy is unavailable. Select and copy the link below.')
      }
    }
  }

  return (
    <Dialog label="Share board" anchor={anchor} onClose={onClose}>
      <div className="relative p-4">
        <div className="absolute right-2 top-2">
          <IconButton
            label="Close sharing"
            icon="close"
            size="compact"
            tooltipSide="bottom"
            tooltipAlign="end"
            onClick={onClose}
          />
        </div>
        {links ? (
          <div className="grid gap-4">
            {(['edit', 'view'] as const).map((kind) => (
              <div key={kind} className="grid gap-2">
                <label
                  htmlFor={`share-${kind}`}
                  className="flex items-center gap-2 text-xs font-medium text-slate-700"
                >
                  <Icon name={kind === 'edit' ? 'draw' : 'eye'} size={16} />
                  {kind === 'edit' ? 'Can edit' : 'Can view'}
                </label>
                <div className="flex min-w-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                  <input
                    id={`share-${kind}`}
                    aria-label={kind === 'edit' ? 'Edit link' : 'View link'}
                    value={links[kind]}
                    readOnly
                    onFocus={(event) => event.currentTarget.select()}
                    className="h-8 min-w-0 flex-1 rounded px-2 text-[11px] text-slate-500 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-blue-500"
                  />
                  <IconButton
                    label={`Copy ${kind} link`}
                    icon={copied === kind ? 'check' : 'copy'}
                    size="compact"
                    tooltipAlign="end"
                    onClick={() => void copy(kind)}
                  />
                  <a
                    href={links[kind]}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${kind} board`}
                    title={`Open ${kind} board`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                  >
                    <Icon name="external" size={18} />
                  </a>
                </div>
              </div>
            ))}
            <p className="text-[11px] leading-4 text-slate-500">
              Links open a shared copy of this board.
            </p>
          </div>
        ) : (
          <div
            className={`grid gap-3 pr-7 ${error ? 'pt-1' : 'min-h-24 content-center'}`}
          >
            {error && (
              <p role="alert" className="text-xs leading-5 text-red-700">
                {error}
              </p>
            )}
            {!error && (
              <p role="status" className="text-xs text-slate-500">
                Creating shared links…
              </p>
            )}
            {error && (
              <button
                type="button"
                aria-label="Retry sharing"
                onClick={() => setAttempt((value) => value + 1)}
                className="w-fit rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                Try again
              </button>
            )}
          </div>
        )}
        {error && links && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 p-3 text-xs leading-5 text-red-700"
          >
            {error}
          </p>
        )}
        <p role="status" className="sr-only">
          {copied ? 'Copied link' : ''}
        </p>
      </div>
    </Dialog>
  )
}
