import type { SharedPublication } from '@asyra/core/contracts'
import type { PortableDocument } from '../persistence/document'
import { readPortableDocument } from '../persistence/document'
import { publicationChanges } from '../persistence/publication'
export interface RoomEvent {
  sequence: number
  actor: string
  publication: SharedPublication
}
export interface Presence {
  actor: string
  x: number
  y: number
  updated: number
}
export interface Bootstrap {
  document: PortableDocument
  events: RoomEvent[]
  writable: boolean
}
export interface RoomAddress {
  room: string
  token: string
  actor: string
}

export function admitPublication(value: unknown): SharedPublication {
  const publication = value as SharedPublication

  if (
    !publication ||
    typeof publication.publicationId !== 'string' ||
    publication.publicationId.length > 256 ||
    !Array.isArray(publication.slices) ||
    publication.slices.length > 1000
  ) {
    throw new Error('Invalid publication envelope')
  }

  publicationChanges(publication)

  return publication
}

export function admitDocument(value: unknown): PortableDocument {
  return readPortableDocument(JSON.stringify(value))
}

export const roomUrl = (address: RoomAddress, route: string) =>
  `/api/rooms/${encodeURIComponent(address.room)}/${route}`

export async function roomRequest<T>(
  address: RoomAddress,
  route: string,
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(roomUrl(address, route), {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
      : AbortSignal.timeout(15000),
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${address.token}`,
      'X-Board-Actor': address.actor,
      'Content-Type': 'application/json'
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.error ?? `Room request failed (${response.status})`)
  }

  return result as T
}
