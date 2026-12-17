import test from 'node:test'
import {
  validateManifest,
  validateGuidance,
  validateMethods,
  validateNavigation
} from '../knowledge-contract.mjs'
import path from 'node:path'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const root = path.resolve(import.meta.dirname, '../..')

test('shared knowledge is a flat data-only root workspace', () =>
  validateManifest(root))

test('shared advice has provenance, practical guidance and resolvable composition', () =>
  validateGuidance(root))

test('architectural methods stay portable and contain no App execution contract', () =>
  validateMethods(root))

test('architectural navigation does not eagerly compose descendants', () =>
  validateNavigation(root))
test('knowledge admission rejects undeclared files and missing workspace registration', (t) => {
  const base = path.join(root, 'tmp')

  fs.mkdirSync(base, { recursive: true })
  const scratch = fs.mkdtempSync(path.join(base, 'knowledge-contract-'))

  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }))
  fs.cpSync(
    path.join(root, 'domain-knowledge'),
    path.join(scratch, 'domain-knowledge'),
    { recursive: true }
  )
  const manifest = path.join(scratch, 'package.json')

  fs.writeFileSync(manifest, JSON.stringify({ workspaces: [] }))
  assert.throws(() => validateManifest(scratch), assert.AssertionError)
  fs.writeFileSync(
    manifest,
    JSON.stringify({ workspaces: ['domain-knowledge'] })
  )
  validateManifest(scratch)
  fs.writeFileSync(
    path.join(scratch, 'domain-knowledge', 'unregistered.md'),
    ''
  )
  assert.throws(() => validateManifest(scratch), assert.AssertionError)
})
