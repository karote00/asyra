import type { CoreRawData } from '@asyra/utils'
import type { SharedPublication } from '@asyra/core'

export interface JournalRecord {
  sequence: number
  publication: SharedPublication
}
export interface BoardJournal {
  read(): Promise<{ checkpoint: CoreRawData | null; records: JournalRecord[] }>
  initialize(document: CoreRawData): Promise<void>
  append(publication: SharedPublication): Promise<void>
  close(): void | Promise<void>
}

export function openJournal(boardId: string): Promise<BoardJournal> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`whiteboard-document:${boardId}`, 1)

    request.onupgradeneeded = () => {
      const db = request.result

      db.createObjectStore('checkpoint')
      db.createObjectStore('publications', {
        keyPath: 'sequence',
        autoIncrement: true
      }).createIndex('identity', 'publication.publicationId', { unique: true })
    }

    request.onerror = () => reject(request.error)
    request.onblocked = () =>
      reject(new Error('Board storage is blocked by another open version'))
    request.onsuccess = () => {
      const db = request.result

      db.onversionchange = () => db.close()
      resolve({
        read: () =>
          new Promise((ok, fail) => {
            const tx = db.transaction(
              ['checkpoint', 'publications'],
              'readonly'
            )
            const checkpoint = tx.objectStore('checkpoint').get('document')
            const records = tx.objectStore('publications').getAll()

            tx.oncomplete = () =>
              ok({
                checkpoint: checkpoint.result ?? null,
                records: records.result
              })
            tx.onerror = () => fail(tx.error)
            tx.onabort = () =>
              fail(tx.error ?? new Error('Storage read aborted'))
          }),

        initialize: (document) =>
          new Promise((ok, fail) => {
            const tx = db.transaction('checkpoint', 'readwrite')

            tx.objectStore('checkpoint').add(document, 'document')
            tx.oncomplete = () => ok()
            tx.onerror = () => fail(tx.error)
            tx.onabort = () =>
              fail(tx.error ?? new Error('Storage initialization aborted'))
          }),

        append: (publication) =>
          new Promise((ok, fail) => {
            const tx = db.transaction('publications', 'readwrite')
            const store = tx.objectStore('publications')
            const existing = store
              .index('identity')
              .getKey(publication.publicationId)

            existing.onsuccess = () => {
              if (existing.result === undefined) {
                store.add({ publication })
              }
            }

            tx.oncomplete = () => ok()
            tx.onerror = () => fail(tx.error)
            tx.onabort = () =>
              fail(tx.error ?? new Error('Storage write aborted'))
          }),

        close: () => db.close()
      })
    }
  })
}

export function createSaveQueue(
  journal: Pick<BoardJournal, 'append'>,
  status: (message: string) => void,
  savedStatus = 'Saved locally'
) {
  const pending: SharedPublication[] = []
  let draining: Promise<void> | undefined
  let stopped = false

  function drain(): Promise<void> {
    if (draining) {
      return draining
    }

    draining = (async () => {
      try {
        while (pending.length) {
          const publication = pending[0]

          if (!publication) {
            break
          }

          status('Saving…')
          await journal.append(publication)
          pending.shift()
        }

        status(savedStatus)
      } catch (error) {
        status(
          `Not saved: ${error instanceof Error ? error.message : String(error)}`
        )
        throw error
      } finally {
        draining = undefined
      }
    })()

    return draining
  }

  return {
    append(publication: SharedPublication) {
      if (stopped) {
        throw new Error('Document session is closed')
      }

      pending.push(publication)
      void drain().catch(() => undefined)
    },

    retry: drain,

    get pendingCount() {
      return pending.length
    },

    async close() {
      stopped = true
      await drain()
    }
  }
}
