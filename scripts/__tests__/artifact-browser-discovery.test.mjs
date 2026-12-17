import './artifact-commands.cases.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { URL } from 'node:url'
import { expectedArtifactCases } from '../production-artifact-verification.mjs'

const browserSource = readFileSync(
  new URL('./production-artifacts.browser.test.mjs', import.meta.url),
  'utf8'
)
const titles = [...browserSource.matchAll(/test\(\s*'([^']+)'/g)].map(
  (match) => match[1]
)

test('production artifact browser tests use runner Chrome in every environment', () => {
  assert.match(browserSource, /channel:\s*'chrome'/)
  assert.doesNotMatch(browserSource, /process\.env\.CI\s*\?/)
})

test('every real artifact case has one registered verification owner', () => {
  const owners = {
    BIM: 'asyra-bim',
    Sim: 'asyra-sim',
    Design: 'asyra-design',
    Website: 'asyra-framework',
    'Asyra FieldScope': 'asyra-fieldscope'
  }

  const coveredOwners = new Set()
  const counts = expectedArtifactCases(Object.values(owners))

  for (const title of titles) {
    const owner = Object.entries(owners).find(([label]) =>
      title.startsWith(`${label} production `)
    )?.[1]

    assert.ok(owner, 'Every browser case must have an explicit selection owner')
    const label = title.split(' production ')[0]

    counts.set(label, counts.get(label) - 1)
    coveredOwners.add(owner)
  }

  assert.deepEqual([...coveredOwners].sort(), Object.values(owners).sort())
  assert.ok([...counts.values()].every((count) => count === 0))
})
