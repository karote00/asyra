/* global URL, Response */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import {
  DEPLOYMENT_APPS,
  prepareApps,
  waitForDeploymentVersion,
  ensureProject
} from '../app-cloudflare.mjs'

test('static delivery preserves assets and headers without publishing source or services', async (t) => {
  const temporaryRoot = path.resolve(import.meta.dirname, '../../tmp')

  await mkdir(temporaryRoot, { recursive: true })
  const root = await mkdtemp(path.join(temporaryRoot, 'cloudflare-'))

  t.after(() => rm(root, { recursive: true, force: true }))
  for (const app of DEPLOYMENT_APPS) {
    await mkdir(path.join(root, app.output, 'assets'), { recursive: true })
    await writeFile(
      path.join(root, app.output, 'index.html'),
      '<html>App</html>'
    )
    await writeFile(
      path.join(root, app.output, 'assets/worker.js'),
      'postMessage(1)'
    )
    await writeFile(path.join(root, app.root, '.env'), 'SECRET=private')
    await mkdir(path.join(root, app.root, 'public'), { recursive: true })
    await writeFile(
      path.join(root, app.root, 'public/_headers'),
      `/*\n  X-Test: ${app.id}\n`
    )
  }

  const sha = 'a'.repeat(40)

  await prepareApps({ root, sha, target: 'all' })
  for (const app of DEPLOYMENT_APPS) {
    const output = path.join(root, 'tmp/cloudflare-apps', app.id)

    assert.equal(
      await readFile(path.join(output, 'assets/worker.js'), 'utf8'),
      'postMessage(1)'
    )
    assert.match(
      await readFile(path.join(output, '_headers'), 'utf8'),
      new RegExp(`X-Test: ${app.id}`)
    )
    assert.match(
      await readFile(path.join(output, '404.html'), 'utf8'),
      /Page not found/
    )
    assert.deepEqual(
      JSON.parse(
        await readFile(path.join(output, 'deployment-version.json'), 'utf8')
      ),
      { sourceSha: sha, app: app.id }
    )
    await assert.rejects(readFile(path.join(output, '.env')), {
      code: 'ENOENT'
    })
  }

  await writeFile(
    path.join(root, DEPLOYMENT_APPS[0].output, '_worker.js'),
    'export default {}'
  )
  await assert.rejects(
    prepareApps({ root, sha, target: 'all' }),
    /Forbidden deployment file/
  )
})

test('publication requires an exact source revision', async () => {
  await assert.rejects(prepareApps({ sha: 'main' }), /full Git commit/)
})

test('project admission validates existing fixed projects and their identity', async () => {
  const result = {
    name: 'asyra-design',
    production_branch: 'main',
    subdomain: 'asyra-design.pages.dev'
  }

  for (const missing of [false]) {
    const calls = []

    await ensureProject('asyra-design', {
      accountId: 'a'.repeat(32),
      token: 'test-token',

      request: async (url, options) => {
        calls.push({ url, options })
        if (missing && calls.length === 1) {
          return { status: 404 }
        }

        return {
          ok: true,

          json: async () => ({ success: true, result })
        }
      }
    })
    assert.equal(calls.length, missing ? 2 : 1)
    assert.ok(calls[0].url.endsWith('/pages/projects/asyra-design'))
    assert.equal(calls[0].options.redirect, 'error')
    if (missing) {
      assert.equal(calls[1].options.method, 'POST')
      assert.deepEqual(JSON.parse(calls[1].options.body), {
        name: 'asyra-design',
        production_branch: 'main'
      })
    }
  }

  for (const status of [401, 403, 429, 500]) {
    let count = 0

    await assert.rejects(
      ensureProject('asyra-design', {
        accountId: 'a'.repeat(32),
        token: 'test-token',

        request: async () => {
          count++

          return { ok: false, status }
        }
      }),
      /request failed/
    )
    assert.equal(count, 1, 'An uncertain failure must not create a project')
  }

  for (const mismatch of [
    { name: 'other' },
    { production_branch: 'other' },
    { subdomain: 'other.pages.dev' },
    { source: { type: 'github' } }
  ]) {
    await assert.rejects(
      ensureProject('asyra-design', {
        accountId: 'a'.repeat(32),
        token: 'test-token',

        request: async () => ({
          ok: true,

          json: async () => ({
            success: true,
            result: { ...result, ...mismatch }
          })
        })
      })
    )
  }
})

test('public readiness tolerates initial propagation but never accepts a stale revision', async () => {
  const sha = 'b'.repeat(40)
  const origin = 'https://design.asyra.dev'
  const seen = []
  let waits = 0
  const responses = [
    { status: 522 },
    { status: 404 },
    {
      status: 200,

      json: async () => ({ app: 'asyra-design', sourceSha: 'a'.repeat(40) })
    },
    {
      status: 200,

      json: async () => ({ app: 'asyra-design', sourceSha: sha })
    }
  ]

  await waitForDeploymentVersion(
    'https://design.asyra.dev',
    'asyra-design',
    sha,
    {
      request: async (url) => {
        seen.push(url)

        return responses.shift()
      },

      pause: async () => {
        waits++
      },

      attempts: 4
    }
  )
  assert.equal(seen.length, 4)
  assert.equal(waits, 3)
  let calls = 0

  await assert.rejects(
    waitForDeploymentVersion(origin, 'asyra-design', sha, {
      request: async () => {
        calls++

        return { status: 522 }
      },

      pause: () => Promise.resolve(),

      attempts: 3
    }),
    /did not become ready/
  )
  assert.equal(calls, 3)
  await assert.rejects(
    waitForDeploymentVersion(origin, 'asyra-design', sha, {
      request: async () => ({
        status: 200,

        json: async () => ({ app: 'other', sourceSha: sha })
      }),

      pause: () => Promise.resolve(),

      attempts: 3
    }),
    /Unexpected deployed App/
  )
})

test('public verification uses the native App policy and rejects a missing security header', async (t) => {
  const { verifyDeployment } = await import('../app-cloudflare.mjs')
  const { parseGlobalHeaders } = await import('../cloudflare-headers.mjs')
  const sha = 'c'.repeat(40)
  const policy = parseGlobalHeaders(
    await readFile(
      new URL('../../apps/asyra-sim/public/_headers', import.meta.url),
      'utf8'
    )
  )
  let omitPolicy = false

  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).origin, 'https://sim.asyra.dev')
    const pathname = new URL(url).pathname

    if (pathname === '/deployment-version.json') {
      return Response.json({ app: 'asyra-sim', sourceSha: sha })
    }

    if (pathname === '/') {
      return new Response('<script src="/assets/app.js"></script>', {
        headers: omitPolicy ? {} : policy
      })
    }

    if (pathname === '/assets/app.js') {
      return new Response('console.log(1)')
    }

    return new Response('Not found', { status: 404 })
  })
  await verifyDeployment('asyra-sim', sha)
  omitPolicy = true
  await assert.rejects(
    verifyDeployment('asyra-sim', sha),
    /x-content-type-options/
  )
})

test('direct project creation stops before POST without matching release guidance', async () => {
  const calls = []

  await assert.rejects(
    ensureProject('asyra-design', {
      root: path.join(import.meta.dirname, 'missing-guidance-fixture'),
      accountId: 'a'.repeat(32),
      token: 'test-token',

      request: async (url, options) => {
        calls.push(options.method ?? 'GET')

        return { status: 404 }
      }
    }),
    /Missing release guidance/
  )
  assert.deepEqual(calls, ['GET'])
})

test('each Pages target stages only its own static files and dispatches its exact build and browser cases', async (t) => {
  const { deploymentApps, runDeploymentVerification } =
    await import('../app-cloudflare.mjs')
  const expected = [
    ['asyra-design', 'Design'],
    ['asyra-fieldscope', 'Asyra FieldScope'],
    ['asyra-sim', 'Sim'],
    ['asyra-bim', 'BIM']
  ]

  assert.deepEqual(
    DEPLOYMENT_APPS.map((app) => app.origin),
    [
      'https://design.asyra.dev',
      'https://fieldscope.asyra.dev',
      'https://sim.asyra.dev',
      'https://asyra-bim.pages.dev'
    ]
  )
  const { readdir } = await import('node:fs/promises')
  const root = await mkdtemp(
    path.resolve(import.meta.dirname, '../../tmp/cloudflare-scope-')
  )

  t.after(() => rm(root, { recursive: true, force: true }))
  for (const target of [...expected.map(([id]) => id), 'all']) {
    const apps = deploymentApps(target)
    const selected = expected.filter(
      ([id]) => target === 'all' || id === target
    )

    assert.deepEqual(
      apps.map(({ id }) => id),
      selected.map(([id]) => id)
    )
    const calls = []

    for (const mode of ['build', 'test']) {
      runDeploymentVerification(mode, target, (command, args) => {
        calls.push([command, ...args])

        return { status: 0 }
      })
    }

    assert.deepEqual(calls[0], ['yarn', 'gen:turbo:check'])
    assert.deepEqual(calls[1], [
      'yarn',
      'turbo',
      'run',
      ...apps.map(({ id }) =>
        id === 'asyra-bim'
          ? '@asyra/asyra-bim#build:asyra-bim'
          : '@asyra/' + id + '#react:build'
      ),
      '--concurrency=2'
    ])
    assert.equal(
      calls.some((call) => call.includes('typecheck')),
      apps.some(({ id }) => id === 'asyra-design')
    )
    const pattern = calls
      .at(-1)
      .find((arg) => arg.startsWith('--test-name-pattern='))
      .split('=')[1]

    assert.equal(
      pattern,
      '^(' + selected.map(([, title]) => title).join('|') + ') production '
    )
    if (target === 'all') {
      continue
    }

    const [app] = apps
    const directory = path.join(root, target)

    await mkdir(path.join(directory, app.output), { recursive: true })
    await writeFile(path.join(directory, app.output, 'index.html'), 'ok')
    await mkdir(path.join(directory, app.root, 'public'), { recursive: true })
    await writeFile(
      path.join(directory, app.root, 'public/_headers'),
      '# Defaults'
    )
    await prepareApps({ root: directory, sha: 'a'.repeat(40), target })
    assert.deepEqual(
      await readdir(path.join(directory, 'tmp/cloudflare-apps')),
      [target]
    )
  }

  for (const target of [
    undefined,
    '',
    'unknown',
    'asyra-framework',
    '../all'
  ]) {
    assert.throws(() => deploymentApps(target), /Unknown deployment/)
  }
})

test('a stale pre-rename marker must never satisfy current FieldScope readiness', async () => {
  const sha = 'd'.repeat(40)
  const versions = [
    {
      app: 'fieldscope',
      sourceSha: 'a65d5be091668f09e9d2fa8bb979c1064d8f9a00'
    },
    { app: 'asyra-fieldscope', sourceSha: sha }
  ]

  await waitForDeploymentVersion(
    'https://fieldscope.asyra.dev',
    'asyra-fieldscope',
    sha,
    {
      request: async () => Response.json(versions.shift()),

      pause: () => Promise.resolve(),

      attempts: 2
    }
  )
  assert.equal(versions.length, 0)
})
