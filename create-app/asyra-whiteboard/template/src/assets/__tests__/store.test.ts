import { describe, it, expect, vi, afterEach } from 'vitest'
import { Blob as NodeBlob } from 'node:buffer'
import { webcrypto } from 'node:crypto'
import { createAssets, type AssetRecord } from '../store'

afterEach(() => vi.unstubAllGlobals())

function setup(fail = false) {
  vi.stubGlobal('crypto', webcrypto)
  const bitmap = { width: 20, height: 10, close: vi.fn() }
  const decode = vi.fn(async () => bitmap)

  vi.stubGlobal('createImageBitmap', decode)
  const records = new Map<string, AssetRecord>()
  const put = vi.fn(async (record: AssetRecord) => {
    if (fail) {
      throw new Error('Disk full')
    }

    records.set(record.id, record)
  })
  const assets = createAssets({
    get: async (id) => records.get(id),

    put,
    close: vi.fn()
  })
  const blob = new NodeBlob(['image fixture'], {
    type: 'image/png'
  }) as unknown as Blob

  return { assets, blob, put, decode, bitmap }
}

describe('durable image ownership', () => {
  it('persists once, shares one decode, retains for Undo, and closes resources', async () => {
    const { assets, blob, put, decode, bitmap } = setup()
    const first = await assets.add(blob)
    const second = await assets.add(blob)

    expect(first.id).toBe(second.id)
    expect(first.fill).toBe(second.fill)
    await assets.prepare([first.id, first.id])
    expect(put).toHaveBeenCalledTimes(1)
    expect(decode).toHaveBeenCalledTimes(1)
    expect(bitmap.close).toHaveBeenCalledTimes(1)
    await assets.dispose()
    expect(assets.has(first.id)).toBe(false)
    await expect(assets.add(blob)).rejects.toThrow('closed')
  })
  it('does not acknowledge an image whose durable write failed', async () => {
    const { assets, blob, put, bitmap } = setup(true)

    await expect(assets.add(blob)).rejects.toThrow('Disk full')
    const id = put.mock.calls[0]?.[0].id ?? ''

    expect(assets.has(id)).toBe(false)
    expect(bitmap.close).toHaveBeenCalledTimes(1)
    await assets.dispose()
  })
  it('rejects unsupported bytes and oversized decoded images before storage', async () => {
    const { assets, decode, put } = setup()

    await expect(
      assets.add(
        new NodeBlob(['x'], { type: 'image/svg+xml' }) as unknown as Blob
      )
    ).rejects.toThrow('PNG')
    expect(decode).not.toHaveBeenCalled()
    decode.mockResolvedValueOnce({ width: 5000, height: 5000, close: vi.fn() })
    await expect(
      assets.add(new NodeBlob(['x'], { type: 'image/png' }) as unknown as Blob)
    ).rejects.toThrow('dimensions')
    expect(put).not.toHaveBeenCalled()
    await assets.dispose()
  })
})

it('drains an admitted export before closing its provider and rejects later exports', async () => {
  let finish: (value: AssetRecord) => void = () => undefined

  const get = vi.fn(
    () =>
      new Promise<AssetRecord>((resolve) => {
        finish = resolve
      })
  )
  const close = vi.fn()
  const assets = createAssets({
    get,

    put: async () => undefined,

    close
  })
  const exporting = assets.export(['export-fixture'])

  await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1))
  const closing = assets.dispose()

  try {
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(close).not.toHaveBeenCalled()
  } finally {
    finish({
      id: 'export-fixture',
      blob: new Blob(['image'], { type: 'image/png' })
    })
    await exporting
    await closing
  }

  await expect(assets.export(['export-fixture'])).rejects.toThrow('closed')
  expect(close).toHaveBeenCalledTimes(1)
})
