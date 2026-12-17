import process from 'node:process'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  app,
  appFiles,
  root,
  evidenceDirectory,
  fingerprint,
  specificationFiles
} from './verification-files.mjs'
import { inspectFramework } from './framework-cases.mjs'

export function runUnits(name, minimum, select, dependencies = []) {
  if (process.argv.length !== 2) {
    throw new Error('The verification group owns its selection')
  }

  const output = evidenceDirectory(name)

  const files = () =>
    fs
      .readdirSync(path.join(app, 'src'), { recursive: true })
      .filter((file) => /\/__tests__\/[^/]+\.test\.ts$/.test(file))
      .map((file) => 'src/' + file)
      .filter(select)
      .sort()

  const selected = files()

  assert.ok(selected.length)

  const sources = () =>
    fingerprint([
      ...appFiles(),
      ...specificationFiles,
      ...dependencies,
      ...[
        ...files(),
        'package.json',
        'tsconfig.json',
        'vitest.config.ts',
        'scripts/verification-files.mjs',
        'scripts/framework-cases.mjs',
        'scripts/source-verification.mjs',
        'scripts/verify-' + (name === 'catalog' ? 'creation' : name) + '.mjs'
      ].map((file) => path.join(app, file))
    ])

  const revision = sources()
  const reportPath = path.join(output, 'unit.json')
  const result = spawnSync(
    process.execPath,
    [
      path.join(root, 'node_modules/vitest/vitest.mjs'),
      'run',
      '--no-file-parallelism',
      ...selected,
      '--reporter=json',
      '--outputFile',
      reportPath
    ],
    { cwd: app, encoding: 'utf8', timeout: 60000, maxBuffer: 8 * 1024 * 1024 }
  )

  fs.writeFileSync(
    path.join(output, 'unit.log'),
    (result.stdout ?? '') + (result.stderr ?? '')
  )
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  const evidence = inspectFramework(
    { name, files: selected, directory: 'apps/asyra-bim', minimum },
    report,
    result.status,
    root
  )
  const passed = evidence.passed && revision === sources()
  const summary = { ...evidence, passed, revision, output, pid: result.pid }

  fs.writeFileSync(
    path.join(output, 'summary.json'),
    JSON.stringify(summary) + '\n'
  )
  process.stdout.write(JSON.stringify(summary) + '\n')
  process.exitCode = passed ? 0 : 1
}
