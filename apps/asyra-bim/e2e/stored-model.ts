import type { Page } from '@playwright/test'
import {
  admitDocument,
  serializeDocument
} from '../src/persistence/document.js'
import type { MemberGeometry } from '../src/render-layers/member-geometry.js'
import { GeometryPreparation } from '../src/geometry/prepare.js'

// Read the committed browser record independently of the App's in-memory
// document. This also runs against the production build without the dev API.
export function modelReader(page: Page) {
  return page.evaluateHandle(() => async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('building-model.documents', 1)

      request.onupgradeneeded = () => request.transaction?.abort()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })

    try {
      return await new Promise<string | null>((resolve, reject) => {
        const tx = db.transaction('documents', 'readonly')
        const read = tx
          .objectStore('documents')
          .get('building-model.document.v1')

        tx.oncomplete = () => resolve(read.result ?? null)
        tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  })
}

export async function readStoredModel(page: Page) {
  const { checkpoint, tail } = await page.evaluate(async () => {
    const open = indexedDB.open('building-model.documents', 1)
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })

    try {
      const slot = 'building-model.document.v1'
      const tx = db.transaction('documents', 'readonly')
      const store = tx.objectStore('documents')
      const value = store.get(slot)
      const increments = store.getAll(
        IDBKeyRange.bound([slot, 1], [slot, Number.MAX_SAFE_INTEGER])
      )

      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })

      return { checkpoint: value.result ?? null, tail: increments.result }
    } finally {
      db.close()
    }
  })

  if (!tail.length) {
    return checkpoint as string | null
  }

  const model = { preparation: new GeometryPreparation() } as MemberGeometry

  return serializeDocument(admitDocument(checkpoint, model, tail).core)
}
