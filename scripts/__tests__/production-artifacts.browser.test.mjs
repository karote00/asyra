import { parseGlobalHeaders } from '../cloudflare-headers.mjs'
/* global URL, fetch, navigator */

import assert from 'node:assert/strict'
import test from 'node:test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { DEPLOYMENT_APPS } from '../cloudflare-targets.mjs'
import { serveArtifact } from '../production-artifact-server.mjs'
import {
  collectArtifactResourceSnapshot,
  runWithArtifactResourceEvidence
} from '../production-artifact-resource-evidence.mjs'

const require = createRequire(
  new URL('../../apps/asyra-design/package.json', import.meta.url)
)
const { chromium, expect } = require('@playwright/test')
const root = path.resolve(import.meta.dirname, '../..')
const temporary = path.join(root, 'tmp/production-artifacts')

await mkdir(temporary, { recursive: true })
process.env.TMPDIR = temporary
process.env.TMP = temporary
process.env.TEMP = temporary

// Functional production-build proof, not a default-budget performance gate.
const analysisProfile = Object.freeze({
  defaultBudgetMs: 30_000,
  analysisBudgetMs: 120_000,
  publicationAllowanceMs: 5_000,
  expectedPairs: 46
})

async function appServer(id, headers = {}) {
  const app = DEPLOYMENT_APPS.find((entry) => entry.id === id)

  assert.ok(app)
  if (process.env.APP_PUBLIC_TEST === '1') {
    return {
      url: app.origin,

      close: () => Promise.resolve()
    }
  }

  const directory = process.env.APP_ARTIFACT_ROOT
    ? path.join(root, process.env.APP_ARTIFACT_ROOT, id)
    : path.join(root, app.output)

  return serveArtifact(directory, headers)
}

async function browserPage(t, url, closeServer, { webgpu = false } = {}) {
  let browser
  let page

  t.after(async () => {
    try {
      // Hosted BIM checks consume the document assertions. Only the separate
      // delivery and local inspection paths collect the full software GPU image.
      const capture = !webgpu || !process.env.BIM_ARTIFACT

      if (capture && page && !page.isClosed()) {
        await page.screenshot({
          path: path.join(
            temporary,
            `${t.name.split(' ')[0].toLowerCase()}-cloudflare.png`
          )
        })
      }
    } finally {
      await browser?.close()
      await closeServer()
    }
  })
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']

  if (webgpu && process.platform === 'linux') {
    args.push(
      '--enable-unsafe-webgpu',
      '--enable-features=Vulkan',
      '--use-vulkan=swiftshader',
      '--disable-vulkan-surface'
    )
  }

  browser = await chromium.launch({
    channel: 'chrome',
    args: webgpu && process.platform !== 'linux' ? [] : args
  })
  const context = await browser.newContext({
    viewport:
      webgpu && process.env.BIM_ARTIFACT === 'landmarks'
        ? { width: 1024, height: 480 }
        : { width: 1440, height: 1000 },
    deviceScaleFactor:
      process.env.APP_ARTIFACT_ROOT || process.env.APP_PUBLIC_TEST ? 0.5 : 1
  })

  if (webgpu) {
    // The production job bounds the entire functional check.
    context.setDefaultTimeout(0)
    context.setDefaultNavigationTimeout(0)
  }

  const errors = []
  const sourceRequests = []
  const sockets = []

  context.on('page', (opened) => {
    opened.on('websocket', (socket) => sockets.push(socket.url()))
    opened.on('pageerror', (error) => errors.push(error.message))
  })
  context.on('request', (request) => {
    if (/\/(?:@vite|src)\//.test(new URL(request.url()).pathname)) {
      sourceRequests.push(request.url())
    }
  })
  page = await context.newPage()
  t.after(() => {
    assert.deepEqual(errors, [])
    assert.deepEqual(sourceRequests, [])
    assert.deepEqual(
      sockets,
      [],
      'Static experience must not connect to a collaboration service'
    )
  })
  await page.goto(url, webgpu ? { waitUntil: 'commit' } : {})

  return page
}

test(
  'Sim production artifact loads Workers, completes an analysis and retains its project',
  { timeout: Infinity },
  async (t) => {
    const headers = parseGlobalHeaders(
      await readFile(path.join(root, 'apps/asyra-sim/public/_headers'), 'utf8')
    )
    const server = await appServer('asyra-sim', headers)
    const page = await browserPage(t, server.url, server.close)

    await page.getByText('Recipe and saved runs', { exact: true }).click()
    await page.getByRole('button', { name: 'Run wafer etch' }).click()
    await page.getByRole('button', { name: 'After strip' }).click()
    await expect(page.getByTestId('site-material')).toHaveText(
      'Exposed silicon'
    )
    await page.goto(new URL('?example=etching', server.url).href)
    await page.getByRole('button', { name: 'Run etching' }).click()
    await expect(
      page.getByRole('row', { name: /Maximum depth/ })
    ).toContainText('3.600 µm')
    await page.getByRole('link', { name: 'Robot arm example' }).click()
    await expect(page.getByRole('status')).toHaveText('Local runtime ready')
    await expect(
      page.getByTestId('workcell-canvas').locator('canvas')
    ).toBeVisible()
    await page.getByRole('button', { name: 'Projects', exact: true }).click()
    await page
      .getByLabel('Project name', { exact: true })
      .fill('Production artifact project')
    await page.getByLabel('Project name', { exact: true }).press('Enter')
    await expect(page.getByTestId('persistence-status')).toHaveText(
      'Saved locally - Production artifact project'
    )
    await page
      .getByRole('button', { name: 'Close projects', exact: true })
      .click()
    await page.getByRole('button', { name: 'Experiments', exact: true }).click()
    await page
      .getByLabel('Experiment', { exact: true })
      .selectOption({ label: 'Tool and table collision - r1' })
    await page.getByLabel('Start time (s)').fill('3.8')
    await page.getByLabel('Start time (s)').press('Enter')
    await page.getByLabel('End time (s)').fill('4.2')
    await page.getByLabel('End time (s)').press('Enter')
    await page
      .getByText('Advanced settings method, precision and budget', {
        exact: true
      })
      .click()
    const duration = page.getByLabel('Wall-time budget (ms)', { exact: true })

    await expect(duration).toHaveValue(String(analysisProfile.defaultBudgetMs))
    await expect(duration).toHaveAttribute(
      'max',
      String(analysisProfile.analysisBudgetMs)
    )
    await duration.fill(String(analysisProfile.analysisBudgetMs))
    await duration.press('Enter')
    await expect(duration).toHaveValue(String(analysisProfile.analysisBudgetMs))
    await runWithArtifactResourceEvidence({
      capture: () => collectArtifactResourceSnapshot({ repositoryRoot: root }),

      report: (value) => t.diagnostic(value),

      operation: async ({ mark, observeTerminalInactive }) => {
        const startedAt = Date.now()

        mark('run-click-requested-ui')
        await page
          .getByRole('button', { name: 'Run analysis', exact: true })
          .click()
        mark('run-click-completed-ui')
        await page
          .getByRole('button', { name: 'View results', exact: true })
          .click({
            timeout:
              analysisProfile.analysisBudgetMs +
              analysisProfile.publicationAllowanceMs
          })
        observeTerminalInactive('result-button-observed-actionable-ui')
        mark('result-assertion-started')
        const result = page.getByTestId('analysis-result')

        const field = (name) =>
          result
            .locator('dl > div')
            .filter({
              has: page.getByText(name, { exact: true })
            })
            .locator('dd')

        t.diagnostic(
          JSON.stringify({
            profile: 'production-artifact-functional',
            analysisBudgetMs: analysisProfile.analysisBudgetMs,
            runToResultMs: Date.now() - startedAt,
            execution: await field('Execution').innerText(),
            coverage: await field('Coverage').innerText(),
            pairs: await field('Pairs with evidence').innerText(),
            findingAndUnresolved: await field(
              'Finding / unresolved pairs'
            ).innerText()
          })
        )
        await expect(field('Execution')).toHaveText('completed')
        await expect(field('Coverage')).toHaveText('complete')
        await expect(field('Pairs with evidence')).toHaveText(
          `${analysisProfile.expectedPairs}/${analysisProfile.expectedPairs}`
        )
        await expect(field('Finding / unresolved pairs')).toHaveText(
          /^\d+ \/ 0$/
        )
        await expect(page.getByTestId('analysis-result')).toContainText(
          'Issue found'
        )
        mark('result-assertion-completed')
      }
    })
    await page.reload()
    await expect(page.getByTestId('persistence-status')).toHaveText(
      'Saved locally - Production artifact project'
    )
    assert.equal((await fetch(`${server.url}/missing-worker.js`)).status, 404)
  }
)

test(
  'Sim production artifact transfers a developed line into the wafer Worker',
  { timeout: Infinity },
  async (t) => {
    const headers = parseGlobalHeaders(
      await readFile(path.join(root, 'apps/asyra-sim/public/_headers'), 'utf8')
    )
    const server = await appServer('asyra-sim', headers)
    const url = new URL('?example=lithography', server.url)
    const page = await browserPage(t, url.href, server.close)

    await page.getByRole('button', { name: 'Run lithography' }).click()
    await page.getByRole('button', { name: 'Development', exact: true }).click()
    await page.getByText('Measurements and views', { exact: true }).click()
    await expect(page.getByLabel('Developed widths')).toContainText('1.27 µm')
    await page
      .getByRole('button', { name: 'Transfer developed pattern' })
      .click()
    await page.getByRole('button', { name: 'Create wafer mask' }).click()
    await page.getByRole('button', { name: 'Open wafer etch' }).click()
    await page.getByText('Recipe and saved runs', { exact: true }).click()
    await page.getByRole('button', { name: 'Run wafer etch' }).click()
    await expect(
      page.getByLabel('Retained wafer run').locator('option')
    ).toHaveCount(1)
    await page.getByRole('button', { name: 'After strip', exact: true }).click()
    await expect(page.getByTestId('site-material')).toHaveText(
      'Exposed silicon'
    )
  }
)

test(
  'Design production artifact supports local editing and history without dev middleware',
  { timeout: Infinity },
  async (t) => {
    const server = await appServer('asyra-design')
    const page = await browserPage(
      t,
      `${server.url}/?fileId=production-artifact`,
      server.close
    )

    await expect(page.getByTestId('toolbar')).toBeVisible()
    const canvas = page.locator('canvas').first()

    await expect(canvas).toBeVisible()
    const items = page
      .getByTestId('contents-panel')
      .locator('[data-testid^="element-item-"]')

    await expect(items).toHaveCount(0)
    await page.getByTestId('tool-rectangle').click()
    await expect(page.getByTestId('tool-rectangle')).toHaveAttribute(
      'data-active',
      'true'
    )
    const box = await canvas.boundingBox()

    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3)
    await expect(items).toHaveCount(1)
    const modifier = await page.evaluate(() =>
      /mac/i.test(navigator.platform) ? 'Meta' : 'Control'
    )

    await page.keyboard.press(`${modifier}+z`)
    await expect(items).toHaveCount(0)
    await page.keyboard.press(`${modifier}+Shift+z`)
    await expect(items).toHaveCount(1)
    assert.equal((await fetch(`${server.url}/api/ai/action-batch`)).status, 404)
  }
)

test(
  'Asyra FieldScope production artifact supports local scene editing, history and language persistence',
  { timeout: Infinity },
  async (t) => {
    const server = await appServer('asyra-fieldscope')
    const page = await browserPage(t, server.url, server.close)

    await expect(page.getByText('空間模型已就緒')).toBeVisible({
      timeout: 30_000
    })
    await expect(page.getByTestId('scene').locator('canvas')).toBeVisible()
    await page
      .getByRole('combobox', { name: '語言', exact: true })
      .selectOption('en')
    const width = page.getByLabel('Strip 1 width', { exact: true })

    await width.fill('1.1')
    await width.press('Enter')
    await expect(width).toHaveValue('1.1')
    await page.getByRole('button', { name: 'Undo ⌘Z', exact: true }).click()
    await expect(width).toHaveValue('0.9')
    await page.getByRole('button', { name: 'Redo ⇧⌘Z', exact: true }).click()
    await expect(width).toHaveValue('1.1')
    await page.reload()
    await expect(page.getByText('Scene ready', { exact: true })).toBeVisible({
      timeout: 30_000
    })
    await expect(
      page.getByRole('combobox', { name: 'Language', exact: true })
    ).toHaveValue('en')
    assert.equal((await fetch(`${server.url}/missing-worker.js`)).status, 404)
  }
)

test(
  'Website production server supports deep routes and client search',
  { timeout: Infinity },
  async (t) => {
    const cwd = path.join(root, 'apps/asyra-framework-site')
    const siteRequire = createRequire(path.join(cwd, 'package.json'))
    const child = spawn(
      process.execPath,
      [
        siteRequire.resolve('next/dist/bin/next'),
        'start',
        '--hostname',
        '127.0.0.1',
        '--port',
        '3038'
      ],
      {
        cwd,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, NODE_ENV: 'production' }
      }
    )
    let output = ''

    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        output = (output + chunk).slice(-4000)
      })
    }

    t.diagnostic(`Owned Next production server PID ${child.pid}`)

    const closeServer = async () => {
      if (child.exitCode !== null) {
        return
      }

      const stopped = new Promise((resolve) => child.once('exit', resolve))

      process.kill(-child.pid, 'SIGTERM')
      const timer = setTimeout(() => {
        try {
          process.kill(-child.pid, 'SIGKILL')
        } catch {
          /* already stopped */
        }
      }, 5000)

      await stopped
      clearTimeout(timer)
    }

    let browserOwnsCleanup = false

    t.after(async () => {
      if (!browserOwnsCleanup) {
        await closeServer()
      }
    })
    const url = 'http://127.0.0.1:3038'

    for (let attempt = 0; attempt < 60; attempt++) {
      assert.equal(child.exitCode, null, output)
      try {
        if (output.includes('Ready in') && (await fetch(url)).ok) {
          break
        }
      } catch {
        /* wait for owned server */
      }

      await new Promise((resolve) => setTimeout(resolve, 500))
    }

    browserOwnsCleanup = true
    const page = await browserPage(t, `${url}/docs`, closeServer)

    await expect(
      page.getByRole('heading', { level: 1, name: 'Asyra Framework' })
    ).toBeVisible()
    await page.getByRole('button', { name: /^Search \d+ guides$/ }).click()
    await page.getByRole('searchbox', { name: 'Search' }).fill('transaction')
    await expect(page.locator('.search-results a')).not.toHaveCount(0)
    const response = await page.goto(`${url}/atlas`)

    assert.equal(response.status(), 200)
    assert.ok(response.headers()['content-security-policy'])
    await expect(page.locator('h1')).toBeVisible()
    assert.equal((await fetch(`${url}/missing-release-route`)).status, 404)
  }
)

test('BIM production artifact loads editable landmarks and retains its document', async (t) => {
  const headers = parseGlobalHeaders(
    await readFile(path.join(root, 'apps/asyra-bim/public/_headers'), 'utf8')
  )
  const server = await appServer('asyra-bim', headers)
  let page = await browserPage(t, server.url, server.close, {
    webgpu: true
  })

  // Use the artifact job's outer deadline. Model replacement mounts a new
  // application, so wait for the selected document and its actual tree.
  const check = expect.configure({ timeout: 0 })

  async function waitForStudio() {
    const startup = page
      .locator('#status')
      .or(page.getByText(/^Unable to start model:/))

    await check(startup).toHaveText(/^(Ready|Unable to start model:)/)
    assert.match(await startup.textContent(), /^Ready/)
  }

  async function reopen(model, expectedCount) {
    await check(page.locator('#saved')).toHaveText('Saved')
    if (process.env.BIM_ARTIFACT === 'landmarks') {
      page = await page.context().newPage()
      await page.goto(server.url, { waitUntil: 'commit' })
    } else {
      await page.reload({ waitUntil: 'commit' })
    }

    await waitForStudio()
    await check(page.locator('#members')).toContainText(model)
    await check(page.locator('#count')).toHaveText(expectedCount)
    t.diagnostic(`Reopened ${model} - ${expectedCount} members`)
  }

  await waitForStudio()
  const mode = process.env.BIM_ARTIFACT ?? 'landmarks'

  assert.ok(['smoke', 'landmarks'].includes(mode))
  const originalCount = mode === 'smoke' ? '0' : '6921'

  if (mode === 'landmarks') {
    await page.locator('#taipei').click()
    await check(page.locator('#members')).toContainText('Taipei')
    await check(page.locator('#count')).toHaveText('9125')
    await reopen('Taipei', '9125')
    await page.locator('#bridge').click()
    await check(page.locator('#members')).toContainText('Danjiang')
    await check(page.locator('#count')).toHaveText(originalCount)
    await page.locator('#undo').click()
  }

  await check(page.locator('#count')).toHaveText(originalCount)
  await page.locator('#component-column').click()
  await page
    .getByRole('button', { name: 'Create component', exact: true })
    .click()
  const editedCount = String(Number(originalCount) + 1)

  await check(page.locator('#count')).toHaveText(editedCount)
  await page.locator('#undo').click()
  await check(page.locator('#count')).toHaveText(originalCount)
  await page.locator('#redo').click()
  await check(page.locator('#count')).toHaveText(editedCount)
  await reopen(mode === 'landmarks' ? 'Danjiang' : /column/i, editedCount)
})
