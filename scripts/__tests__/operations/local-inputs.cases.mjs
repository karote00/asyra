import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import fs from 'node:fs'
import { collectLocalInputs } from '../../local-validation-inputs.mjs'
import { browserCandidate } from '../../ci/browser-candidate.mjs'
import { fixture, workspaceFixture } from '../local-validation-fixtures.mjs'
test('local inputs union commit, index, working tree and untracked paths without ignoring staged reversals', (t) => {
  const { root, git, write, base } = fixture(t)

  write('committed.txt', 'committed')
  git('add', 'committed.txt')
  git('commit', '-qm', 'change')
  write('staged.txt', 'staged')
  write('cancelled.txt', 'staged')
  git('add', 'staged.txt', 'cancelled.txt')
  write('cancelled.txt', 'original')
  write('unstaged.txt', 'working')
  git('mv', 'old name.txt', 'new name.txt')
  fs.unlinkSync(path.join(root, 'removed.txt'))
  write('new\nfile.txt', 'untracked')
  write('.env', 'secret not recorded')
  const result = collectLocalInputs({ repositoryRoot: root })

  assert.equal(result.baseRevision, base)
  assert.deepEqual(
    result.changedPaths,
    [
      'cancelled.txt',
      'committed.txt',
      'new\nfile.txt',
      'new name.txt',
      'old name.txt',
      'removed.txt',
      'staged.txt',
      'unstaged.txt'
    ].sort()
  )
  assert.equal(JSON.stringify(result).includes('secret not recorded'), false)
  assert.equal(
    result.files.find(({ path }) => path === 'removed.txt').kind,
    'missing'
  )
  assert.equal(
    result.identity,
    collectLocalInputs({ repositoryRoot: root, base }).identity
  )
})

test('local identity changes for working content and index content even when paths remain identical', (t) => {
  const { root, git, write, base } = fixture(t)

  write('staged.txt', 'one')
  git('add', 'staged.txt')
  write('staged.txt', 'working')
  const first = collectLocalInputs({ repositoryRoot: root, base })

  write('staged.txt', 'two')
  git('add', 'staged.txt')
  write('staged.txt', 'working')
  const second = collectLocalInputs({ repositoryRoot: root, base })

  assert.deepEqual(first.changedPaths, second.changedPaths)
  assert.notEqual(first.identity, second.identity)
  write('staged.txt', 'other working')
  assert.notEqual(
    second.identity,
    collectLocalInputs({ repositoryRoot: root, base }).identity
  )
})

test('invalid base fails and clean checkout has explicit empty inputs', (t) => {
  const { root, base } = fixture(t)

  assert.deepEqual(
    collectLocalInputs({ repositoryRoot: root, base }).changedPaths,
    []
  )
  assert.throws(
    () => collectLocalInputs({ repositoryRoot: root, base: 'missing-ref' }),
    /Git input/
  )
})

test('fingerprinting a symlink does not read its target', (t) => {
  const { root, base } = fixture(t)

  fs.symlinkSync('/nonexistent/private-file', path.join(root, 'linked'))
  const result = collectLocalInputs({ repositoryRoot: root, base })

  assert.equal(result.files[0].kind, 'symlink')
  assert.match(result.files[0].digest, /^[a-f0-9]{64}$/)
})

test('browser inputs follow command, source closure and execution environment across commits', async (t) => {
  const { browserKeys } = await import('../../ci/browser-freshness.mjs')
  const { root, git, write, base } = workspaceFixture(t)

  const update = (file, text) => {
    write(file, text)
    git('add', file)
    git('commit', '-qm', 'Update fixture')
  }

  const commands = ['@fixture/client', '@fixture/helper'].map((id) => ({
    id,
    executable: 'yarn',
    args: ['build'],
    env: {},
    evidence: { type: 'workspace' }
  }))

  const keys = (env = {}) => {
    const inputs = collectLocalInputs({ repositoryRoot: root, base })
    const plan = browserCandidate(root, inputs)

    return browserKeys(plan, commands, root, env)
  }

  const initial = keys()
  const manifestFile = 'packages/example/package.json'
  const manifest = JSON.parse(fs.readFileSync(path.join(root, manifestFile)))

  manifest.scripts['test:ci'] = 'vitest run --coverage'
  update(manifestFile, JSON.stringify(manifest))
  assert.deepEqual(keys(), initial)
  update('apps/client/README.md', 'documentation')
  update('apps/client/src/index.test.ts', 'unit only')
  assert.deepEqual(keys(), initial)
  update('tools/helper/src/index.ts', 'export const changed=1')
  const after = keys()

  assert.equal(after[0], initial[0])
  assert.notEqual(after[1], initial[1])
  update('packages/example/src/index.ts', 'export const upstream=1')
  const shared = keys()

  assert.ok(shared.every((key, i) => key !== after[i]))
  write('apps/client/src/index.ts', 'export const dirty=1')
  const dirty = keys()

  assert.notEqual(dirty[0], shared[0])
  assert.equal(dirty[1], shared[1])
  update('apps/client/src/index.ts', 'export const dirty=1')
  assert.deepEqual(keys(), dirty)
  write('.env', 'PLAYWRIGHT_CHANNEL=chrome')
  assert.notEqual(keys()[0], dirty[0])
  const current = keys()

  assert.notEqual(keys({ PLAYWRIGHT_CHANNEL: 'chrome' })[0], current[0])
  assert.notEqual(keys({ APP_URL: 'http://localhost:1000' })[0], current[0])
  for (const name of ['scripts', 'shared']) {
    fs.mkdirSync(path.join(root, name), { recursive: true })
  }

  update('scripts/outer.mjs', "import './inner.mjs'")
  update('scripts/inner.mjs', "import '../shared/setup.mjs'")
  update('shared/setup.mjs', 'export const value = 1')
  commands[0].args.push('scripts/outer.mjs')
  const nested = keys()

  update('scripts/unused.mjs', 'export const value = 2')
  assert.deepEqual(keys(), nested)
  update('shared/setup.mjs', 'export const value = 3')
  assert.notEqual(keys()[0], nested[0])
  assert.equal(keys()[1], nested[1])
  fs.mkdirSync(path.join(root, 'scripts/ci'), { recursive: true })
  update('scripts/outer.mjs', "import './ci/test-cadence.json'")

  const policy = (tool, proof) =>
    JSON.stringify({
      repository: { ownerOnly: [tool] },
      browser: { 'apps/client': { daily: [proof] } }
    })

  update('scripts/ci/test-cadence.json', policy('one', 'first.spec.ts'))
  const beforeTools = keys()

  update('scripts/ci/test-cadence.json', policy('two', 'first.spec.ts'))
  assert.deepEqual(keys(), beforeTools)
  update('scripts/ci/test-cadence.json', policy('two', 'second.spec.ts'))
  assert.notEqual(keys()[0], beforeTools[0])
  assert.equal(keys()[1], beforeTools[1])

  const relations = (label, proof) =>
    JSON.stringify({
      browser: { 'apps/client': { daily: ['second.spec.ts'] } },
      repository: { ownerOnly: [label] },
      isolatedBrowserProofs: {
        'apps/client': { groups: [{ proofPatterns: [proof] }] }
      }
    })

  update('scripts/ci/test-cadence.json', relations('one', 'first.spec.ts'))
  const beforeContract = keys()

  update('scripts/ci/test-cadence.json', relations('two', 'first.spec.ts'))
  assert.deepEqual(keys(), beforeContract)
  update('scripts/ci/test-cadence.json', relations('two', 'second.spec.ts'))
  assert.notEqual(keys()[0], beforeContract[0])
  assert.equal(keys()[1], beforeContract[1])
  update('apps/client/LICENSE', 'new license')
  const beforeMetadata = keys()

  update('apps/client/LICENSE', 'updated license')
  update('apps/client/vitest.config.ts', 'export default {}')
  assert.deepEqual(keys(), beforeMetadata)
  commands[0].args.push('--different')
  assert.notEqual(keys()[0], current[0])
})

test('static browser proofs follow the build owner and helpers but ignore the overridden live socket', async (t) => {
  const { browserKeys } = await import('../../ci/browser-freshness.mjs')
  const { root, write } = fixture(t)
  const workspaceGraph = [
    {
      name: '@asyra/asyra-design',
      directory: 'apps/asyra-design',
      dependencies: [],
      buildTask: 'react:build'
    }
  ]
  const plan = { relationshipMap: { workspaceGraph } }
  const commands = [
    {
      id: 'e2e-production-design',
      executable: process.execPath,
      args: ['scripts/production-artifact-verification.mjs', 'test'],
      evidence: { type: 'exit' },
      env: { ARTIFACT_APPS: '["asyra-design"]' }
    }
  ]

  const key = (env = {}) => browserKeys(plan, commands, root, env)[0]

  const builder = 'scripts/ci/local-workspace-builds.mjs'
  const helper = 'scripts/ci/verify-outputs.mjs'

  fs.mkdirSync(path.join(root, 'scripts/ci'), { recursive: true })
  write(helper, 'export const version = 1')
  write(builder, "import './verify-outputs.mjs'")
  const initial = key()

  write(helper, 'export const version = 2')
  const updated = key()

  assert.notEqual(initial, updated)
  write(builder, "import './verify-outputs.mjs'\nexport const version = 3")
  assert.notEqual(key(), updated)
  assert.equal(
    key({ VITE_COLLABORATION_WS_URL: 'ws://localhost:4200/collaboration' }),
    key()
  )
  assert.notEqual(key({ VITE_PUBLIC_ASSET_BASE: '/build' }), key())
})
