import process from 'node:process'
import { casesIn } from './browser-reports.mjs'
import {
  app,
  appFiles,
  root,
  evidenceDirectory,
  fingerprint,
  specificationFiles
} from './verification-files.mjs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { exactFiles } from './modeling-selection.mjs'

export function verifyBrowser(name, files, inspect) {
  if (process.argv.length !== 2) {
    throw new Error('No additional browser selectors are accepted')
  }

  const all = name === 'all-modeling'

  if (all) {
    assert.equal(
      process.env.MODEL_HARDWARE_RENDER,
      '1',
      'Modeling requires native hardware'
    )
  }

  assert.ok(all || (name === 'catalog' && files.length > 0))
  assert.equal(all, typeof inspect === 'function')
  const patterns = exactFiles(files)
  const output = evidenceDirectory(name)

  const inputs = () =>
    fingerprint([
      ...appFiles(),
      ...specificationFiles,
      ...[
        'package.json',
        'tsconfig.json',
        'index.html',
        'app-environment.ts',
        'playwright.config.ts',
        'playwright-display.ts',
        'playwright-selection.ts',
        'vite.build.config.ts',
        'vite.config.ts',
        'scripts/verification-files.mjs',
        'scripts/verify-browser.mjs',
        'scripts/modeling-selection.mjs',
        ...(all ? ['../../scripts/ci/test-cadence.json'] : []),
        'scripts/browser-reports.mjs',
        ...(all
          ? ['scripts/modeling-cases.mjs', 'scripts/run-e2e-modeling.mjs']
          : ['scripts/run-e2e-catalog.mjs']),
        ...fs
          .readdirSync(path.join(app, 'e2e'), { recursive: true })
          .filter(
            (file) =>
              /\.(ts|mjs|png|css)$/.test(file) &&
              (!file.endsWith('.spec.ts') || files.includes('e2e/' + file))
          )
          .map((file) => 'e2e/' + file)
      ].map((file) => path.join(app, file))
    ])

  const revision = inputs()

  function invoke(group, selectors, discovery = false) {
    const res = spawnSync(
      process.execPath,
      [
        path.join(root, 'node_modules/@playwright/test/cli.js'),
        'test',
        ...patterns,
        ...selectors,
        '--reporter=json',
        '--output',
        path.join(output, group),
        ...(discovery ? ['--list'] : [])
      ],
      {
        cwd: app,
        encoding: 'utf8',
        timeout: 330000,
        maxBuffer: 16 * 1024 * 1024
      }
    )

    fs.writeFileSync(path.join(output, group + '.json'), res.stdout ?? '')
    fs.writeFileSync(path.join(output, group + '.log'), res.stderr ?? '')
    assert.equal(res.status, 0, 'Failed ' + group + ' - ' + output)
    const report = JSON.parse(res.stdout)

    return { pid: res.pid, cases: casesIn(report, !discovery), report }
  }

  const discovery = invoke('list', [], true)

  assert.deepEqual(
    new Set(discovery.cases.map((c) => 'e2e/' + c.file)),
    new Set(files)
  )
  if (!all) {
    assert.ok(discovery.cases.length >= 54)
  }

  const runs = all
    ? [
        invoke('modeling', ['--grep-invert', 'zoom-aware']),
        invoke('zoom', ['--grep', 'zoom-aware'])
      ]
    : [invoke('catalog', [])]
  const report = { suites: runs.flatMap((r) => r.report.suites), errors: [] }
  const cases = casesIn(report)

  assert.deepEqual(
    cases.map((c) => c.id).sort(),
    discovery.cases.map((c) => c.id).sort()
  )
  const specs = []

  function visit(suite) {
    specs.push(...(suite.specs ?? []))
    for (const child of suite.suites ?? []) {
      visit(child)
    }
  }

  visit(report)
  inspect?.(specs)

  assert.equal(inputs(), revision, 'Browser inputs changed during verification')
  const evidence = {
    output,
    revision,
    pids: runs.map((r) => r.pid),
    count: cases.length,
    manualVisualReview: 'required separately'
  }

  fs.writeFileSync(
    path.join(output, 'summary.json'),
    JSON.stringify(evidence) + '\n'
  )
  process.stdout.write(JSON.stringify(evidence) + '\n')
}
