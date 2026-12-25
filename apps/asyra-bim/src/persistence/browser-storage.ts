import type { SharedPublication } from '@asyra/factory'

const store = 'documents'

export class StaleDocumentError extends Error {
  constructor() {
    super(
      'This document changed in another tab. Export your changes before reopening the saved model.'
    )
  }
}

interface JournalHead {
  generation: number
  length: number
}

// Positive keys are increments. Zero is their high-water mark. A checkpoint
// advances the generation at -1 even when the journal is already empty.
function readHead(docs: IDBObjectStore, id: string) {
  const generation = docs.get([id, -1])
  const length = docs.get([id, 0])

  return {
    last: length,

    value(): JournalHead {
      const head = {
        generation: generation.result ?? 0,
        length: length.result ?? 0
      }

      if (Object.values(head).some((n) => !Number.isSafeInteger(n) || n < 0)) {
        throw new Error('Invalid document journal head')
      }

      return head
    }
  }
}

export interface DocumentRecord {
  checkpoint: string | null
  tail: SharedPublication[]
}

export interface DocumentStorage {
  getItem(key: string): string | null | Promise<string | null>
  setItem(key: string, value: string): void | Promise<void>
  read?(key: string): Promise<DocumentRecord>
  append?(key: string, publication: SharedPublication): Promise<void>
}

// The string key is the checkpoint. Compound keys [slot, sequence] form
// its ordered tail. Read both or replace both in one IndexedDB transaction.
async function access<T>(
  mode: IDBTransactionMode,
  work: (docs: IDBObjectStore, abort: (reason: unknown) => void) => () => T
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('building-model.documents', 1)

    open.onupgradeneeded = () => open.result.createObjectStore(store)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })

  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode)

      let failure: unknown

      const abort = (reason: unknown) => {
        failure = reason
        tx.abort()
      }

      tx.onabort = () =>
        reject(failure ?? tx.error ?? new Error('Document storage aborted'))
      try {
        const result = work(tx.objectStore(store), abort)

        tx.oncomplete = () => {
          try {
            resolve(result())
          } catch (error) {
            reject(error)
          }
        }
      } catch (error) {
        abort(error)
      }
    })
  } finally {
    db.close()
  }
}

const tailKeys = (id: string) =>
  IDBKeyRange.bound([id, 1], [id, Number.MAX_SAFE_INTEGER])

export function browserDocumentStorage(slot?: string): DocumentStorage {
  const revisions = new Map<string, JournalHead>()

  // Read and compare inside the same readwrite transaction that mutates the
  // journal. Replacing a checkpoint resets its length but advances its revision.
  function write(id: string, change: string | SharedPublication) {
    return access('readwrite', (docs, abort) => {
      const request = readHead(docs, id)
      let next: JournalHead

      request.last.onsuccess = () => {
        try {
          const head = request.value()
          const expected = revisions.get(id)

          if (
            expected &&
            (expected.generation !== head.generation ||
              expected.length !== head.length)
          ) {
            throw new StaleDocumentError()
          }

          if (typeof change === 'string') {
            next = { generation: head.generation + 1, length: 0 }
            if (!Number.isSafeInteger(next.generation)) {
              throw new Error('Document generation exhausted')
            }

            docs.put(change, id)
            docs.delete(tailKeys(id))
            docs.delete([id, 0])
            docs.put(next.generation, [id, -1])
          } else {
            if (!expected) {
              throw new Error('Read or save a checkpoint before appending')
            }

            next = { generation: head.generation, length: head.length + 1 }
            if (!Number.isSafeInteger(next.length)) {
              throw new Error('Document journal exhausted')
            }

            docs.add(change, [id, next.length])
            docs.put(next.length, [id, 0])
          }
        } catch (error) {
          abort(error)
        }
      }

      return () => {
        revisions.set(id, next)
      }
    })
  }

  return {
    getItem: (key) =>
      access('readonly', (docs) => {
        const id = slot ?? key
        const value = docs.get(id)
        const head = readHead(docs, id)

        return () => {
          revisions.set(id, head.value())

          return value.result ?? null
        }
      }),

    read: (key) =>
      access('readonly', (docs) => {
        const id = slot ?? key
        const checkpoint = docs.get(id)
        const head = readHead(docs, id)
        const records = docs.getAll(tailKeys(id))

        return () => {
          const tail = records.result
          const current = head.value()

          // Only append writes a positive key. In the same transaction it
          // advances the high-water mark, so losing even the last row is detectable.
          if (
            tail.length !== current.length ||
            ((current.generation || current.length) &&
              checkpoint.result == null)
          ) {
            throw new Error('Incomplete document journal')
          }

          revisions.set(id, current)

          return { checkpoint: checkpoint.result ?? null, tail }
        }
      }),

    setItem: (key, value) => write(slot ?? key, value),

    append: (key, publication) => write(slot ?? key, publication)
  }
}
