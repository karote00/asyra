import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountEmbedded } from '../embedded'
import type { BoardJournal } from '../../persistence/journal'
import type { AssetRepository } from '../../assets/store'

const assets = (): AssetRepository => ({
  get: async () => undefined,

  put: async () => undefined,

  close: vi.fn()
})

const containers: HTMLElement[] = []

const container = () => {
  const host = document.createElement('div')

  document.body.append(host)
  containers.push(host)

  return host
}

beforeEach(() =>
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()

      disconnect = vi.fn()
    }
  )
)
afterEach(() => {
  containers.splice(0).forEach((host) => host.remove())
  vi.unstubAllGlobals()
})

it('isolates host callbacks, persists document deltas, and drains asynchronous close', async () => {
  let acknowledge: () => void = () => undefined

  const journal: BoardJournal = {
    read: async () => ({ checkpoint: null, records: [] }),

    initialize: vi.fn(async () => undefined),
    append: vi.fn(async () => undefined),
    close: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          acknowledge = resolve
        })
    )
  }
  const onError = vi.fn()
  const editor = await mountEmbedded(container(), {
    storage: journal,
    assets: assets(),
    onError
  })
  const id = editor.create('note')
  const published = vi.fn()
  const release = editor.subscribeDocument(published)

  editor.observeNode(id, () => {
    throw new Error('Host widget failure')
  })
  const another = vi.fn()

  editor.observeNode(id, another)
  editor.update([id], { text: 'Committed' })
  await editor.flush()

  expect(editor.getNode(id)?.text).toBe('Committed')
  expect(journal.initialize).toHaveBeenCalledTimes(1)
  expect(journal.append).toHaveBeenCalledTimes(2)
  expect(published).toHaveBeenCalledTimes(1)
  expect(another).toHaveBeenCalledTimes(1)
  expect(onError).toHaveBeenCalledTimes(1)
  expect(editor.getSaveStatus()).toBe('Saved')
  release()
  let finished = false
  const closing = editor.destroy().then(() => {
    finished = true
  })

  await vi.waitFor(() => expect(journal.close).toHaveBeenCalledTimes(1))
  expect(finished).toBe(false)
  expect(() => editor.create('note')).toThrow('disposed')
  acknowledge()
  await closing
  expect(finished).toBe(true)
})

it('checkpoints an initial portable board once and changes read-only policy without replacement', async () => {
  const first = await mountEmbedded(container())

  first.create('note', { text: 'Initial' })
  const initial = await first.getDocument()

  await first.destroy()
  const journal: BoardJournal = {
    read: async () => ({ checkpoint: null, records: [] }),

    initialize: vi.fn(async () => undefined),
    append: vi.fn(async () => undefined),
    close: vi.fn()
  }
  const board = await mountEmbedded(container(), {
    document: initial,
    storage: journal,
    assets: assets(),
    readOnly: true
  })

  try {
    expect(journal.initialize).toHaveBeenCalledTimes(1)
    expect(board.getIds()).toHaveLength(1)
    expect(() => board.create('note')).toThrow('read-only')
    expect(() => board.setTool('missing' as never)).toThrow(
      'Unknown drawing tool'
    )
    board.setReadOnly(false)
    board.create('rectangle')
    expect(board.getIds()).toHaveLength(2)
    board.setReadOnly(true)
    await expect(board.undo()).rejects.toThrow('read-only')
  } finally {
    await board.destroy()
  }
})

it('rejects conflicting storage options before calling providers', async () => {
  const read = vi.fn()

  await expect(
    mountEmbedded(container(), {
      storageKey: 'board',
      storage: { read } as unknown as BoardJournal
    })
  ).rejects.toThrow('Choose storageKey')
  expect(read).not.toHaveBeenCalled()
})

it('rejects an invalid stored checkpoint without writing or losing the saved input', async () => {
  const source = await mountEmbedded(container())

  source.create('note')
  const document = await source.getDocument()

  await source.destroy()
  const checkpoint = structuredClone(document.core)

  checkpoint.props = {}
  const saved = structuredClone(checkpoint)
  const journal: BoardJournal = {
    read: async () => ({ checkpoint, records: [] }),

    initialize: vi.fn(async () => undefined),
    append: vi.fn(async () => undefined),
    close: vi.fn()
  }
  const repository = assets()

  await expect(
    mountEmbedded(container(), { storage: journal, assets: repository })
  ).rejects.toThrow('invalid detached property relation')
  expect(checkpoint).toEqual(saved)
  expect(journal.initialize).not.toHaveBeenCalled()
  expect(journal.append).not.toHaveBeenCalled()
  expect(journal.close).toHaveBeenCalledTimes(1)
  expect(repository.close).toHaveBeenCalledTimes(1)
  const recovered = await mountEmbedded(container())

  expect(recovered.getIds()).toEqual([])
  await recovered.destroy()
})

it('awaits asset disposal and surfaces provider close failures', async () => {
  let finish: () => void = () => undefined

  const repository = assets()

  repository.close = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      })
  )
  const editor = await mountEmbedded(container(), { assets: repository })
  let disposed = false
  const closing = editor.destroy().then(() => {
    disposed = true
  })

  await vi.waitFor(() => expect(repository.close).toHaveBeenCalledTimes(1))
  expect(disposed).toBe(false)
  finish()
  await closing
  const failing = assets()

  failing.close = async () => {
    throw new Error('Host close failed')
  }

  const another = await mountEmbedded(container(), { assets: failing })

  await expect(another.destroy()).rejects.toThrow('Host close failed')
  const recovered = await mountEmbedded(container())

  expect(recovered.getIds()).toEqual([])
  await recovered.destroy()
})

it('rejects invalid presentation flags before opening storage', async () => {
  const journal: BoardJournal = {
    read: vi.fn(async () => ({ checkpoint: null, records: [] })),
    initialize: vi.fn(async () => undefined),
    append: vi.fn(async () => undefined),
    close: vi.fn()
  }
  let mounted: Awaited<ReturnType<typeof mountEmbedded>> | undefined

  try {
    await expect(
      mountEmbedded(container(), {
        ui: { hideUI: 'false' } as never,
        storage: journal,
        assets: assets()
      }).then((editor) => {
        mounted = editor
      })
    ).rejects.toThrow('hideUI must be a boolean')
    expect(journal.read).not.toHaveBeenCalled()
  } finally {
    await mounted?.destroy()
  }
})
