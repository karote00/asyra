import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

test('probe catches actual permission denials even when the test itself passes', async () => {
  const wrapped = (...args) => execFileSync(...args)

  assert.throws(
    () =>
      wrapped(
        process.execPath,
        ['-e', 'process.stdout.write("unexpected child")'],
        { stdio: 'inherit' }
      ),
    { code: 'ERR_ACCESS_DENIED' }
  )
  assert.throws(() => readFileSync('package.json'), {
    code: 'ERR_ACCESS_DENIED'
  })
  await assert.rejects(() => readFile('package.json'), {
    code: 'ERR_ACCESS_DENIED'
  })
})
