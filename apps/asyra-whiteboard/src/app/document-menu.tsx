import { useRef, useState } from 'react'
import type { BoardController } from '../controllers/board'
import type { createSession } from '../init/session'
import { insertImage } from '../controllers/document'
import {
  download,
  exportDocument,
  exportPng,
  importDocument
} from '../persistence/transfer'
import { IconButton } from './icons'
import { ShareDialog } from './share-dialog'
import { Dialog } from './dialog'

export function DocumentMenu({
  session,
  controller,
  embedded = false
}: {
  session: ReturnType<typeof createSession>
  controller: BoardController
  embedded?: boolean
}) {
  const anchor = useRef<HTMLDivElement>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sharing, setSharing] = useState(false)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div
        ref={anchor}
        aria-label="Document actions"
        data-viewport-inset="top"
        aria-busy={busy}
        className="absolute left-3 top-[76px] z-30 flex items-center gap-0.5 rounded-xl border border-slate-200/80 bg-white p-1 text-xs shadow-sm md:left-4 md:top-[84px]"
      >
        <IconButton
          icon="json"
          tooltipAlign="start"
          label="Export JSON"
          disabled={busy}
          onClick={() =>
            void run(async () =>
              download(await exportDocument(session), 'whiteboard.json')
            )
          }
        />
        <IconButton
          icon="export"
          label="Export PNG"
          disabled={busy}
          onClick={() =>
            void run(async () =>
              download(await exportPng(session), 'whiteboard.png')
            )
          }
        />
        {!session.readOnly && (
          <>
            {!embedded && (
              <>
                <IconButton
                  icon="share"
                  label="Share board"
                  aria-haspopup="dialog"
                  aria-expanded={sharing}
                  disabled={busy}
                  onClick={() => setSharing(true)}
                />
                <IconButton
                  icon="import"
                  label="Import board"
                  disabled={busy}
                  onClick={() => importInput.current?.click()}
                />
                <input
                  ref={importInput}
                  aria-label="Import JSON"
                  type="file"
                  accept=".json,application/json"
                  disabled={busy}
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]

                    event.target.value = ''
                    if (file) {
                      void run(async () => {
                        const id = await importDocument(file)
                        const url = new URL(location.href)

                        url.search = ''
                        url.searchParams.set('board', id)
                        location.assign(url)
                      })
                    }
                  }}
                />
              </>
            )}
            <IconButton
              icon="image"
              label="Insert image"
              disabled={busy}
              onClick={() => imageInput.current?.click()}
            />
            <input
              ref={imageInput}
              aria-label="Add image"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]

                event.target.value = ''
                if (file) {
                  void run(async () => {
                    await insertImage(controller, file)
                  })
                }
              }}
            />
          </>
        )}
        {busy && (
          <span role="status" className="sr-only">
            Working on your file…
          </span>
        )}
      </div>
      {sharing && (
        <ShareDialog
          session={session}
          anchor={anchor}
          onClose={() => setSharing(false)}
        />
      )}
      {error && (
        <Dialog
          label="File operation"
          anchor={anchor}
          onClose={() => setError('')}
        >
          <div className="flex items-start gap-3 p-4">
            <p
              role="alert"
              className="min-w-0 flex-1 break-words text-xs leading-5 text-red-700"
            >
              {error}
            </p>
            <IconButton
              label="Dismiss message"
              icon="close"
              size="compact"
              tooltipSide="bottom"
              tooltipAlign="end"
              onClick={() => setError('')}
            />
          </div>
        </Dialog>
      )}
    </>
  )
}
