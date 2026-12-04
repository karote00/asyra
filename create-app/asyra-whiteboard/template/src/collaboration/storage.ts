import type { SharedPublication } from '@asyra/core/contracts'
import type { Bootstrap, RoomEvent } from './protocol'

export function openRoomStorage(identity: string) {
  return new Promise<RoomStorage>((resolve, reject) => {
    const request = indexedDB.open(`whiteboard-room:${identity}`, 1)

    request.onupgradeneeded = () => {
      request.result.createObjectStore('bootstrap')
      request.result.createObjectStore('events', { keyPath: 'sequence' })
      request.result
        .createObjectStore('outbox', { keyPath: 'order', autoIncrement: true })
        .createIndex('identity', 'publication.publicationId', { unique: true })
    }

    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result

      const write = (store: string, apply: (value: IDBObjectStore) => void) =>
        new Promise<void>((ok, fail) => {
          const tx = db.transaction(store, 'readwrite')

          apply(tx.objectStore(store))
          tx.oncomplete = () => ok()
          tx.onerror = () => fail(tx.error)
          tx.onabort = () => fail(tx.error ?? new Error('Room storage aborted'))
        })

      resolve({
        pending: () =>
          new Promise((ok, fail) => {
            const tx = db.transaction('outbox', 'readonly')
            const read = tx.objectStore('outbox').getAll()

            tx.oncomplete = () => ok(read.result)
            tx.onerror = () => fail(tx.error)
          }),

        async read() {
          return new Promise((ok, fail) => {
            const tx = db.transaction(
              ['bootstrap', 'events', 'outbox'],
              'readonly'
            )
            const boot = tx.objectStore('bootstrap').get('document'),
              events = tx.objectStore('events').getAll(),
              pending = tx.objectStore('outbox').getAll()

            tx.oncomplete = () =>
              ok({
                bootstrap: boot.result
                  ? { ...boot.result, events: events.result }
                  : null,
                pending: pending.result
              })
            tx.onerror = () => fail(tx.error)
          })
        },

        async bootstrap(value) {
          await write('bootstrap', (store) =>
            store.put({ ...value, events: [] }, 'document')
          )
          for (const event of value.events) {
            await write('events', (store) => store.put(event))
          }
        },

        event: (event) => write('events', (store) => store.put(event)),

        append: (publication) =>
          write('outbox', (store) => {
            const lookup = store
              .index('identity')
              .getKey(publication.publicationId)

            lookup.onsuccess = () => {
              if (lookup.result === undefined) {
                store.add({ publication })
              }
            }
          }),

        acknowledge: (id) =>
          write('outbox', (store) => {
            const lookup = store.index('identity').getKey(id)

            lookup.onsuccess = () => {
              if (lookup.result !== undefined) {
                store.delete(lookup.result)
              }
            }
          }),

        close: () => db.close()
      })
    }
  })
}

export interface PendingPublication {
  order: number
  publication: SharedPublication
}
export interface RoomStorage {
  pending(): Promise<PendingPublication[]>
  read(): Promise<{
    bootstrap: Bootstrap | null
    pending: PendingPublication[]
  }>
  bootstrap(value: Bootstrap): Promise<void>
  event(value: RoomEvent): Promise<void>
  append(value: SharedPublication): Promise<void>
  acknowledge(id: string): Promise<void>
  close(): void
}
