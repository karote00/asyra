import {
  createCollaboration,
  type Provider,
  type ProviderStatus,
  type ProviderAwarenessMessage,
  type ProviderAwarenessDisconnect,
  type ProviderFailure
} from '@asyra/collaboration'
import type { SharedPublication } from '@asyra/core/contracts'
import type { createSession } from '../init/session'
import type { PortableAsset } from '../assets/store'
import { observableValue } from '../projections/value'
import { documentPublication } from '../persistence/publication'
import {
  roomRequest,
  type RoomAddress,
  type RoomEvent,
  type Presence
} from './protocol'
import type { RoomStorage } from './storage'

export function publicationAssets(publication: SharedPublication): string[] {
  const ids = new Set<string>()

  for (const slice of publication.slices) {
    for (const batch of slice.batches) {
      for (const delivery of batch.deliveries) {
        const payload = delivery.payload as {
          key?: string
          after?: unknown
          data?: { assetId?: unknown }[]
        }

        if (
          payload.key === 'assetId' &&
          typeof payload.after === 'string' &&
          payload.after
        ) {
          ids.add(payload.after)
        }

        if (Array.isArray(payload.data)) {
          for (const value of payload.data) {
            if (typeof value.assetId === 'string' && value.assetId) {
              ids.add(value.assetId)
            }
          }
        }
      }
    }
  }

  return [...ids]
}

export function startRoom(
  session: ReturnType<typeof createSession>,
  address: RoomAddress,
  storage: RoomStorage,
  initialSequence: number,
  initialOwnIds: readonly string[] = []
) {
  const requests = new AbortController()

  const request = <T>(route: string, body?: unknown) =>
    roomRequest<T>(address, route, body, requests.signal)

  const status = observableValue('Connecting…'),
    peers = observableValue<readonly Presence[]>([])
  let sequence = initialSequence,
    closed = false,
    connected = false,
    timer: ReturnType<typeof setTimeout> | undefined
  let cursor = { x: 0, y: 0 },
    cycle: Promise<void> | undefined
  const writes: SharedPublication[] = []
  let writing: Promise<void> | undefined

  function flushWrites(): Promise<void> {
    if (writing) {
      return writing
    }

    writing = (async () => {
      while (writes.length) {
        const publication = writes[0]

        if (!publication) {
          break
        }

        await storage.append(publication)
        writes.shift()
      }
    })().finally(() => {
      writing = undefined
    })

    return writing
  }

  const own = new Set<string>(initialOwnIds)
  const statusListeners = new Set<(status: ProviderStatus) => void>()
  const consumers = new Set<(publication: SharedPublication) => Promise<void>>()
  const awareness = new Set<(message: ProviderAwarenessMessage) => void>()
  const disconnects = new Set<(event: ProviderAwarenessDisconnect) => void>()
  const failures = new Set<(failure: ProviderFailure) => void>()
  const provider: Provider = {
    identity: {
      documentId: address.room,
      roomId: address.room,
      actorId: address.actor
    },

    async connect() {
      connected = true
      statusListeners.forEach((fn) => fn('connected'))
    },

    async disconnect() {
      connected = false
      statusListeners.forEach((fn) => fn('disconnected'))
    },

    async reconnect() {
      await this.connect()
    },

    async destroy() {
      connected = false
      statusListeners.clear()
      consumers.clear()
      awareness.clear()
      disconnects.clear()
      failures.clear()
    },

    getStatus: () => (connected ? 'connected' : 'disconnected'),

    onStatusChange: (fn) => {
      statusListeners.add(fn)

      return () => {
        statusListeners.delete(fn)
      }
    },

    onPublication: (fn) => {
      consumers.add(fn)

      return () => {
        consumers.delete(fn)
      }
    },

    async sendPublication(publication) {
      await request('publish', publication)
    },

    async sendAwareness(message) {
      const point = message.state as { x?: number; y?: number }

      if (typeof point.x === 'number' && typeof point.y === 'number') {
        cursor = { x: point.x, y: point.y }
      }
    },

    onAwareness: (fn) => {
      awareness.add(fn)

      return () => {
        awareness.delete(fn)
      }
    },

    onAwarenessDisconnect: (fn) => {
      disconnects.add(fn)

      return () => {
        disconnects.delete(fn)
      }
    },

    onFailure: (fn) => {
      failures.add(fn)

      return () => {
        failures.delete(fn)
      }
    }
  }
  const collaboration = createCollaboration({
    documentId: address.room,
    roomId: address.room,
    actorId: address.actor,
    provider,
    resourceOwnership: { provider: 'owned' },

    processRemotePublication: async (publication) => {
      const ids = publicationAssets(publication)

      if (ids.some((id) => !session.assets?.has(id))) {
        const assets = await request<PortableAsset[]>('assets')

        await session.assets?.import(assets)
        await session.assets?.prepare(ids)
      }

      if (closed) {
        return
      }

      await session.applyPublication(
        publication,
        own.has(publication.publicationId)
      )
    }
  })
  const release = session.core.subscribeToSharedPublication((value) => {
    const publication = documentPublication(value)

    if (!publication) {
      return
    }

    own.add(publication.publicationId)
    status.set('Saving shared edit…')
    writes.push(publication)
    void flushWrites().catch((error) =>
      status.set(`Not saved: ${String(error)}`)
    )
  })

  async function tick() {
    if (closed) {
      return
    }

    try {
      await flushWrites()
      const pending = await storage.pending()

      for (const entry of pending) {
        const ids = publicationAssets(entry.publication)

        if (ids.length) {
          const assets = await session.assets?.export(ids)

          if (!assets) {
            throw new Error('Missing asset provider')
          }

          await request('assets', assets)
        }

        await provider.sendPublication(entry.publication)
      }

      const response = await request<{
        events: RoomEvent[]
        presence: Presence[]
      }>('poll', { after: sequence, cursor })

      if (closed) {
        return
      }

      for (const event of response.events) {
        if (closed) {
          return
        }

        if (event.sequence !== sequence + 1) {
          throw new Error('Room sequence gap')
        }

        for (const consume of consumers) {
          await consume(event.publication)
        }

        await storage.event(event)
        await storage.acknowledge(event.publication.publicationId)
        own.delete(event.publication.publicationId)
        sequence = event.sequence
      }

      peers.set(response.presence)
      status.set(
        (await storage.pending()).length
          ? 'Sending shared edits…'
          : 'Shared - connected'
      )
    } catch (error) {
      if (!closed) {
        status.set(
          `Offline or rejected - retrying: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    } finally {
      if (!closed) {
        timer = setTimeout(() => {
          cycle = tick()
        }, 600)
      }
    }
  }

  const ready = collaboration.start().then(() => {
    cycle = tick()
  })

  return {
    status,
    peers,

    cursor(point: { x: number; y: number }) {
      cursor = point
    },

    async dispose() {
      closed = true
      requests.abort()
      clearTimeout(timer)
      release()
      await ready
      await cycle
      try {
        await flushWrites()
      } finally {
        await collaboration.dispose()
        storage.close()
        status.dispose()
        peers.dispose()
      }
    }
  }
}

export type RoomSession = ReturnType<typeof startRoom>
