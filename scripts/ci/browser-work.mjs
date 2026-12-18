import fs from 'node:fs'
import path from 'node:path'
import { hash, identityKeys } from './browser-results.cjs'
import { localBuildPlan } from './local-workspace-builds.mjs'
import assert from 'node:assert/strict'
import { browserConsumers } from './browser-inputs.mjs'
import { validObservation, validSelection } from './browser-policy.cjs'
import { isDigest } from './planning/identity.mjs'

function empty(selection) {
  return (
    selection?.mode === 'not-selected' &&
    Array.isArray(selection.inputs) &&
    !selection.inputs.length
  )
}

export function browserWork(entry) {
  const { directory, e2eSelection: selection, testSelection: consumer } = entry

  if (entry.lintSelection) {
    assert.ok(empty(entry.lintSelection))
  }

  if (!empty(consumer)) {
    assert.ok(
      browserConsumers.has(directory) &&
        entry.testTask === 'test:e2e:consumer' &&
        consumer.mode === 'full' &&
        Array.isArray(consumer.inputs) &&
        !consumer.inputs.length &&
        empty(selection),
      'Invalid SDK consumer'
    )

    return { kind: 'consumer' }
  }

  if (empty(selection)) {
    return { kind: 'build' }
  }

  assert.ok(
    entry.e2eTask === 'test:e2e:ci' &&
      validSelection(selection.mode, selection.inputs, 'local', directory),
    'Invalid workspace browser selection'
  )

  return { kind: 'playwright', files: selection.inputs }
}

export function verifyBrowserWork(entry, result, scope, builds) {
  const work = browserWork(entry)

  assert.ok(
    isDigest(scope) && builds.includes(entry.name + '#' + entry.buildTask)
  )
  const observation = result.observation

  assert.ok(
    validObservation(entry, observation),
    'Incomplete browser observations'
  )
  assert.deepEqual(
    result,
    {
      version: 1,
      name: entry.name,
      work,
      scope,
      builds,
      ...(observation ? { observation } : {})
    },
    'Unexpected workspace result'
  )
}

export function browserScope(env) {
  assert.ok(
    !['pull_request', 'pull_request_target', 'merge_group'].includes(
      process.env.GITHUB_EVENT_NAME
    )
  )
  const scope = JSON.parse(fs.readFileSync(env.CI_SCOPE_EVIDENCE_FILE, 'utf8'))
  const { identity, relationshipMap: map, relationshipMapDigest: stamp } = scope
  const directory = path.dirname(env.CI_SCOPE_EVIDENCE_FILE)

  assert.equal(scope.version, 3)
  assert.equal(identity.repository, 'local')
  assert.equal(identity.run, path.basename(directory))
  assert.equal(map.executionPlan.localOnly, true)
  for (const key of identityKeys) {
    assert.ok(
      identity[key] && identity[key] === env['CI_SCOPE_' + key.toUpperCase()]
    )
  }

  assert.equal(hash(JSON.stringify(map)), stamp)
  assert.equal(env.CI_RELATIONSHIP_MAP_DIGEST, stamp)
  const entry = JSON.parse(env.CI_WORKSPACE_MATRIX_ITEM)

  assert.deepEqual(
    map.workspaceMatrix.filter((item) => item.name === entry.name),
    [entry]
  )
  assert.match(entry.artifactId, /^[a-f0-9]{16}$/)
  assert.match(entry.name, /^(?:@[\w-]+\/)?[\w-]+$/)
  assert.match(entry.directory, /^(?:apps|experiments|sdk)\/[\w-]+$/)
  const owners = JSON.parse(env.CI_LOCAL_BUILD_OWNERS)

  assert.ok(owners.includes(entry.name))
  const builds = localBuildPlan(map.workspaceGraph, owners).tasks
  const folder = path.join(directory, 'workspaces')

  assert.equal(env.WORKSPACE_CHECK_RESULTS_DIRECTORY, folder)
  const file = path.join(folder, entry.artifactId + '.json')

  return {
    scope,
    entry,
    owners,
    directory,
    builds,
    stamp,
    file,
    work: browserWork(entry)
  }
}
