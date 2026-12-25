import { execFileSync, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { URL } from 'node:url'
import { designArgs } from '../ci/browser-evidence.mjs'
if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  throw new Error('PRs cannot execute Playwright discovery')
}

test('Design discovery matches literal parentheses in the full Playwright title', () => {
  const file = 'e2e/context-menu.spec.ts'
  const title = 'Group Context Menu (macos) opens'
  const [flag, pattern] = designArgs(
    [file],
    [{ id: 'menu', file, title, project: 'chromium' }]
  )

  assert.equal(flag, '--grep')
  const filter = new RegExp(pattern)
  const prefix = 'chromium context-menu.spec.ts '

  assert.ok(filter.test(prefix + title))
  assert.ok(!filter.test(prefix + 'Group Context Menu macos opens'))
  assert.ok(!filter.test(prefix + title + ' again'))
})

test('hosted browser discovery separates mutually exclusive analytics and narrow viewport cases', () => {
  const site = 'apps/asyra-framework-site'
  const starter = 'apps/starter-app'

  const discover = (directory, file, env = {}) => {
    const cli = createRequire(
      new URL('../../' + directory + '/package.json', import.meta.url)
    ).resolve('@playwright/test/cli')
    const child = spawnSync(
      process.execPath,
      [cli, 'test', '--list', '--reporter=json', file],
      {
        cwd: directory,
        env: {
          ...process.env,
          PLAYWRIGHT_JSON_OUTPUT_FILE: '',
          PLAYWRIGHT_JSON_OUTPUT_NAME: '',
          PLAYWRIGHT_JSON_OUTPUT_DIR: '',
          ...env
        },
        encoding: 'utf8',
        timeout: 30000
      }
    )

    assert.equal(child.status, 0, child.stderr + child.stdout.slice(0, 250))
    const report = JSON.parse(child.stdout)

    assert.deepEqual(report.errors, [])

    return report.suites
      .flatMap((s) => s.specs)
      .flatMap((s) => s.tests.map((t) => [s.title, t.projectName]))
  }

  const analytics = 'site-interaction-analytics.spec.ts'
  const disabled = discover(site, analytics, {
    GOOGLE_SERVICES_TEST_ENABLED: '0'
  })
  const enabled = discover(site, analytics, {
    GOOGLE_SERVICES_TEST_ENABLED: '1'
  })
  const touch = discover(starter, 'starter-app.spec.ts').filter(([title]) =>
    title.startsWith('touch drag')
  )

  assert.deepEqual(disabled, [
    ['unconfigured deployments have no interaction collector', 'chromium']
  ])
  assert.equal(enabled.length, 4)
  assert.ok(enabled.every(([title]) => !title.includes('unconfigured')))
  assert.deepEqual(
    touch.map(([, project]) => project),
    ['narrow']
  )
})

test('Design discovery matches literal title punctuation without admitting a different case', () => {
  const file = 'e2e/menu.spec.ts'
  const title = 'Menu (desktop) opens [item] + details?'
  const [, pattern] = designArgs(
    [file],
    [{ file, id: 'menu', project: 'chromium', title }]
  )
  const filter = new RegExp(pattern)

  assert.match('chromium menu.spec.ts ' + title, filter)
  assert.doesNotMatch(
    'chromium menu.spec.ts Menu desktop opens [item] + details?',
    filter
  )
  assert.doesNotMatch('chromium menu.spec.ts ' + title + ' extra', filter)
})

test('Design collaboration discovers only scheduled cases unless a recording or experiment is explicitly requested', () => {
  const directory = 'apps/asyra-design'
  const cli = createRequire(
    new URL('../../' + directory + '/package.json', import.meta.url)
  ).resolve('@playwright/test/cli')

  const discover = (enabled) => {
    const child = spawnSync(
      process.execPath,
      [
        cli,
        'test',
        '--list',
        '--config',
        'playwright.collaboration.config.ts',
        '--reporter=json'
      ],
      {
        cwd: directory,
        encoding: 'utf8',
        timeout: 30000,
        env: {
          ...process.env,
          PLAYWRIGHT_JSON_OUTPUT_NAME: '',
          PLAYWRIGHT_JSON_OUTPUT_FILE: '',
          RUN_HIGH_DETAIL_UNDO_REPRO: '0',
          RUN_HIGH_DETAIL_AI_CRDT: enabled,
          RUN_AI_CRDT_VIDEO: '0'
        }
      }
    )

    assert.equal(child.status, 0, child.stderr + child.stdout.slice(0, 270))
    const report = JSON.parse(child.stdout)

    assert.deepEqual(report.errors, [])

    return report.suites.map((s) => s.file).sort()
  }

  assert.deepEqual(discover('0'), ['collaboration.spec.ts'])
  assert.deepEqual(discover('1'), [
    'collaboration-ai-agent-video.spec.ts',
    'collaboration.spec.ts'
  ])
})

test('isolated browser ports reject malformed values before opening a server', () => {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')

  for (const [app, config, file, key] of [
    [
      'asyra-whiteboard',
      'playwright.config.ts',
      'performance',
      'E2E_WHITEBOARD_PORT'
    ],
    ['asyra-bim', 'playwright.ci.config.ts', 'move-preview', 'E2E_BIM_PORT']
  ]) {
    const spec = 'e2e/' + file + '.spec.ts'
    const child = spawnSync(
      process.execPath,
      [cli, 'test', '--list', '--reporter=json', '--config', config, spec],
      {
        cwd: 'apps/' + app,
        encoding: 'utf8',
        env: {
          ...process.env,
          CI_SCOPE_REPOSITORY: 'local',
          APP_URL: 'http://127.0.0.1:5298',
          BIM_BROWSER_FILES: JSON.stringify([spec]),
          [key]: '1234broken'
        }
      }
    )

    assert.notEqual(child.status, 0, key)
    assert.ok(child.stderr.includes(key), child.stderr.slice(0, 300))
  }
})

test('Whiteboard discovers browser performance cases without a case deadline', () => {
  const app = 'apps/asyra-whiteboard'
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
  const output = execFileSync(
    process.execPath,
    [cli, 'test', 'performance.spec.ts', '--list', '--reporter=json'],
    {
      cwd: app,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', APP_URL: 'http://127.0.0.1:5198' }
    }
  )
  const { config, suites } = JSON.parse(output)

  assert.ok(suites.length > 0)
  assert.ok(config.projects.length > 0)
  for (const project of config.projects) {
    assert.equal(project.timeout, 0)
  }
})

test('Whiteboard ships the same Playwright configuration and performance cases', () => {
  const app = 'apps/asyra-whiteboard'
  const template = 'create-app/asyra-whiteboard/template'

  for (const file of ['playwright.config.ts', 'e2e/performance.spec.ts']) {
    assert.deepEqual(
      readFileSync(join(template, file)),
      readFileSync(join(app, file))
    )
  }
})

test('Design ships the explicit document database configuration', () => {
  const file = 'e2e/vite-document-database.config.ts'

  assert.deepEqual(
    readFileSync(join('create-app/asyra-design/template', file)),
    readFileSync(join('apps/asyra-design', file))
  )
})
