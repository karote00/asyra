import { verifyPublicationReplay } from '../../../scripts/editor-publication-replay'
import { expect, test, type Page } from '@playwright/test'
import { createColumn } from './member-input.js'

if (process.env.E2E_REFERENCE_DOCUMENT === '1') {
  const replayEditor = {
    owner: 'bim' as const,

    ready: (page: Page) =>
      expect(page.locator('#status')).toContainText('Ready'),

    create: createColumn,

    read: (page: Page) =>
      page.evaluate(() => ({
        ids: [...window.modelStudio.model.rows.keys()],
        history: window.modelStudio.core.getUndoHistoryDepth()
      }))
  }

  test('recovers two columns exactly once before acceptance', async ({
    page,
    browser
  }) => {
    await verifyPublicationReplay(
      page,
      browser,
      'source-publication-proposed',
      replayEditor
    )
  })

  test('recovers two columns exactly once after a lost acknowledgement', async ({
    page,
    browser
  }) => {
    await verifyPublicationReplay(
      page,
      browser,
      'request-accepted',
      replayEditor
    )
  })

  test('retry saving repairs a failed IndexedDB write before reopening the socket document', async ({
    page,
    browser
  }) => {
    await page.goto('/?fileId=' + crypto.randomUUID())

    const ready = (p: Page) =>
      expect(p.locator('#status')).toContainText('Ready')

    await ready(page)
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put

      IDBObjectStore.prototype.put = function (...args) {
        if (this.transaction.db.name === 'collaboration-publications') {
          throw new DOMException('Injected quota failure', 'QuotaExceededError')
        }

        return put.apply(this, args)
      }

      window.addEventListener(
        'restore-storage',
        () => {
          IDBObjectStore.prototype.put = put
        },
        { once: true }
      )
    })
    await createColumn(page)
    const retry = page.locator('#retry-save')
    const created = await page.evaluate(() => [
      ...window.modelStudio.model.rows.keys()
    ])

    expect(created).toHaveLength(1)
    await expect(retry).toBeVisible()
    await page.evaluate(() =>
      window.dispatchEvent(new Event('restore-storage'))
    )
    await Promise.all([page.waitForEvent('domcontentloaded'), retry.click()])
    await ready(page)

    const ids = (p: Page) =>
      p.evaluate(() => [...window.modelStudio.model.rows.keys()])

    await expect.poll(() => ids(page)).toEqual(created)
    const peer = await browser.newPage()

    try {
      await peer.goto(page.url())
      await ready(peer)
      await expect.poll(() => ids(peer)).toEqual(created)
    } finally {
      await peer.close()
    }
  })

  test('socket document shares member geometry and replays Undo and Redo without peer history', async ({
    page,
    browser
  }) => {
    const peer = await browser.newPage({
      viewport: { width: 1440, height: 960 }
    })
    const errors: string[] = []

    const monitor = (p: Page) => {
      p.on('pageerror', (error) => errors.push(error.message))
      p.on('console', (m) => {
        if (m.type() === 'error') {
          errors.push(m.text().slice(0, 240))
        }
      })
    }

    monitor(page)
    monitor(peer)

    const ready = async (p: Page) => {
      await expect(p.locator('#status')).toContainText('Ready')
    }

    const members = (p: Page) =>
      p.evaluate(() =>
        [...window.modelStudio.model.rows].map(([id, row]) => ({
          id,
          ...row.member
        }))
      )

    try {
      await page.goto('/?fileId=' + crypto.randomUUID())
      await ready(page)
      await peer.goto(page.url())
      await ready(peer)
      await createColumn(page)
      const source = await members(page)

      expect(source).toHaveLength(1)
      await expect.poll(() => members(peer)).toEqual(source)
      await page.click('#undo')
      await expect.poll(() => members(peer)).toEqual([])
      await page.click('#redo')
      await expect.poll(() => members(peer)).toEqual(source)
      expect(
        await peer.evaluate(() => window.modelStudio.core.getUndoHistoryDepth())
      ).toBe(0)
      await peer.reload()
      await ready(peer)
      expect(await members(peer)).toEqual(source)
      await peer.goto(
        new URL('/?fileId=' + crypto.randomUUID(), page.url()).href
      )
      await ready(peer)
      expect(await members(peer)).toEqual([])
      expect(errors).toEqual([])
    } finally {
      await peer.close()
    }
  })
}
