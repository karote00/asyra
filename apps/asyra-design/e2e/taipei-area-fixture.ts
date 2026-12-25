import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, type Page, type TestInfo } from '@playwright/test'
import { createTaipeiAreaDocument } from './taipei-area-document'
import { createTestDocumentIdentity, waitForAppReady } from './test-utils'

export async function openTaipeiArea(
  page: Page,
  info: TestInfo,
  profile?: '40k' | 'manual'
) {
  const storage = process.env.DOCUMENT_BACKEND_DATA_DIR

  if (!storage || !process.env.E2E_DOCUMENT_BACKEND_URL) {
    throw new Error('Isolated document service and evidence directory required')
  }

  const fixture = resolve('e2e/fixtures/large-document')
  const manifest = JSON.parse(
    await readFile(resolve(fixture, 'manifest.json'), 'utf8')
  )
  const bytes = execFileSync(
    'unzip',
    ['-p', resolve(fixture, 'Taipei-101-full-document.zip'), 'document.json'],
    { maxBuffer: 160 * 1024 * 1024 }
  )

  expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.sha256)
  const source = JSON.parse(bytes.toString('utf8'))
  const document = profile ? createTaipeiAreaDocument(source) : source
  const count = profile ? 40320 : manifest.elements
  const identity = createTestDocumentIdentity()

  await mkdir(storage, { recursive: true })
  await writeFile(
    resolve(
      storage,
      `${Buffer.from(identity.fileId).toString('base64url')}.json`
    ),
    JSON.stringify({
      protocolVersion: 1,
      documentId: identity.fileId,
      record: {
        document,
        documentGeneration: 0,
        durableSequence: 0,
        publicationSequences: {},
        batches: {}
      }
    })
  )
  if (profile !== 'manual') {
    await page.setViewportSize({ width: 1728, height: profile ? 915 : 882 })
  }

  await page.goto(identity.url)
  await waitForAppReady(page)
  await page.waitForFunction(
    async (count) => {
      const { core, getActiveCollaborationHandle } =
        await import('../src/testing/runtime-access')

      return (
        core.getCanonicalElementCount() === count &&
        core.getProjectedElementCount() === count &&
        getActiveCollaborationHandle()?.getStatus() === 'connected' &&
        core.getAllElementsBounds() !== null
      )
    },
    count,
    { timeout: 0 }
  )
  const canvas = await page.evaluate(async (fixed) => {
    const { viewportApis } = await import('../src/common-apis/viewport')
    const { core } = await import('../src/testing/runtime-access')

    if (fixed) {
      viewportApis.zoomToCenter(0.0102, 860, 466)
    } else {
      viewportApis.zoomFit()
    }

    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    const bounds = core.getCanvasBounds()
    const canvas = document.querySelector('canvas')

    if (!bounds || !canvas) {
      throw new Error('Missing canvas')
    }

    return {
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
      backing: [canvas.width, canvas.height]
    }
  }, profile === '40k')

  await page.screenshot({ path: info.outputPath('loaded.png') })
  if (profile) {
    return {
      from: { x: 415, y: 148 },
      to: { x: 1286, y: 829 },
      canvas,
      manifest: {
        source: manifest.source,
        sourceSha256: manifest.sha256,
        elements: count,
        properties: Object.keys(document.props).length
      },
      identity
    }
  }

  const from = {
    x: canvas.left + canvas.width * 0.309,
    y: canvas.top + canvas.height * 0.355
  }
  const to = {
    x: canvas.left + canvas.width * 0.7,
    y: canvas.top + canvas.height * 0.672
  }

  return { from, to, canvas, manifest, identity }
}
