import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { fixtureCommands } from '../../ci/operations/fixture-commands.mjs'

for (const [key, count] of [
  ['consumer', 3],
  ['subsequent', 5],
  ['cross-version', 3]
]) {
  const dir = 'fixtures/app-update-text-' + key
  const files = fs
    .readdirSync(dir + '/src/__tests__')
    .map((name) => dir + '/src/__tests__/' + name)
  const manifest = JSON.parse(fs.readFileSync(dir + '/package.json', 'utf8'))

  test(
    'standalone fixture - ' +
      key +
      ' - exactly one compiler and no sibling install',
    () => {
      const calls = fixtureCommands({ key, manifest, files })
      const yarn = calls.filter((call) => call.command === 'yarn')

      assert.deepEqual(
        yarn.map((c) => c.args.slice(0, 2)),
        Array(5).fill(['--cwd', dir])
      )
      assert.deepEqual(
        yarn.map((c) => c.args.slice(2, 4)),
        [
          ['install', '--immutable'],
          ['exec', 'vitest'],
          ['exec', 'tsc'],
          ['exec', 'eslint'],
          ['exec', 'vite']
        ]
      )
      const testArgs = yarn[1].args

      assert.equal(testArgs.filter((v) => v.endsWith('.test.ts')).length, count)
      assert.ok(
        testArgs.includes('--testTimeout=0') &&
          testArgs.includes('--hookTimeout=0')
      )
      assert.equal(calls.filter((c) => c.command === 'tar').length, 1)
      assert.ok(calls.every((c) => !c.args.includes('&&')))
      assert.deepEqual(
        calls.at(-1).args.slice(-2),
        key === 'consumer'
          ? ['vite', 'build']
          : [
              dir +
                '/tools/' +
                (key === 'subsequent'
                  ? 'test-artifacts.py'
                  : 'test-delivery.py')
            ]
      )
    }
  )

  test('refuses to decompose drifted or empty fixture - ' + key, () => {
    for (const scripts of [
      { ...manifest.scripts, build: 'tsc && vite build && vitest' },
      { ...manifest.scripts, postinstall: 'vitest' }
    ]) {
      assert.throws(() =>
        fixtureCommands({ key, manifest: { ...manifest, scripts }, files })
      )
    }

    assert.throws(() => fixtureCommands({ key, manifest, files: [] }))
    assert.throws(() => fixtureCommands({ key: '../foreign', manifest, files }))
  })
}
