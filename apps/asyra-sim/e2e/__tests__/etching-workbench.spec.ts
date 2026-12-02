import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { EtchingRun } from '../../src/analysis/etching/result'

const selected = (page: Page) =>
  page.getByRole('combobox', { name: 'Selected run', exact: true })

async function open(page: Page) {
  await page.goto('/?example=etching')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
}

async function execute(page: Page, count: number) {
  await page.getByRole('button', { name: 'Run etching' }).click()
  await expect(selected(page).locator('option')).toHaveCount(count)
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
}

async function twoRuns(page: Page) {
  await open(page)
  await execute(page, 1)
  const slow = page.getByLabel('Slow rate (µm/s)')

  await slow.fill('0.3')
  await slow.press('Enter')
  await execute(page, 2)
}

async function exportProject(page: Page) {
  const download = page.waitForEvent('download')

  await page
    .getByRole('button', { name: 'Export project', exact: true })
    .click()
  const path = await (await download).path()

  if (!path) {
    throw new Error('Missing downloaded project')
  }

  return readFile(path, 'utf8')
}

function evidence(text: string): EtchingRun[] {
  const { document } = JSON.parse(text)

  return Object.values(
    document.props as Record<string, { etchingEvidence?: EtchingRun }>
  ).flatMap((p) => (p.etchingEvidence ? [p.etchingEvidence] : []))
}

test('E06 configures and compares two etching runs through undo, invalid edits and cancellation', async ({
  page
}, info) => {
  await twoRuns(page)
  const slow = page.getByLabel('Slow rate (µm/s)')

  await slow.fill('0.9')
  await slow.press('Enter')
  await expect(page.getByRole('button', { name: 'Run etching' })).toBeDisabled()
  await slow.press('Escape')
  await slow.fill('0.2')
  await slow.press('Enter')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(slow).toHaveValue('0.300')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(slow).toHaveValue('0.200')
  await page
    .getByLabel('Compare with', { exact: true })
    .selectOption({ index: 1 })
  const row = page.getByRole('row', { name: /Left undercut/ })

  expect(await row.locator('td').allTextContents()).toEqual([
    '3.600 µm',
    '2.093 µm'
  ])
  await page.screenshot({ path: info.outputPath('etching-comparison.png') })
  // Hold module delivery so cancellation is deterministic even on a fast machine.
  let release!: () => void
  const delivery = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(/etching\.worker[^/]*\.([tj]s)(\?.*)?$/, async (route) => {
    await delivery
    await route.continue().catch(() => undefined)
  })
  try {
    await page.getByRole('button', { name: 'Run etching' }).click()
    await page.getByRole('button', { name: 'Cancel run' }).click()
    await expect(page.getByRole('alert')).toContainText(/cancel/i)
    await expect(selected(page).locator('option')).toHaveCount(2)
  } finally {
    release()
  }
})

test('E06 seeks, pauses and changes playback rate with unchanged slice metrics and zero solves', async ({
  page
}) => {
  const jobs: string[] = []

  page.on('worker', (worker) => {
    if (worker.url().includes('etching.worker')) {
      jobs.push(worker.url())
    }
  })
  await open(page)
  await execute(page, 1)
  expect(jobs).toHaveLength(1)
  const seek = page.getByRole('slider', { name: 'Stored slice' })

  await seek.fill('4')
  const original = await page.locator('table').innerText()

  await page.getByLabel('Playback rate', { exact: true }).selectOption('4')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByLabel('Process time')).not.toHaveText('6.00 s')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await seek.fill('4')
  await page.getByLabel('View scale', { exact: true }).selectOption('2')
  expect(await page.locator('table').innerText()).toBe(original)
  await page.reload()
  await expect(selected(page)).toBeVisible()
  expect(jobs).toHaveLength(1)
})

test('E06 exports and reopens both etching runs with matching fields and provenance inside the UTF-8 budget', async ({
  page
}, info) => {
  await twoRuns(page)
  const projects = page.getByRole('button', { name: 'Projects', exact: true })

  await projects.click()
  const text = await exportProject(page),
    runs = evidence(text)

  expect(JSON.parse(text).version).toBe(2)
  expect(runs).toHaveLength(2)
  expect(runs[0].source.slow).not.toBe(runs[1].source.slow)
  expect(Buffer.byteLength(text)).toBeLessThan(64 * 1024 * 1024)
  await info.attach('etching-project-size', {
    body: JSON.stringify({
      encodedBytes: Buffer.byteLength(text),
      workingBytes: runs.map((r) => r.workingBytes),
      outputBytes: runs.map((r) => r.outputBytes)
    }),
    contentType: 'application/json'
  })
  const corrupt = JSON.parse(text)
  const first = Object.values(
    corrupt.document.props as Record<string, { etchingEvidence?: EtchingRun }>
  ).find((property) => property.etchingEvidence)?.etchingEvidence

  if (!first) {
    throw new Error('Missing fixture evidence')
  }

  first.slices[1].depth += 1
  await page
    .getByLabel('Portable project file', { exact: true })
    .setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(corrupt))
    })
  await expect(page.getByRole('alert')).toContainText(
    'Invalid retained etching run'
  )
  await expect(page.getByTestId('project-import-preview')).toHaveCount(0)
  await page
    .getByLabel('Portable project file', { exact: true })
    .setInputFiles({
      name: 'etching.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text)
    })
  await expect(page.getByTestId('project-import-preview')).toContainText(
    '2 retained runs'
  )
  page.once('dialog', (d) => d.accept())
  await page
    .getByRole('button', { name: 'Import and replace current project' })
    .click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(selected(page).locator('option')).toHaveCount(2)
  await projects.click()
  expect(evidence(await exportProject(page))).toEqual(runs)
})

test('E06 rejects an oversized export and preserves both runs for a subsequent supported export', async ({
  page
}) => {
  await twoRuns(page)
  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  const before = evidence(await exportProject(page))

  // Add valid UTF-8 diagnostics at the capture boundary. Resolve the actual
  // loaded module so Vite's versioned module URLs retain constructor identity.
  await page.evaluate(async () => {
    const loaded = performance
      .getEntriesByType('resource')
      .find((entry) =>
        new URL(entry.name).pathname.endsWith('/src/init/runtime-controller.ts')
      )

    if (!loaded) {
      throw new Error('Missing active document controller module')
    }

    const {
      RuntimeController
    }: typeof import('../../src/init/runtime-controller') = await import(
      loaded.name
    )
    const original = RuntimeController.prototype.capture

    RuntimeController.prototype.capture = async function (...args) {
      RuntimeController.prototype.capture = original
      const snapshot = await original.apply(this, args)

      return {
        ...snapshot,
        loadIssues: Array.from({ length: 6200 }, () => ({
          path: 'measurement',
          message: '□'.repeat(4000)
        }))
      }
    }
  })
  await page
    .getByRole('button', { name: 'Export project', exact: true })
    .click()
  await expect(
    page.getByText(/Project exceeds the 64 MiB limit/).first()
  ).toBeVisible()
  expect(evidence(await exportProject(page))).toEqual(before)
})

test('E06 retries an unacknowledged storage write without losing etching evidence', async ({
  page
}) => {
  await open(page)
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.add

    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'publications') {
        IDBObjectStore.prototype.add = original
        throw new DOMException('Injected quota failure', 'QuotaExceededError')
      }

      return original.apply(this, args)
    }
  })
  await page.getByRole('button', { name: 'Run etching' }).click()
  await expect(page.getByTestId('persistence-status')).toContainText(/error/i)
  const id = await selected(page).inputValue(),
    metrics = await page.locator('table').innerText()

  await page.getByRole('button', { name: 'Projects', exact: true }).click()
  await page.getByRole('button', { name: 'Retry persistence' }).click()
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await page.reload()
  await expect(selected(page)).toHaveValue(id)
  expect(await page.locator('table').innerText()).toBe(metrics)
})

test('opens a saved etching project from the robot arm example', async ({
  page
}) => {
  await open(page)
  await execute(page, 1)
  const id = await selected(page).inputValue()
  const projects = page.getByRole('button', { name: 'Projects', exact: true })

  await projects.click()
  const name = page.getByLabel('Project name', { exact: true })

  await name.fill('Mask opening study')
  await name.press('Enter')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally - Mask opening study'
  )
  await page.getByRole('button', { name: 'Close projects' }).click()
  await page.getByRole('link', { name: 'Robot arm example' }).click()
  await expect(page.getByRole('status')).toHaveText('Local runtime ready')
  await expect(page.getByTestId('persistence-status')).toContainText(
    'Saved locally'
  )
  await projects.click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Open Mask opening study' }).click()
  await expect(selected(page)).toHaveValue(id)
  await expect(page).toHaveURL(/example=etching/)
})
