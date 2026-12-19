/* global window, indexedDB, fetch */
// Run explicitly after building Design's reference socket and document backend.
// Exercise real process restarts without a test-only protocol in an editor.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { setTimeout as wait } from 'node:timers/promises'
import { URL, fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const project = dirname(
  execFileSync(
    'git',
    ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: root, encoding: 'utf8' }
  ).trim()
)
const directories = {
  design: 'asyra-design',
  whiteboard: 'asyra-whiteboard',
  bim: 'asyra-bim'
}
const design = join(root, 'apps', directories.design)
const { chromium } = createRequire(join(design, 'package.json'))(
  '@playwright/test'
)
const requested = process.argv.slice(2)
const selected = requested.length ? requested : Object.keys(directories)

for (const owner of selected) {
  assert.ok(Object.hasOwn(directories, owner), 'Unknown editor ' + owner)
}

const parent = join(project, 'tmp', 'editor-document-recovery')

await mkdir(parent, { recursive: true })
const directory = await mkdtemp(join(parent, 'recovery-'))
const processes = new Set()

const origin = (port) => 'http://127.0.0.1:' + port

async function localPort() {
  const server = createServer()

  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port

  await new Promise((resolve) => server.close(resolve))

  return port
}

async function start(cwd, args, url, env) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'pipe']
  })

  processes.add(child)
  let reason = ''

  child.stderr.on('data', (data) => {
    reason = (reason + data).slice(-1000)
  })
  child.once('exit', () => processes.delete(child))
  console.log('Starting', args[0], child.pid, url)
  while (processes.has(child)) {
    if (
      await fetch(url).then(
        async (response) => {
          await response.body?.cancel()

          return response.ok
        },
        () => false
      )
    ) {
      return child
    }

    await wait(80)
  }

  throw new Error('Service exited during startup ' + reason)
}

async function stop(child) {
  if (!processes.has(child)) {
    return
  }

  const exited = once(child, 'exit')

  child.kill('SIGTERM')
  await exited
}

async function cleanup() {
  await Promise.all([...processes].map(stop))
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => void cleanup().finally(() => process.exit(1)))
}

async function create(page, owner, x) {
  if (owner === 'bim') {
    await page.click('#component-column')
    await page
      .getByRole('button', { name: 'Create component', exact: true })
      .click()
  } else {
    if (owner === 'whiteboard') {
      await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
    } else {
      await page.keyboard.press('r')
      await page
        .locator('[data-testid=tool-rectangle][data-active=true]')
        .waitFor()
    }

    await page.mouse.move(x, 280)
    await page.mouse.down()
    await page.mouse.move(x + 130, 410, { steps: 5 })
    await page.mouse.up()
  }
}

async function open(page, owner, url) {
  page.setDefaultTimeout(0)
  await page.goto(url)
  if (owner === 'bim') {
    await page.locator('#status').filter({ hasText: 'Ready' }).waitFor()
  } else if (owner === 'whiteboard') {
    await page.getByRole('button', { name: 'Rectangle', exact: true }).waitFor()
  } else {
    await page.getByTestId('tool-rectangle').waitFor()
  }

  await page.waitForSelector('canvas')
}

async function elementIds(page, owner) {
  return page.evaluate(async (app) => {
    if (app === 'bim') {
      return [...window.modelStudio.model.rows.keys()].sort()
    }

    const core =
      app === 'whiteboard'
        ? (await import('/src/init/core-context.ts')).getCore()
        : (await import('/src/testing/runtime-access.ts')).core
    const { sceneTree } = await core.save()

    return Object.keys(sceneTree.elements)
      .filter((id) => !sceneTree.workspaceList.includes(id))
      .sort()
  }, owner)
}

async function pending(page, count) {
  await page.waitForFunction(
    async (expected) => {
      const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open('collaboration-publications')

        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })

      try {
        const request = db
          .transaction('pending-publications')
          .objectStore('pending-publications')
          .count()

        return await new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result === expected)
          request.onerror = () => reject(request.error)
        })
      } finally {
        db.close()
      }
    },
    count,
    { polling: 100 }
  )
}

async function check(browser, owner) {
  const port = await localPort()
  const backend = await localPort()
  const socket = await localPort()
  const env = {
    APP_URL: origin(port),
    E2E_OWN_SERVERS: '1',
    DOCUMENT_BACKEND_DATA_DIR: directory,
    DOCUMENT_BACKEND_PORT: String(backend),
    DOCUMENT_PERSISTENCE_BACKEND_URL: origin(backend),
    VITE_COLLABORATION_WS_URL: 'ws://127.0.0.1:' + socket + '/collaboration',
    COLLABORATION_WS_PORT: String(socket)
  }

  const startBackend = () =>
    start(
      design,
      ['dist/document-backend/document-backend.js'],
      origin(backend) + '/health',
      env
    )

  const startSocket = () =>
    start(
      design,
      ['dist/collaboration-server/collaboration-server.js'],
      origin(socket) + '/health',
      env
    )

  const file = randomUUID()
  const doc = owner === 'design' ? file : owner + '-' + file
  const url = origin(port) + '/?fileId=' + file

  const checkpoint = async (expected) => {
    for (;;) {
      const response = await fetch(
        origin(backend) + '/api/documents/' + doc + '/bootstrap-checkpoint'
      )

      assert.ok(response.ok)
      const result = await response.json()

      if (result.durableSequence >= expected) {
        assert.equal(result.durableSequence, expected)

        return result.checkpoint
      }

      await wait(100)
    }
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })

  const errors = []

  page.on('pageerror', (error) => errors.push(error.message))
  try {
    const db = await startBackend()
    const relay = await startSocket()
    const cwd = join(root, 'apps', directories[owner])
    const vite = createRequire(join(cwd, 'package.json')).resolve(
      'vite/package.json'
    )

    await start(
      cwd,
      [
        join(dirname(vite), 'bin/vite.js'),
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort'
      ],
      origin(port),
      env
    )
    await open(page, owner, url)
    console.log(owner, 'online')
    await create(page, owner, 390)
    await checkpoint(1)
    await pending(page, 0)
    assert.equal((await elementIds(page, owner)).length, 1)
    await stop(relay)
    await stop(db)
    console.log(owner, 'offline')
    await create(page, owner, 770)
    await pending(page, 1)
    const expected = await elementIds(page, owner)

    assert.equal(expected.length, 2)
    await page.goto('about:blank')
    await startBackend()
    await startSocket()
    console.log(owner, 'reopened')
    await open(page, owner, url)
    await pending(page, 0)
    const { sceneTree } = await checkpoint(2)

    assert.deepEqual(
      Object.keys(sceneTree.elements)
        .filter((id) => !sceneTree.workspaceList.includes(id))
        .sort(),
      expected
    )
    assert.deepEqual(await elementIds(page, owner), expected)
    const fresh = await browser.newPage({
      viewport: { width: 1440, height: 960 }
    })

    try {
      fresh.on('pageerror', (error) => errors.push(error.message))
      await open(fresh, owner, url)
      assert.deepEqual(await elementIds(fresh, owner), expected)
    } finally {
      await fresh.close()
    }

    assert.deepEqual(errors, [])
    console.log(
      owner,
      'two gestures, two durable sequences, one recovered edit'
    )
  } finally {
    await page.close()
    await cleanup()
  }
}

const browser = await chromium.launch({ channel: 'chrome' })

try {
  for (const owner of selected) {
    await check(browser, owner)
  }
} finally {
  await browser.close()
  await cleanup()
}

// Only this run's isolated backend directory can be retired. Leave failed
// runs intact for diagnosis.
await rm(directory, { recursive: true })
