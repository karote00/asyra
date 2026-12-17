import process from 'node:process'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const root = resolve(import.meta.dirname, '../../../..')
const app = resolve(root, 'apps/asyra-design')

const runNative = (t, executable) => {
  const folder = resolve(root, 'tmp/native-client-admission')

  mkdirSync(folder, { recursive: true })
  const temp = mkdtempSync(resolve(folder, 'vitest-'))
  const output = resolve(temp, 'results.json')

  t.after(() => rmSync(temp, { force: true, recursive: true }))

  const env = { ...process.env }

  // Vite loads unset values from the developer's .env during startup.
  env.NATIVE_DELIVERY_CODEX = executable ?? ''

  const result = spawnSync(
    process.execPath,
    [
      resolve(root, 'node_modules/vitest/vitest.mjs'),
      'run',
      '--environment',
      'node',
      'server/__tests__/native-provider-handoff.integration.test.ts',
      '-t',
      'observes exact instructions.*undefined',
      '--reporter=json',
      '--outputFile=' + output
    ],
    {
      cwd: app,
      env,
      encoding: 'utf8',
      timeout: 90000,
      maxBuffer: 4 * 1024 * 1024
    }
  )

  assert.ifError(result.error)

  return { ...result, report: JSON.parse(readFileSync(output, 'utf8')) }
}

test('unconfigured native cases are reported skipped by the real test entry', (t) => {
  const result = runNative(t)

  assert.equal(result.status, 0, result.stderr)
  const { report } = result
  const cases = report.testResults.flatMap((file) => file.assertionResults)
  const selected = cases.find(
    (item) =>
      item.title ===
      'observes exact instructions and executable restrictions at the native model boundary - undefined'
  )

  assert.ok(selected, 'native case must remain visible in the report')
  assert.equal(selected.status, 'skipped')
  assert.equal(report.numPassedTests, 0)
})

for (const [name, executable, message] of [
  [
    'missing',
    resolve(root, 'tmp/no-such-native-executable'),
    'Native test executable is unavailable'
  ],
  ['wrong version', process.execPath, 'Native test executable version mismatch']
]) {
  test(`explicit ${name} native executable fails admission at the real test entry`, (t) => {
    const result = runNative(t, executable)

    assert.notEqual(result.status, 0)
    assert.match(
      result.report.testResults.map((file) => file.message).join('\n'),
      new RegExp(message)
    )
  })
}
