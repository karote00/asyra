import { openAssets } from '../assets/store'
import { openJournal } from '../persistence/journal'
import { openRoomStorage } from '../collaboration/storage'
import {
  roomRequest,
  type Bootstrap,
  type RoomAddress
} from '../collaboration/protocol'
import { startRoom } from '../collaboration/provider'
import type { createSession } from './session'

export async function openDocument(url: URL) {
  const assets = await openAssets()
  const room = url.searchParams.get('room'),
    token = url.searchParams.get('token')
  const actor = crypto.randomUUID()

  if (room && token) {
    const address: RoomAddress = { room, token, actor }
    const storage = await openRoomStorage(`${room}:${token}`)
    const cached = await storage.read()
    let bootstrap: Bootstrap

    try {
      bootstrap = await roomRequest<Bootstrap>(address, 'bootstrap')
      await storage.bootstrap(bootstrap)
    } catch (error) {
      if (!cached.bootstrap) {
        storage.close()
        await assets.dispose()
        throw error
      }

      bootstrap = cached.bootstrap
    }

    await assets.import(bootstrap.document.assets ?? [])
    const accepted = new Set(
      bootstrap.events.map((event) => event.publication.publicationId)
    )
    const pending = cached.pending.filter(
      (entry) => !accepted.has(entry.publication.publicationId)
    )

    for (const id of accepted) {
      await storage.acknowledge(id)
    }

    return {
      options: {
        assets,
        actorId: actor,
        readOnly:
          !bootstrap.writable || url.searchParams.get('readonly') === '1',
        document: bootstrap.document.core,
        records: [
          ...bootstrap.events.map((event) => event.publication),
          ...pending.map((entry) => entry.publication)
        ]
      },

      activate: (session: ReturnType<typeof createSession>) =>
        startRoom(
          session,
          address,
          storage,
          bootstrap.events.length,
          pending.map((entry) => entry.publication.publicationId)
        ),

      async cancel() {
        storage.close()
        await assets.dispose()
      }
    }
  }

  const fileId = url.searchParams.get('fileId')?.trim()
  const endpoint = import.meta.env.VITE_COLLABORATION_WS_URL?.trim()

  if (fileId && endpoint) {
    return {
      options: {
        actorId: actor,
        assets,
        storageLocation: 'host' as const,
        readOnly: url.searchParams.get('readonly') === '1',
        socket: { fileId: 'whiteboard-' + fileId, actorId: actor, endpoint }
      },

      activate: () => undefined,

      cancel: async () => {
        await assets.dispose()
      }
    }
  }

  let id = url.searchParams.get('board')

  if (!id) {
    id = crypto.randomUUID()
    url.searchParams.set('board', id)
    history.replaceState(null, '', url)
  }

  const journal = await openJournal(id)
  const saved = await journal.read()

  return {
    options: {
      assets,
      actorId: actor,
      readOnly: url.searchParams.get('readonly') === '1',
      journal,
      document: saved.checkpoint ?? undefined,
      records: saved.records.map((record) => record.publication)
    },

    activate: () => undefined,

    async cancel() {
      journal.close()
      await assets.dispose()
    }
  }
}
