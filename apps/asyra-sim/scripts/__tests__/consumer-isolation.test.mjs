import assert from 'node:assert/strict'
import process from 'node:process'
import path from 'node:path'
import test from 'node:test'
import {
  isolatedConsumerCommand,
  consumerSandboxProfile
} from '../consumer-isolation.mjs'

test('the profile excludes every ancestor dependency tree and keeps the consumer tree readable', () => {
  const directory = '/workspace/this "app"/nested/consumer'
  const ancestors = [
    '/workspace/this "app"/nested',
    '/workspace/this "app"',
    '/workspace',
    '/'
  ]
  const rules = consumerSandboxProfile(directory).split('\n')

  assert.deepEqual(rules, [
    '(version 1)',
    '(allow default)',
    ...ancestors.map(
      (parent) =>
        '(deny file-read* (subpath ' +
        JSON.stringify(path.join(parent, 'node_modules')) +
        '))'
    )
  ])
})

test('the command preserves literal arguments and fails closed on unsupported hosts', () => {
  const args = ['--version', 'a b', '$literal']

  const command = () =>
    isolatedConsumerCommand(process.cwd(), process.execPath, args)

  if (process.platform !== 'darwin') {
    assert.throws(command, /verified only on macOS/)

    return
  }

  assert.deepEqual(command(), {
    command: '/usr/bin/sandbox-exec',
    args: [
      '-p',
      consumerSandboxProfile(process.cwd()),
      process.execPath,
      ...args
    ]
  })
})
