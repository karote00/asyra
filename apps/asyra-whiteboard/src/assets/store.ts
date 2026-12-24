import { createRenderImageFillStyle } from '@asyra/render'
import type { CoreRawData } from '@asyra/utils'
import { BOARD_PROPERTY } from '../domain/model'

export interface AssetRecord {
  id: string
  blob: Blob
}
export interface PortableAsset {
  id: string
  type: string
  data: string
}
export interface AssetRepository {
  get(id: string): Promise<AssetRecord | undefined>
  put(record: AssetRecord): Promise<void>
  close(): void | Promise<void>
}

export function referencedAssets(document: CoreRawData): string[] {
  return [
    ...new Set(
      Object.values(document.props).flatMap((property) => {
        const value = property as unknown as Record<string, unknown>

        return value.type === BOARD_PROPERTY &&
          value.kind === 'image' &&
          typeof value.assetId === 'string'
          ? [value.assetId]
          : []
      })
    )
  ]
}

export async function assetIdentity(blob: Blob): Promise<string> {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(blob.type) ||
    blob.size === 0 ||
    blob.size > 8 * 1024 * 1024
  ) {
    throw new Error('Choose a PNG, JPEG or WebP image no larger than 8 MiB')
  }

  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())

  return `image-${Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function createAssets(repository: AssetRepository) {
  const loaded = new Map<
    string,
    {
      width: number
      height: number
      canvas: HTMLCanvasElement
      fill: ReturnType<typeof createRenderImageFillStyle>
    }
  >()
  const pending = new Map<string, Promise<void>>()
  let disposed = false
  let decodes = 0
  const operations = new Set<Promise<unknown>>()
  let disposal: Promise<void> | undefined

  function own<T>(operation: () => Promise<T>): Promise<T> {
    if (disposed) {
      return Promise.reject(new Error('Image provider is closed'))
    }

    const pendingOperation = Promise.resolve().then(operation)

    operations.add(pendingOperation)
    void pendingOperation
      .finally(() => operations.delete(pendingOperation))
      .catch(() => undefined)

    return pendingOperation
  }

  async function load(id: string, blob: Blob, persist: boolean) {
    if (disposed) {
      throw new Error('Asset session is closed')
    }

    if (loaded.has(id)) {
      return
    }

    const current = pending.get(id)

    if (current) {
      return current
    }

    const operation = (async () => {
      const bitmap = await createImageBitmap(blob)

      decodes++
      let canvas: HTMLCanvasElement | undefined

      try {
        if (
          bitmap.width < 1 ||
          bitmap.height < 1 ||
          bitmap.width > 4096 ||
          bitmap.height > 4096 ||
          bitmap.width * bitmap.height > 16 * 1024 * 1024
        ) {
          throw new Error('Image dimensions exceed 4096 px or 16 megapixels')
        }

        canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const context = canvas.getContext('2d')

        if (!context) {
          throw new Error('Image decoding canvas is unavailable')
        }

        context.drawImage(bitmap, 0, 0)
        if (persist) {
          await repository.put({ id, blob })
        }

        if (disposed) {
          throw new Error('Asset session is closed')
        }

        loaded.set(id, {
          width: bitmap.width,
          height: bitmap.height,
          canvas,
          fill: createRenderImageFillStyle(canvas, bitmap.width, bitmap.height)
        })
      } catch (error) {
        if (canvas) {
          canvas.width = 1
          canvas.height = 1
        }

        throw error
      } finally {
        bitmap.close()
      }
    })()

    pending.set(id, operation)
    try {
      await operation
    } finally {
      pending.delete(id)
    }
  }

  const api = {
    get decodeCount() {
      return decodes
    },

    has: (id: string) => loaded.has(id),

    get(id: string) {
      const value = loaded.get(id)

      if (!value) {
        throw new Error(`Missing decoded image: ${id}`)
      }

      return value
    },

    async add(blob: Blob) {
      const id = await assetIdentity(blob)

      await load(id, blob, true)

      return { id, ...this.get(id) }
    },

    async prepare(ids: readonly string[]) {
      for (const id of new Set(ids)) {
        if (loaded.has(id)) {
          continue
        }

        const record = await repository.get(id)

        if (!record || (await assetIdentity(record.blob)) !== id) {
          throw new Error(`Missing or damaged image: ${id}`)
        }

        await load(id, record.blob, false)
      }
    },

    async export(ids: readonly string[]): Promise<PortableAsset[]> {
      const records: PortableAsset[] = []

      for (const id of new Set(ids)) {
        const record = await repository.get(id)

        if (!record) {
          throw new Error(`Missing image: ${id}`)
        }

        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()

          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(record.blob)
        })

        records.push({ id, type: record.blob.type, data })
      }

      return records
    },

    async import(records: readonly PortableAsset[]) {
      for (const record of records) {
        if (
          !record ||
          typeof record.data !== 'string' ||
          !record.data.startsWith(`data:${record.type};base64,`)
        ) {
          throw new Error('Invalid portable image')
        }

        const bytes = Uint8Array.from(
          atob(record.data.split(',')[1] ?? ''),
          (c) => c.charCodeAt(0)
        )
        const blob = new Blob([bytes], { type: record.type })

        if ((await assetIdentity(blob)) !== record.id) {
          throw new Error('Portable image checksum mismatch')
        }

        await load(record.id, blob, true)
      }
    },

    dispose() {
      if (disposal) {
        return disposal
      }

      disposed = true
      disposal = (async () => {
        await Promise.allSettled(operations)
        await Promise.allSettled(pending.values())
        for (const value of loaded.values()) {
          value.fill.dispose()
          value.canvas.width = 1
          value.canvas.height = 1
        }

        loaded.clear()
        await repository.close()
      })()

      return disposal
    }
  }

  return {
    get decodeCount() {
      return api.decodeCount
    },

    has: api.has,
    get: api.get,

    read: (id: string) => own(async () => (await repository.get(id))?.blob),

    add: (blob: Blob) => own(() => api.add(blob)),

    prepare: (ids: readonly string[]) => own(() => api.prepare(ids)),

    export: (ids: readonly string[]) => own(() => api.export(ids)),

    import: (records: readonly PortableAsset[]) =>
      own(() => api.import(records)),

    dispose: api.dispose
  }
}

export type Assets = ReturnType<typeof createAssets>

export function openAssets(): Promise<Assets> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('whiteboard-assets', 1)

    request.onupgradeneeded = () =>
      request.result.createObjectStore('assets', { keyPath: 'id' })
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Image storage is blocked'))
    request.onsuccess = () => {
      const db = request.result

      db.onversionchange = () => db.close()
      resolve(
        createAssets({
          get: (id) =>
            new Promise((ok, fail) => {
              const tx = db.transaction('assets', 'readonly')
              const read = tx.objectStore('assets').get(id)

              tx.oncomplete = () => ok(read.result)
              tx.onabort = () => fail(tx.error)
              tx.onerror = () => fail(tx.error)
            }),

          put: (record) =>
            new Promise((ok, fail) => {
              const tx = db.transaction('assets', 'readwrite')

              tx.objectStore('assets').put(record)
              tx.oncomplete = () => ok()
              tx.onabort = () => fail(tx.error)
              tx.onerror = () => fail(tx.error)
            }),

          close: () => db.close()
        })
      )
    }
  })
}
