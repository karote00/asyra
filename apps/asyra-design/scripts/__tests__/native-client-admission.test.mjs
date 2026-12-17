import assert from 'node:assert/strict'
import process from 'node:process'
import { resolve } from 'node:path'
import test from 'node:test'
import { resolveNativeTestExecutable } from '../native-client-admission.mjs'

test('an unconfigured native provider has no executable', () => {
  assert.equal(resolveNativeTestExecutable({}), undefined)
  assert.equal(
    resolveNativeTestExecutable({ NATIVE_DELIVERY_CODEX: '  ' }),
    undefined
  )
})

test('native admission rejects relative, missing and incompatible executables', () => {
  for (const [value, message] of [
    ['relative', /explicit absolute path/],
    [resolve(import.meta.dirname, 'absent-native-client'), /unavailable/],
    [process.execPath, /version mismatch/]
  ]) {
    assert.throws(
      () => resolveNativeTestExecutable({ NATIVE_DELIVERY_CODEX: value }),
      message
    )
  }
})
