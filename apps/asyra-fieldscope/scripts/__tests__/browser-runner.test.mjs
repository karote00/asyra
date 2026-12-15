import assert from 'node:assert/strict'
import process from 'node:process'
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { spawnSync } from 'node:child_process'

import { CI_E2E_GROUPS, collectBrowserSpecFiles } from '../e2e-ci-groups.mjs'

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  throw new Error('Browser runner integration requires an explicit non-PR run')
}

const appRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('CI browser temporary sockets fit the Linux path limit after the workspace rename', (t) => {
  const repositoryRoot = path.resolve(appRoot, '../..')
  const parent = path.join(repositoryRoot, 'tmp/browser-runner-tests')

  fs.mkdirSync(parent, { recursive: true })
  const fixture = fs.mkdtempSync(path.join(parent, 'runner-'))

  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }))
  const app = path.join(fixture, 'apps/asyra-fieldscope')

  fs.mkdirSync(path.join(app, 'scripts'), { recursive: true })
  for (const file of ['run-e2e-ci.mjs', 'e2e-ci-groups.mjs']) {
    fs.copyFileSync(
      path.join(appRoot, 'scripts', file),
      path.join(app, 'scripts', file)
    )
  }

  for (const file of CI_E2E_GROUPS.flatMap((group) => group.files)) {
    fs.mkdirSync(path.dirname(path.join(app, file)), { recursive: true })
    fs.writeFileSync(path.join(app, file), '')
  }

  const mock = path.join(fixture, 'node_modules/@playwright/test')

  fs.mkdirSync(mock, { recursive: true })
  fs.writeFileSync(
    path.join(mock, 'package.json'),
    JSON.stringify({ exports: { './cli': './cli.cjs' } })
  )
  fs.writeFileSync(
    path.join(mock, 'cli.cjs'),
    `
    const fs = require('node:fs')
    fs.writeFileSync(process.env.CAPTURE_FILE, JSON.stringify({
      temporary: process.env.TMPDIR, tmp: process.env.TMP, temp: process.env.TEMP
    }))
    fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({
      suites: [], errors: [], stats: { expected: 1, unexpected: 0, skipped: 0 }
    }))
  `
  )
  const capture = path.join(fixture, 'environment.json')
  const result = spawnSync(
    process.execPath,
    [path.join(app, 'scripts/run-e2e-ci.mjs'), 'e2e/locale-state.spec.ts'],
    {
      cwd: app,
      encoding: 'utf8',
      timeout: 10000,
      env: {
        ...process.env,
        CAPTURE_FILE: capture,
        PLAYWRIGHT_JSON_OUTPUT_FILE: path.join(fixture, 'report.json')
      }
    }
  )

  assert.equal(result.status, 0, result.stdout + result.stderr)
  const environment = JSON.parse(fs.readFileSync(capture, 'utf8'))

  assert.equal(environment.temporary, environment.tmp)
  assert.equal(environment.temporary, environment.temp)
  assert.ok(fs.statSync(environment.temporary).isDirectory())
  const relative = path.relative(fixture, environment.temporary)

  assert.ok(!relative.startsWith('..') && !path.isAbsolute(relative))
  const socket = path.posix.join(
    '/ci/workspaces/project/repository',
    relative.split(path.sep).join('/'),
    'com.google.Chrome.XXXXXX/SingletonSocket'
  )

  assert.ok(
    Buffer.byteLength(socket) < 108,
    `Chrome socket exceeds Linux sun_path: ${socket}`
  )
})

test('Asyra FieldScope CI groups cover every browser spec exactly once', () => {
  const assigned = CI_E2E_GROUPS.flatMap((group) => group.files)

  assert.ok(CI_E2E_GROUPS.length > 1)
  assert.ok(CI_E2E_GROUPS.every((group) => group.files.length > 0))
  assert.equal(new Set(assigned).size, assigned.length)
  assert.deepEqual(assigned.toSorted(), collectBrowserSpecFiles(appRoot))
  assert.ok(
    assigned.every((file) => fs.statSync(path.join(appRoot, file)).isFile())
  )
})

test('a browser spec with a custom time limit contains one Playwright case', () => {
  for (const file of collectBrowserSpecFiles(appRoot)) {
    const source = fs.readFileSync(path.join(appRoot, file), 'utf8')

    if (!/test\.setTimeout\s*\(/u.test(source)) {
      continue
    }

    const cases = source.match(/^\s*test\s*\(/gmu) ?? []

    assert.equal(
      cases.length,
      1,
      `${file} has a custom timeout and must contain one test case`
    )
  }
})

test('CI E2E runner does not override each case timeout globally', () => {
  const runner = fs.readFileSync(
    path.join(appRoot, 'scripts/run-e2e-ci.mjs'),
    'utf8'
  )

  assert.doesNotMatch(runner, /--timeout(?:=|\s)/u)
})

test('only the hardware renderer reads pixels for supplementary review images', async () => {
  const original = process.env.WEBGL_RENDERER

  try {
    for (const [renderer, expected] of [
      ['metal', 1],
      ['swiftshader', 0]
    ]) {
      process.env.WEBGL_RENDERER = renderer
      const { captureReviewImage } = await import(
        `../../e2e/renderer-environment.ts?renderer=${renderer}`
      )
      const captured = []
      const surface = { screenshot: (options) => captured.push(options.path) }
      const info = { outputPath: (name) => name }

      await captureReviewImage(surface, info, 'cut.png')
      assert.deepEqual(captured, expected ? ['cut.png'] : [])
    }
  } finally {
    if (original === undefined) {
      delete process.env.WEBGL_RENDERER
    } else {
      process.env.WEBGL_RENDERER = original
    }
  }
})

test('software-rendered browser cases budget pixels and keep desktop CSS layout', () => {
  const config = fs.readFileSync(
    path.join(appRoot, 'playwright.config.ts'),
    'utf8'
  )

  assert.match(
    config,
    /deviceScaleFactor:\s*usesCpuSoftwareRenderer\s*\?\s*0\.25\s*:\s*1/
  )
  assert.match(config, /viewport:\s*\{\s*width:\s*1440,\s*height:\s*1100\s*\}/)
})

test('Software-rendered sources have desktop companion coverage', () => {
  const { browserCadence } = JSON.parse(
    fs.readFileSync(
      path.join(appRoot, '../../scripts/ci-relationships.json'),
      'utf8'
    )
  )

  for (const source of Object.keys(browserCadence.desktopGpuCompanions)) {
    assert.match(
      fs.readFileSync(path.join(appRoot, source), 'utf8'),
      /usesCpuSoftwareRenderer/
    )
  }
})
