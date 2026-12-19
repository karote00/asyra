import { expect, type Browser, type Page } from '@playwright/test'

type Interruption = 'source-publication-proposed' | 'request-accepted'
interface Editor {
  owner: 'design' | 'whiteboard' | 'bim'
  ready: (page: Page) => Promise<void>
  create: (page: Page, index: number) => Promise<void>
  read: (page: Page) => Promise<{ ids: string[]; history: number }>
}

// Keep the real socket, storage and server. Simulate a page that never
// processes the proposal or the final acceptance from its transport worker.
async function observeTransport(page: Page, hold?: Interruption) {
  await page.addInitScript((phase) => {
    window.Worker = new Proxy(Worker, {
      construct(target, args) {
        const worker: Worker = Reflect.construct(target, args)

        worker.addEventListener('message', (event) => {
          const message = event.data

          if (message?.type === 'connected' && message.bootstrap) {
            document.documentElement.dataset.documentHead = String(
              message.bootstrap.headSequence
            )
          }

          if (
            phase &&
            message?.type === phase &&
            (phase !== 'request-accepted' || message.acceptedSequences?.length)
          ) {
            event.stopImmediatePropagation()
            document.documentElement.dataset.heldPublication = phase
          }
        })

        return worker
      }
    })
  }, hold)
}

async function retained(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('collaboration-publications')

      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })

    try {
      const store = 'pending-publications'
      const request = db.transaction(store).objectStore(store).getAll()
      const rows = await new Promise<
        { appendOrder: number; publicationId: string }[]
      >((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })

      return rows
        .sort((a, b) => a.appendOrder - b.appendOrder)
        .map((row) => row.publicationId)
    } finally {
      db.close()
    }
  })
}

export async function verifyPublicationReplay(
  page: Page,
  browser: Browser,
  hold: Interruption,
  editor: Editor
) {
  await observeTransport(page, hold)
  const fileId = crypto.randomUUID()
  const documentId =
    editor.owner === 'design' ? fileId : editor.owner + '-' + fileId
  const backend =
    process.env.E2E_DOCUMENT_BACKEND_URL ??
    process.env.DOCUMENT_PERSISTENCE_BACKEND_URL ??
    'http://127.0.0.1:4201'

  const checkpoint = async () => {
    const response = await fetch(
      new URL('/api/documents/' + documentId + '/bootstrap-checkpoint', backend)
    )

    expect(response.ok).toBe(true)

    return (await response.json()).durableSequence
  }

  await page.goto('/?fileId=' + fileId)
  await editor.ready(page)
  await editor.create(page, 0)
  await expect(page.locator('html')).toHaveAttribute(
    'data-held-publication',
    hold
  )
  const first = await retained(page)

  expect(first).toHaveLength(1)

  await editor.create(page, 1)
  const created = await editor.read(page)

  expect(created.history).toBe(2)
  expect(new Set(created.ids).size).toBe(2)
  expect(created.ids).toHaveLength(2)
  await expect.poll(() => retained(page)).toHaveLength(2)
  const pending = await retained(page)

  expect(pending).toHaveLength(2)
  expect(pending[0]).toEqual(first[0])
  expect(pending[1]).not.toEqual(first[0])

  if (hold === 'request-accepted') {
    // The last peer can leave after the first edit is fully checkpointed.
    // A new room must recover its receipt even without a live observer.
    await expect.poll(checkpoint).toBe(1)
  }

  const url = page.url()

  await page.goto('about:blank')
  const reopened = await page.context().newPage()
  const peer = await browser.newPage()

  try {
    for (const client of [reopened, peer]) {
      if (client === peer) {
        await expect.poll(checkpoint).toBe(2)
      }

      await observeTransport(client)
      await client.goto(url)
      await editor.ready(client)
      const priorSequence = hold === 'request-accepted' ? 1 : 0

      await expect(client.locator('html')).toHaveAttribute(
        'data-document-head',
        String(client === reopened ? priorSequence : 2)
      )
      await expect.poll(() => retained(client)).toEqual([])
      const restored = await editor.read(client)

      expect(restored.ids.sort()).toEqual([...created.ids].sort())
      expect(restored.history).toBe(0)
    }
  } finally {
    await peer.close()
    await reopened.close()
  }
}
