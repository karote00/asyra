import type { createSession } from '../init/session'
import type { BoardController } from './board'
import { exportDocument } from '../persistence/transfer'

type Session = ReturnType<typeof createSession>
export interface ShareLinks {
  edit: string
  view: string
}

export async function createSharedLinks(
  session: Session,
  signal: AbortSignal
): Promise<ShareLinks> {
  const body = await (await exportDocument(session)).text()

  signal.throwIfAborted()
  const response = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal
  })
  const room = await response.json()

  if (!response.ok) {
    throw new Error(room.error ?? `Sharing failed (${response.status})`)
  }

  if (
    typeof room.room !== 'string' ||
    typeof room.edit !== 'string' ||
    typeof room.view !== 'string'
  ) {
    throw new Error('The sharing service returned invalid links')
  }

  const url = new URL(location.href)

  url.search = ''
  url.searchParams.set('room', room.room)
  url.searchParams.set('token', room.edit)
  const edit = url.href

  url.searchParams.set('token', room.view)

  return { edit, view: url.href }
}

export async function insertImage(controller: BoardController, file: Blob) {
  return controller.insertImage(file)
}
