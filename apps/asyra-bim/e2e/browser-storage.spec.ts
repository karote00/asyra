import { expect, test } from '@playwright/test'
import { createColumn } from './member-input.js'

test('only one writer can append to the same observed checkpoint', async ({
  page
}) => {
  await page.goto('/')
  const evidence = await page.evaluate(async () => {
    const modulePath = '/src/persistence/browser-storage.ts'
    const { browserDocumentStorage } = (await import(
      modulePath
    )) as typeof import('../src/persistence/browser-storage.js')
    const key = 'concurrent'
    const writers = [browserDocumentStorage(), browserDocumentStorage()]

    await writers[0].setItem(key, 'checkpoint')
    await Promise.all(
      writers.map((writer) => {
        if (!writer.read) {
          throw new Error('Missing journal reader')
        }

        return writer.read(key)
      })
    )
    const results = await Promise.allSettled(
      writers.map((writer, index) => {
        if (!writer.append) {
          throw new Error('Missing journal writer')
        }

        return writer.append(key, {
          publicationId: String(index)
        } as import('@asyra/factory').SharedPublication)
      })
    )
    const reader = browserDocumentStorage()

    if (!reader.read) {
      throw new Error('Missing journal reader')
    }

    const saved = await reader.read(key)
    const sequence = await new Promise<number>((resolve, reject) => {
      const request = indexedDB.open('building-model.documents', 1)

      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const read = db
          .transaction('documents')
          .objectStore('documents')
          .get([key, 0])

        read.onsuccess = () => resolve(read.result)
        read.onerror = () => reject(read.error)
        db.close()
      }
    })

    return {
      sequence,
      winners: results.flatMap((r, index) =>
        r.status === 'fulfilled' ? [String(index)] : []
      ),
      errors: results.flatMap((r) =>
        r.status === 'rejected' ? [String(r.reason)] : []
      ),
      recorded: saved.tail.map((p) => p.publicationId)
    }
  })

  expect(evidence.winners).toHaveLength(1)
  expect(evidence.sequence).toBe(1)
  expect(evidence.errors).toEqual([expect.stringMatching(/another tab/i)])
  expect(evidence.recorded).toEqual(evidence.winners)
})

test('a stale tab cannot append after deletion or replace a newer checkpoint', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await expect(page.locator('#saved')).toHaveText('Saved')
  const peer = await page.context().newPage()

  try {
    await peer.goto(page.url())
    await expect(peer.locator('#status')).toContainText('Ready')
    const id = await peer.evaluate(
      () => [...window.modelStudio.model.rows.keys()][0]
    )

    expect(id).toBeTruthy()
    await page.evaluate((id) => window.modelStudio.actions.remove([id]), id)
    await expect(page.locator('#saved')).toHaveText('Saved')
    await peer.evaluate(
      (id) => window.modelStudio.actions.edit(id, { position: [7, 8, 9] }),
      id
    )
    const replace = await peer.evaluate(() =>
      window.modelStudio.actions.save().then(
        () => 'saved',
        (e) => String(e)
      )
    )

    expect(replace).toMatch(/another tab/i)
    await expect(peer.locator('#save-error-text')).toContainText('another tab')
    await peer.evaluate(() => window.modelStudio.actions.reopen())
    expect(await peer.evaluate(() => window.modelStudio.model.rows.size)).toBe(
      0
    )
    await createColumn(peer)
    await expect(peer.locator('#saved')).toHaveText('Saved')
    await page.reload()
    await expect(page.locator('#status')).toContainText('Ready')
    expect(await page.evaluate(() => window.modelStudio.model.rows.size)).toBe(
      1
    )
  } finally {
    await peer.close()
  }
})

test('a checkpoint replacement invalidates a peer with the same journal length', async ({
  page
}) => {
  await page.goto('/')
  const outcome = await page.evaluate(async () => {
    const modulePath = '/src/persistence/browser-storage.ts'
    const { browserDocumentStorage } = (await import(
      modulePath
    )) as typeof import('../src/persistence/browser-storage.js')
    const left = browserDocumentStorage()
    const right = browserDocumentStorage()

    await left.setItem('compacted', 'original')
    if (!right.read) {
      throw new Error('Missing journal reader')
    }

    await right.read('compacted')
    await left.setItem('compacted', 'replacement')
    const conflict = await Promise.resolve(
      right.setItem('compacted', 'stale')
    ).then(
      () => '',
      (e) => String(e)
    )

    return { conflict, current: await left.getItem('compacted') }
  })

  expect(outcome).toEqual({
    conflict: expect.stringMatching(/another tab/i),
    current: 'replacement'
  })
})

test('a checkpoint survives edit and history increments and a missing increment blocks reopen', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.click('#undo')
  await page.click('#redo')
  await expect(page.locator('#saved')).toHaveText('Saved')
  const evidence = await page.evaluate(async () => {
    const modulePath = '/src/persistence/browser-storage.ts'
    const { browserDocumentStorage } = (await import(
      modulePath
    )) as typeof import('../src/persistence/browser-storage.js')
    const slot = 'building-model.document.v1'
    const storage = browserDocumentStorage()

    if (!storage.read) {
      throw new Error('Missing journal reader')
    }

    const { checkpoint, tail } = await storage.read(slot)
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('building-model.documents', 1)

      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })

    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('documents', 'readwrite')

        tx.objectStore('documents').delete([slot, 2])
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }

    const error = await window.modelStudio.actions.reopen().then(
      () => '',
      (e) => String(e)
    )
    const remaining = window.modelStudio.model.rows.size

    await window.modelStudio.actions.save()
    const next = await storage.read(slot)

    return {
      increments: tail.length,
      remaining,
      error,
      replaced: next.checkpoint !== checkpoint,
      pending: next.tail.length
    }
  })

  expect(evidence).toEqual({
    increments: 3,
    remaining: 1,
    error: expect.stringMatching(/incomplete/i),
    replaced: true,
    pending: 0
  })
})

test('browser documents use isolated IndexedDB slots for every size', async ({
  page
}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const modulePath = '/src/persistence/browser-storage.ts'
    const { browserDocumentStorage } = (await import(
      modulePath
    )) as typeof import('../src/persistence/browser-storage.js')
    const a = browserDocumentStorage('slot-a')
    const b = browserDocumentStorage('slot-b')
    const large = 'x'.repeat(6 * 1024 * 1024)

    await Promise.all([a.setItem('model', large), b.setItem('model', 'small')])
    const same = (await a.getItem('model')) === large

    await a.setItem('model', 'updated')

    return {
      same,
      small: await browserDocumentStorage('slot-b').getItem('model'),
      changed: await browserDocumentStorage('slot-a').getItem('model'),
      missing: await browserDocumentStorage('slot-c').getItem('model'),
      legacy: [localStorage.getItem('slot-a'), localStorage.getItem('slot-b')]
    }
  })

  expect(result).toEqual({
    same: true,
    small: 'small',
    changed: 'updated',
    missing: null,
    legacy: [null, null]
  })
})
