import { verifyPublicationReplay } from '../../../scripts/editor-publication-replay'
import { expect, test, type Page } from '@playwright/test'

async function state(page: Page) {
  return page.evaluate(async () => {
    const { getCore } = await import('../src/init/core-context')
    const core = getCore()
    const raw = await core.save()

    return {
      ids: Object.keys(raw.sceneTree.elements).filter(
        (id) => id !== raw.sceneTree.workspace
      ),
      history: core.getUndoHistoryDepth()
    }
  })
}

async function addImage(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')

    canvas.width = 80
    canvas.height = 40
    const context = canvas.getContext('2d')

    if (!context) {
      throw new Error('Missing image fixture canvas')
    }

    context.fillRect(0, 0, 80, 40)

    return canvas.toDataURL('image/png').split(',')[1]
  })
  const buffer = Buffer.from(data, 'base64')

  await page.getByLabel('Add image', { exact: true }).setInputFiles({
    name: 'document.png',
    mimeType: 'image/png',
    buffer
  })

  return buffer
}

if (process.env.E2E_REFERENCE_DOCUMENT === '1') {
  const replayEditor = {
    owner: 'whiteboard' as const,

    ready: (page: Page) =>
      expect(
        page.getByRole('button', { name: 'Rectangle', exact: true })
      ).toBeVisible(),

    create: async (page: Page, index: number) => {
      await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
      await page.mouse.click(index ? 720 : 380, 300)
    },

    read: state
  }

  test('recovers two rectangles exactly once before acceptance', async ({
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

  test('recovers two rectangles exactly once after a lost acknowledgement', async ({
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

  test('a rejected asset upload can retry without dropping history or duplicating the image', async ({
    page,
    browser
  }) => {
    await page.goto('/?fileId=' + crypto.randomUUID())
    const origin = new URL(page.url()).origin
    let uploads = 0

    await page.route('**/api/document-assets?*', (route) => {
      if (route.request().method() === 'PUT' && ++uploads <= 2) {
        return route.fulfill({
          status: 503,
          headers: { 'access-control-allow-origin': origin }
        })
      }

      return route.continue()
    })
    const failed = page.waitForResponse(
      (r) => r.status() === 503 && r.request().method() === 'PUT'
    )

    await addImage(page)
    await failed
    const status = page.getByLabel('Autosave')
    const details = page.getByRole('button', {
      name: 'Save status',
      exact: true
    })

    await details.click()
    expect(await status.getAttribute('data-save-state')).toBe('error')
    const created = await state(page)

    expect(created.ids).toHaveLength(1)
    expect(created.history).toBe(1)
    const retry = page.getByRole('button', { name: 'Retry saving' })
    const again = page.waitForResponse(
      (r) => r.status() === 503 && r.request().method() === 'PUT'
    )

    await retry.click()
    await again
    await expect(status).toHaveAttribute('data-save-state', 'error')
    await retry.click()
    await expect(status).toHaveAttribute('data-save-state', 'saved')
    expect(uploads).toBe(3)
    expect(await state(page)).toEqual(created)
    const peer = await browser.newPage()

    try {
      await peer.goto(page.url())
      await expect(
        peer.getByRole('button', { name: 'Rectangle', exact: true })
      ).toBeVisible()
      await expect.poll(() => state(peer)).toEqual({ ...created, history: 0 })
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await page.getByRole('button', { name: 'Undo', exact: true }).click()
      await expect.poll(() => state(peer)).toEqual({ ids: [], history: 0 })
    } finally {
      await peer.close()
    }
  })

  test('retry saving repairs a failed IndexedDB write before reopening the socket document', async ({
    page,
    browser
  }) => {
    await page.goto('/?fileId=' + crypto.randomUUID())

    const ready = (p: Page) =>
      expect(
        p.getByRole('button', { name: 'Rectangle', exact: true })
      ).toBeVisible()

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
    await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
    await page.mouse.click(380, 300)
    await expect(page.getByLabel('Autosave')).toHaveAttribute(
      'data-save-state',
      'error'
    )
    await page.getByRole('button', { name: 'Save status', exact: true }).click()
    const retry = page.getByRole('button', { name: 'Retry saving' })
    const created = (await state(page)).ids

    expect(created).toHaveLength(1)
    await expect(retry).toBeVisible()
    await page.evaluate(() =>
      window.dispatchEvent(new Event('restore-storage'))
    )
    await Promise.all([page.waitForEvent('domcontentloaded'), retry.click()])
    await ready(page)

    const ids = (p: Page) => state(p).then((s) => s.ids)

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

  test('socket document shares one reversible shape without echo across isolated browsers', async ({
    page,
    browser
  }) => {
    const errors: string[] = []
    const peer = await browser.newPage({
      viewport: { width: 1440, height: 1000 }
    })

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
      await expect(
        p.getByRole('button', { name: 'Rectangle', exact: true })
      ).toBeVisible()
    }

    try {
      await page.goto('/?fileId=' + crypto.randomUUID())
      await ready(page)
      const view = new URL(page.url())

      view.searchParams.set('readonly', '1')
      await peer.goto(view.href)
      await ready(peer)
      await expect(
        peer.getByRole('button', { name: 'Rectangle', exact: true })
      ).toBeDisabled()
      await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
      await page.mouse.move(350, 240)
      await page.mouse.down()
      await page.mouse.move(590, 400, { steps: 6 })
      await page.mouse.up()
      const created = await state(page)

      expect(created.ids).toHaveLength(1)
      const accepted = { ids: created.ids, history: 0 }

      await expect.poll(() => state(peer)).toEqual(accepted)
      await page.getByRole('button', { name: 'Undo', exact: true }).click()
      await expect.poll(() => state(peer)).toEqual({ ids: [], history: 0 })
      await page.getByRole('button', { name: 'Redo', exact: true }).click()
      await expect.poll(() => state(peer)).toEqual(accepted)
      await peer.reload()
      await ready(peer)
      await expect.poll(() => state(peer)).toEqual(accepted)
      await peer.mouse.click(420, 310)
      await expect(peer.getByLabel('Width', { exact: true })).toHaveValue('240')
      await expect(peer.getByLabel('Width', { exact: true })).toBeDisabled()
      await peer.keyboard.press('Delete')
      expect(await state(peer)).toEqual(accepted)
      const upload = page.waitForRequest(
        (r) =>
          r.method() === 'PUT' &&
          new URL(r.url()).pathname === '/api/document-assets'
      )
      const buffer = await addImage(page)

      await expect(page.getByLabel('Width', { exact: true })).toHaveValue('80')
      const imageState = await state(page)

      expect(imageState.ids).toHaveLength(2)
      await expect
        .poll(() => state(peer))
        .toEqual({ ...imageState, history: 0 })
      const url = (await upload).url()
      const headers = { origin: new URL(page.url()).origin }
      const otherFile = new URL(url)

      otherFile.searchParams.set('fileId', 'whiteboard-' + crypto.randomUUID())
      expect(
        (await page.request.get(otherFile.href, { headers })).status()
      ).toBe(404)
      expect(
        (
          await page.request.get(url, {
            headers: { origin: 'https://other.invalid' }
          })
        ).status()
      ).toBe(403)
      const invalid = await page.request.put(url, {
        headers: { ...headers, 'content-type': 'image/png' },
        data: Buffer.from('wrong digest')
      })

      expect(invalid.status()).toBe(400)
      const saved = await page.request.get(url, { headers })

      expect(await saved.body()).toEqual(buffer)
      const fresh = await browser.newPage({
        viewport: { width: 1440, height: 1000 }
      })

      try {
        monitor(fresh)
        await fresh.goto(page.url())
        await ready(fresh)
        await expect
          .poll(() => state(fresh))
          .toEqual({ ...imageState, history: 0 })
        await fresh.mouse.click(720, 500)
        await expect(fresh.getByLabel('Width', { exact: true })).toHaveValue(
          '80'
        )
      } finally {
        await fresh.close()
      }

      await peer.goto(
        new URL('/?fileId=' + crypto.randomUUID(), page.url()).href
      )
      await ready(peer)
      expect((await state(peer)).ids).toEqual([])
      expect(errors).toEqual([])
    } finally {
      await peer.close()
    }
  })
}
