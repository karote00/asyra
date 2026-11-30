import { IconButton } from './icons'
import type { BoardController } from '../controllers/board'
import { useRef, useState } from 'react'
import type { createSession } from '../init/session'
import {
  download,
  exportDocument,
  exportPng,
  importDocument
} from '../persistence/transfer'

export function DocumentMenu({
  session,
  controller
}: {
  session: ReturnType<typeof createSession>
  controller: BoardController
}) {
  const importInput = useRef<HTMLInputElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [links, setLinks] = useState<{ edit: string; view: string } | null>(
    null
  )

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
    <div className="absolute left-3 top-[76px] z-30 flex items-center gap-0.5 rounded-xl border border-slate-200/80 bg-white p-1 text-xs shadow-sm md:left-4 md:top-[84px]">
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
        <IconButton
          icon="share"
          label="Share board"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const response = await fetch('/api/rooms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: await (await exportDocument(session)).text()
              })
              const room = await response.json()

              if (!response.ok) {
                throw new Error(room.error)
              }

              const url = new URL(location.href)

              url.search = ''
              url.searchParams.set('room', room.room)
              url.searchParams.set('token', room.edit)
              const edit = url.href

              url.searchParams.set('token', room.view)
              const view = url.href

              setLinks({ edit, view })
            })
          }
        />
      )}
      {links && (
        <div className="absolute left-0 top-full mt-2 grid w-64 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
          <a href={links.edit} target="_blank" rel="noopener noreferrer">
            Open shared board
          </a>
          <label>
            Edit link
            <input
              aria-label="Edit link"
              readOnly
              value={links.edit}
              className="w-full border"
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <label>
            View link
            <input
              aria-label="View link"
              readOnly
              value={links.view}
              className="w-full border"
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
        </div>
      )}
      {!session.readOnly && (
        <div>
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

                  url.searchParams.set('board', id)
                  location.assign(url)
                })
              }
            }}
          />
        </div>
      )}
      {!session.readOnly && (
        <div>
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
                  if (!session.assets) {
                    throw new Error('Image provider is missing')
                  }

                  const asset = await session.assets.add(file)
                  const scale = Math.min(
                    1,
                    400 / Math.max(asset.width, asset.height)
                  )
                  const point = controller.world({
                    x: window.innerWidth / 2 - 100,
                    y: window.innerHeight / 2 - 100
                  })
                  const id = session.commands.create('image', {
                    ...point,
                    width: asset.width * scale,
                    height: asset.height * scale,
                    assetId: asset.id,
                    radius: 0,
                    borderStyle: 'none'
                  })

                  controller.select([id])
                })
              }
            }}
          />
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="absolute left-0 top-full mt-2 w-64 rounded-lg bg-white p-3 text-red-700 shadow-lg"
        >
          {error}
        </p>
      )}
    </div>
  )
}
