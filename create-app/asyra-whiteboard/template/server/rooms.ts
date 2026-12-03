import { randomUUID, randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, open } from 'node:fs/promises'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { PortableDocument } from '../src/persistence/document'
import {
  admitDocument,
  admitPublication,
  type RoomEvent,
  type Presence
} from '../src/collaboration/protocol'

interface Room {
  document: PortableDocument
  edit: string
  view: string
  events: RoomEvent[]
}

export function createRoomService(directory: string) {
  const rooms = new Map<string, Room>()
  const receipts = new Map<string, Map<string, number>>()
  const queues = new Map<string, Promise<unknown>>()
  const presence = new Map<string, Map<string, Presence>>()

  async function persist(id: string, room: Room) {
    await mkdir(directory, { recursive: true })
    const file = join(directory, `${id}.json`),
      temporary = join(directory, `${id}.pending`)
    const handle = await open(temporary, 'w', 0o600)

    try {
      await handle.writeFile(JSON.stringify({ ...room, events: [] }))
      await handle.sync()
    } finally {
      await handle.close()
    }

    await rename(temporary, file)
    const parent = await open(directory, 'r')

    try {
      await parent.sync()
    } finally {
      await parent.close()
    }
  }

  async function get(id: string) {
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      throw new Error('Unknown room')
    }

    let room = rooms.get(id)

    if (!room) {
      room = JSON.parse(
        await readFile(join(directory, `${id}.json`), 'utf8')
      ) as Room
      try {
        room.events = (await readFile(join(directory, `${id}.events`), 'utf8'))
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw error
        }
      }

      rooms.set(id, room)
    }

    if (!receipts.has(id)) {
      receipts.set(
        id,
        new Map(
          room.events.map((event) => [
            event.publication.publicationId,
            event.sequence
          ])
        )
      )
    }

    return room
  }

  function serial<T>(id: string, run: () => Promise<T>): Promise<T> {
    const next = (queues.get(id) ?? Promise.resolve()).then(run)

    queues.set(
      id,
      next.catch(() => undefined)
    )

    return next
  }

  async function body(request: IncomingMessage) {
    const chunks: Buffer[] = []
    let size = 0

    for await (const chunk of request) {
      size += chunk.length
      if (size > 64 * 1024 * 1024) {
        throw new Error('Request exceeds 64 MiB')
      }

      chunks.push(Buffer.from(chunk))
    }

    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  }

  const service = {
    async create(document: unknown) {
      const id = randomUUID(),
        room: Room = {
          document: admitDocument(document),
          edit: randomBytes(24).toString('hex'),
          view: randomBytes(24).toString('hex'),
          events: []
        }

      await persist(id, room)
      rooms.set(id, room)

      return { room: id, edit: room.edit, view: room.view }
    },

    async access(id: string, token: string) {
      const room = await get(id)

      if (token !== room.edit && token !== room.view) {
        throw new Error('Room access denied')
      }

      return { room, writable: token === room.edit }
    },

    async publish(id: string, token: string, actor: string, value: unknown) {
      return serial(id, async () => {
        const { room, writable } = await service.access(id, token)

        if (!writable) {
          throw new Error('Room is read-only')
        }

        const publication = admitPublication(value)
        const previous = receipts.get(id)?.get(publication.publicationId)

        if (previous) {
          return { sequence: previous }
        }

        const event: RoomEvent = {
          sequence: room.events.length + 1,
          actor,
          publication
        }
        const file = await open(join(directory, `${id}.events`), 'a', 0o600)

        try {
          await file.writeFile(JSON.stringify(event) + '\n')
          await file.sync()
        } finally {
          await file.close()
        }

        room.events.push(event)
        receipts.get(id)?.set(publication.publicationId, event.sequence)

        return { sequence: event.sequence }
      })
    },

    async middleware(
      request: IncomingMessage,
      response: ServerResponse,
      next: () => void
    ) {
      const url = new URL(request.url ?? '/', 'http://localhost')

      if (!url.pathname.startsWith('/api/rooms')) {
        next()

        return
      }

      response.setHeader('Content-Type', 'application/json')
      response.setHeader('Cache-Control', 'no-store')
      try {
        if (
          request.headers.origin &&
          new URL(String(request.headers.origin)).host !== request.headers.host
        ) {
          throw new Error('Cross-origin room request rejected')
        }

        if (url.pathname === '/api/rooms' && request.method === 'POST') {
          response.end(
            JSON.stringify(await service.create(await body(request)))
          )

          return
        }

        const [, , , id, route] = url.pathname.split('/')
        const token = String(request.headers.authorization ?? '').replace(
          /^Bearer /,
          ''
        )
        const actor = String(request.headers['x-board-actor'] ?? '')

        if (!actor || actor.length > 100) {
          throw new Error('Invalid actor identity')
        }

        const { room, writable } = await service.access(id ?? '', token)
        let result: unknown

        if (route === 'bootstrap' && request.method === 'GET') {
          result = { document: room.document, events: room.events, writable }
        } else if (route === 'publish' && request.method === 'POST') {
          result = await service.publish(id, token, actor, await body(request))
        } else if (route === 'poll' && request.method === 'POST') {
          const input = (await body(request)) as {
            after: number
            cursor?: { x: number; y: number }
          }

          if (
            !Number.isSafeInteger(input.after) ||
            input.after < 0 ||
            input.after > room.events.length
          ) {
            throw new Error('Invalid room sequence')
          }

          const peers = presence.get(id) ?? new Map<string, Presence>()

          presence.set(id, peers)
          const now = Date.now()

          if (
            input.cursor &&
            Number.isFinite(input.cursor.x) &&
            Number.isFinite(input.cursor.y)
          ) {
            peers.set(actor, { actor, ...input.cursor, updated: now })
          }

          for (const [key, value] of peers) {
            if (now - value.updated > 5000) {
              peers.delete(key)
            }
          }

          result = {
            events: room.events.slice(input.after, input.after + 256),
            presence: [...peers.values()].filter((peer) => peer.actor !== actor)
          }
        } else if (route === 'assets' && request.method === 'POST') {
          if (!writable) {
            throw new Error('Room is read-only')
          }

          const assets = (await body(request)) as PortableDocument['assets']

          if (!Array.isArray(assets)) {
            throw new Error('Invalid image transfer')
          }

          result = await serial(id, async () => {
            const current = await get(id)
            const merged = new Map(
              (current.document.assets ?? []).map((asset) => [asset.id, asset])
            )

            for (const asset of assets) {
              if (
                typeof asset.id !== 'string' ||
                typeof asset.data !== 'string' ||
                asset.data.length > 12 * 1024 * 1024
              ) {
                throw new Error('Invalid image')
              }

              merged.set(asset.id, asset)
            }

            const updated = {
              ...current,
              document: { ...current.document, assets: [...merged.values()] }
            }

            await persist(id, updated)
            rooms.set(id, updated)

            return { stored: true }
          })
        } else if (route === 'assets' && request.method === 'GET') {
          result = room.document.assets ?? []
        } else {
          throw new Error('Unsupported room request')
        }

        response.end(JSON.stringify(result))
      } catch (error) {
        response.statusCode = 400
        response.end(
          JSON.stringify({
            error: error instanceof Error ? error.message : String(error)
          })
        )
      }
    }
  }

  return service
}
