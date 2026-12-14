import assert from 'node:assert/strict'
import process from 'node:process'
import { Buffer } from 'node:buffer'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'

import {
  CI_E2E_GROUPS,
  collectBrowserSpecFiles,
  mergePlaywrightReports
} from '../e2e-ci-groups.mjs'

const appRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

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

test('merged CI report retains every group suite, failure and timing result', () => {
  const merged = mergePlaywrightReports([
    {
      group: 'first',
      exitCode: 0,
      report: {
        suites: [{ title: 'first.spec.ts', specs: [] }],
        errors: [],
        stats: {
          expected: 2,
          skipped: 1,
          unexpected: 0,
          flaky: 0,
          duration: 8000
        }
      }
    },
    {
      group: 'second',
      exitCode: 1,
      report: {
        suites: [{ title: 'second.spec.ts', specs: [] }],
        errors: [{ message: 'assertion failed' }],
        stats: {
          expected: 0,
          skipped: 0,
          unexpected: 1,
          flaky: 0,
          duration: 10000
        }
      }
    }
  ])

  assert.equal(merged.suites.length, 2)
  assert.equal(merged.errors.length, 1)
  assert.deepEqual(merged.stats, {
    startTime: null,
    duration: 18000,
    expected: 2,
    skipped: 1,
    unexpected: 1,
    flaky: 0
  })
  assert.deepEqual(merged.ci.groups, [
    { group: 'first', exitCode: 0 },
    { group: 'second', exitCode: 1 }
  ])
})

test('selected browser specs stay in their owned group and reject missing paths', async () => {
  const { selectBrowserGroups } = await import('../e2e-ci-groups.mjs')
  const selected = selectBrowserGroups(['e2e/camera-flight.spec.ts'])

  assert.deepEqual(selected, [
    { name: 'camera-interaction', files: ['e2e/camera-flight.spec.ts'] }
  ])
  assert.throws(() => selectBrowserGroups(['e2e/missing.spec.ts']), /Unknown/)
  assert.throws(
    () =>
      selectBrowserGroups([
        'e2e/camera-flight.spec.ts',
        'e2e/camera-flight.spec.ts'
      ]),
    /Duplicate/
  )
})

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

let listing

function listHarvest() {
  if (!listing) {
    const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !key.startsWith('PLAYWRIGHT_JSON_OUTPUT')
      )
    )

    env.APP_URL = 'http://localhost:5000'
    const result = spawnSync(
      process.execPath,
      [
        cli,
        'test',
        '--config',
        'playwright.config.ts',
        '--list',
        '--reporter=json',
        ...CI_E2E_GROUPS.filter((group) => group.shards).flatMap(
          (group) => group.files
        )
      ],
      { cwd: appRoot, encoding: 'utf8', env }
    )

    assert.equal(result.status, 0, result.stderr)
    listing = JSON.parse(result.stdout)
  }

  return listing
}

test('the isolated harvest report must contain all current browser criteria from this run', async () => {
  const { verifiedHarvestRun, harvestShards, harvestShardArgs } =
    await import('../e2e-ci-groups.mjs')
  const group = CI_E2E_GROUPS.find((item) => item.name === 'continuous-harvest')
  const inventory = listHarvest()
  const titles = inventory.suites
    .find((item) => 'e2e/' + item.file === group.files[0])
    .specs.map((item) => item.title)
  const identity = { sha: 'a'.repeat(40), run: '25', attempt: '1' }

  assert.deepEqual(harvestShards, [1, 2])
  assert.throws(() => harvestShardArgs(3))
  const reports = harvestShards.map((shard) => {
    const args = harvestShardArgs(shard)

    assert.ok(args.includes('--fully-parallel'))
    assert.ok(args.includes('--workers=1'))
    assert.ok(args.includes('--shard=' + shard + '/2'))
    const size = Math.ceil(titles.length / harvestShards.length)
    const cases = titles.slice((shard - 1) * size, shard * size)
    const report = mergePlaywrightReports([
      {
        group: group.name,
        exitCode: 0,
        report: {
          errors: [],
          stats: { expected: cases.length },
          suites: [
            {
              file: 'continuous-harvest.spec.ts',
              specs: cases.map((title) => ({
                title,
                ok: true,
                tests: [{ status: 'expected', results: [{ status: 'passed' }] }]
              }))
            }
          ]
        }
      }
    ])

    report.ci.source = identity
    report.ci.shard = shard

    return report
  })

  const run = verifiedHarvestRun(group, reports, identity, inventory)

  assert.equal(run.report.stats.expected, titles.length)
  assert.deepEqual(
    run.report.suites.flatMap((s) => s.specs.map((c) => c.title)),
    titles
  )
  assert.throws(() =>
    verifiedHarvestRun(group, reports.slice(0, 1), identity, inventory)
  )
  assert.throws(() =>
    verifiedHarvestRun(group, reports.toReversed(), identity, inventory)
  )
  for (const invalidate of [
    (r) => {
      r.suites[0].specs[0].title = titles.at(-1)
    },
    (r) => {
      r.ci.source.sha = 'b'.repeat(40)
    },
    (r) => {
      r.ci.source.attempt = '2'
    },
    (r) => {
      delete r.ci.source.run
    },
    (r) => {
      r.errors.push({ message: 'interrupted' })
    },
    (r) => {
      r.suites[0].specs.pop()
    },
    (r) => {
      r.suites[0].specs[0].title = titles[1]
    },
    (r) => {
      r.suites[0].specs[0].tests[0].results[0].status = 'skipped'
    },
    (r) => {
      r.suites[0].file = 'whole-robot.spec.ts'
    },
    (r) => {
      r.ci.groups[0].exitCode = 1
    },
    (r) => {
      r.stats.unexpected = 1
    }
  ]) {
    const invalid = globalThis.structuredClone(reports)

    invalidate(invalid[0])
    assert.throws(() => verifiedHarvestRun(group, invalid, identity, inventory))
  }
})

test('the isolated robot worker requires the entire robot file set and its own report', async () => {
  const { selectBrowserGroups, verifiedHarvestRun } =
    await import('../e2e-ci-groups.mjs')
  const group = CI_E2E_GROUPS.find((g) => g.name === 'robot-workspace')

  assert.deepEqual(selectBrowserGroups([], 'robot'), [group])
  assert.deepEqual(
    selectBrowserGroups([], '1').map((g) => g.name),
    ['continuous-harvest']
  )
  assert.throws(() => selectBrowserGroups([], 'other'))
  assert.throws(() => selectBrowserGroups(['e2e/arm-bench.spec.ts'], 'robot'))
  const source = { sha: 'a'.repeat(40), run: '20', attempt: '1' }
  const inventory = listHarvest()
  const suites = group.files.map((file) => {
    const titles = inventory.suites
      .find((item) => 'e2e/' + item.file === file)
      .specs.map((item) => item.title)

    return {
      file: file.slice(4),
      specs: titles.map((title) => ({
        title,
        ok: true,
        tests: [{ status: 'expected', results: [{ status: 'passed' }] }]
      }))
    }
  })
  const report = mergePlaywrightReports([
    {
      group: group.name,
      exitCode: 0,
      report: { suites, errors: [], stats: { expected: 18 } }
    }
  ])

  report.ci.source = source
  report.ci.shard = 'robot'
  assert.equal(
    verifiedHarvestRun(group, [report], source, inventory).report.stats
      .expected,
    18
  )
  report.ci.shard = 1
  assert.throws(() => verifiedHarvestRun(group, [report], source, inventory))
  report.ci.shard = 'robot'
  suites.pop()
  report.suites.pop()
  report.stats.expected--
  assert.throws(() => verifiedHarvestRun(group, [report], source, inventory))
})
