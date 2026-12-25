import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { publicApiEntries, checkApiIndex } from '../public-api-sources.mjs'
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
)

test('public API inventories use source exports regardless of dependency build state', (context) => {
  const temporaryRoot = path.join(repositoryRoot, 'tmp')

  fs.mkdirSync(temporaryRoot, { recursive: true })
  const fixtureRoot = fs.mkdtempSync(path.join(temporaryRoot, 'public-api-'))

  context.after(() => fs.rmSync(fixtureRoot, { recursive: true, force: true }))

  const write = (relativePath, source) => {
    const destination = path.join(fixtureRoot, relativePath)

    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.writeFileSync(destination, source)
  }

  const packages = ['consumer', 'provider'].map((directory) => ({
    directory,
    name: `@fixture/${directory}`,
    manifestPath: `packages/${directory}/package.json`,
    publicEntries: ['.', './contracts']
  }))

  for (const record of packages) {
    write(
      record.manifestPath,
      JSON.stringify({
        name: record.name,
        type: 'module',
        exports: {
          '.': { types: './dist/index.d.ts' },
          './contracts': { types: './dist/contracts.d.ts' }
        }
      })
    )
  }

  write(
    'packages/provider/src/index.ts',
    `export class Provider {
      current = true
      private secret() {}
      protected inherited() {}
      nested = { api: { register: () => () => {} } }
      parent?: Provider
      #private = 0
    }
    export const service = new Provider()
    export const acquire = () => service
    export type Only = Provider
    export type { Provider as Shape }
    export { service as instance }`
  )
  write(
    'packages/provider/src/contracts.ts',
    'export interface Contract { current: boolean }'
  )
  write(
    'packages/consumer/src/index.ts',
    "export { Provider, acquire, instance, service, Shape, Only } from '@fixture/provider'"
  )
  write(
    'packages/consumer/src/contracts.ts',
    "export * from '@fixture/provider/contracts'"
  )
  const installed = 'node_modules/@fixture/provider/'

  write(
    installed + 'package.json',
    JSON.stringify({
      name: '@fixture/provider',
      exports: {
        '.': { types: './dist/index.d.ts' },
        './contracts': { types: './dist/contracts.d.ts' }
      }
    })
  )
  const expected = [
    {
      members: ['current', 'nested', 'parent'],
      path: '.',
      symbols: ['Only', 'Provider', 'Shape', 'acquire', 'instance', 'service'],
      typeOnly: ['Only', 'Shape'],
      calls: [
        'acquire',
        'acquire().nested.api.register',
        'instance.nested.api.register',
        'new Provider().nested.api.register',
        'service.nested.api.register'
      ]
    },
    {
      members: ['current'],
      path: './contracts',
      symbols: ['Contract'],
      typeOnly: ['Contract'],
      calls: []
    }
  ]

  for (const state of ['missing', 'stale', 'current']) {
    if (state !== 'missing') {
      const member = state === 'stale' ? 'outdated' : 'current'

      write(
        installed + 'dist/index.d.ts',
        `export declare class Provider { ${member}: boolean }`
      )
      write(
        installed + 'dist/contracts.d.ts',
        `export interface Contract { ${member}: boolean }`
      )
    }

    const entries = publicApiEntries({
      packageReference: { packages },
      repositoryRoot: fixtureRoot
    })

    assert.deepEqual(entries.get('@fixture/consumer'), expected, state)
    assert.deepEqual(entries.get('@fixture/provider'), expected, state)
  }
})

test('the checked API index matches every public source entry', async () => {
  const index = await checkApiIndex({ repositoryRoot })

  const root = (name) =>
    index.packages
      .find((p) => p.name === name)
      .entries.find((e) => e.path === '.')

  const input = root('@asyra/input-system')

  assert.ok(input.calls.includes('default.shortcuts.api.registerShortcuts'))
  assert.ok(
    !input.calls.some(
      (p) => p.includes('bindToolInput') || p.includes('browserListeners')
    )
  )
  assert.ok(!input.members.includes('heldKeyboardKeys'))
  const core = root('@asyra/core')

  assert.ok(core.calls.includes('default.setFeatureInteractionEnabled'))
  assert.ok(core.calls.includes('default.startHistoryGroup'))
  assert.ok(core.calls.includes('default.subscribeToRegistrationChanges'))
  assert.ok(core.calls.includes('default.runTransaction'))
  assert.ok(!core.calls.includes('defineFeature'))
  assert.ok(
    root('@asyra/reactive-events').calls.includes('subscribeToEventBatches')
  )
  for (const owner of index.packages) {
    for (const entry of owner.entries) {
      assert.deepEqual(entry.calls, [...new Set(entry.calls)].sort())
      assert.ok(entry.typeOnly.every((name) => entry.symbols.includes(name)))
    }
  }
})
