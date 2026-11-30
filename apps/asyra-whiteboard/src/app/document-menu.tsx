import type { BoardController } from '../controllers/board'
import { useState } from 'react'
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
    <div className="absolute left-5 top-24 z-20 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm">
      <button
        disabled={busy}
        onClick={() =>
          void run(async () =>
            download(await exportDocument(session), 'whiteboard.json')
          )
        }
      >
        Export JSON
      </button>
      <button
        disabled={busy}
        onClick={() =>
          void run(async () =>
            download(await exportPng(session), 'whiteboard.png')
          )
        }
      >
        Export PNG
      </button>
      {!session.readOnly && (
        <button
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
        >
          Share board
        </button>
      )}
      {links && (
        <div className="grid max-w-48 gap-2">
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
        <label className="cursor-pointer">
          Import JSON
          <input
            aria-label="Import JSON"
            type="file"
            accept=".json,application/json"
            disabled={busy}
            className="block max-w-36 text-xs"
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
        </label>
      )}
      {!session.readOnly && (
        <label className="cursor-pointer">
          Add image
          <input
            aria-label="Add image"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            className="block max-w-36 text-xs"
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
        </label>
      )}
      {error && (
        <p role="alert" className="max-w-48 text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
