import test from 'node:test'
import { planRevision } from '../ci/revision-impact.cjs'
import assert from 'node:assert/strict'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'
const workspaces = readWorkspaceManifests(process.cwd())
const whiteboard =
  'apps/asyra-whiteboard/src/init/__tests__/environment.test.ts'

const classify = (paths) => classifyChanges(paths, workspaces, workspaces)

// The same PR can have identical path selections and different file contents.
test('10. Cross-push reuse - only independent successful owners leave the worker matrix', async () => {
  const { workspaceDispatch, workspaceProof } =
    await import('../ci/workspace-reuse.cjs')
  const { digestSelection } = await import('../ci/validation-parity.cjs')
  const plan = classify(['apps/asyra-design/vite.config.ts', whiteboard])
  const rows = plan.workspaceMatrix
  const identity = {
    repository: 'test/project',
    run: '21',
    attempt: '1',
    head: 'c'.repeat(40),
    integration: 'd'.repeat(40),
    base: 'a'.repeat(40)
  }
  const prior = {
    ...identity,
    run: '20',
    head: 'b'.repeat(40),
    integration: 'e'.repeat(40)
  }
  const scope = { ...plan, identity }
  const before = { ...scope, identity: prior }
  const results = rows.map((row) => ({
    workspace: row.name,
    environment: 'image',
    status: 'success'
  }))
  const proof = workspaceProof(before, results, null, 'image')
  const history = {
    identity: prior,
    environment: 'image',
    selection: Object.fromEntries(
      rows.map((row) => [row.directory, digestSelection(row)])
    ),
    workspaces: proof,
    changes: ['scripts/__tests__/workflow-cli.test.cjs']
  }

  const dispatch = (patch = {}) =>
    workspaceDispatch({
      ...scope,
      checkHistory: planRevision(scope, { ...history, ...patch })
    })

  const { separateTypes, invalidatedOwners } =
    await import('../ci/workspace-reuse.cjs')
  const map = plan.relationshipMap
  const graph = new Map(map.workspaceGraph.map((w) => [w.name, w]))

  for (const owner of graph.values()) {
    if (owner.contentOnly || !owner.directory.includes('/')) {
      continue
    }

    const depends = (name, path = new Set()) => {
      if (name === owner.name) {
        return true
      }

      if (path.has(name)) {
        return false
      }

      path.add(name)

      return graph
        .get(name)
        .dependencies.some((parent) => depends(parent, path))
    }

    const consumers = [...graph.keys()].filter((name) => depends(name))
    const product = owner.directory + '/src/component.ts'
    const testFile = owner.directory + '/src/__tests__/owner.test.ts'

    assert.deepEqual(
      invalidatedOwners(map, [product]),
      new Set(consumers),
      product
    )
    assert.deepEqual(
      invalidatedOwners(map, [testFile]),
      new Set([owner.name]),
      testFile
    )
  }

  for (const executionPlan of [
    { ...map.executionPlan, localOnly: true },
    { ...map.executionPlan, cadence: 'weekly' }
  ]) {
    const isolated = { ...scope, relationshipMap: { ...map, executionPlan } }

    assert.deepEqual(
      workspaceDispatch({
        ...isolated,
        checkHistory: planRevision(isolated, history)
      }).reused,
      []
    )
  }

  const website = [...graph.values()].find(
    (w) => w.directory === 'apps/asyra-framework-site'
  ).name

  assert.deepEqual(
    invalidatedOwners(map, ['docs/public/generated/source-map.json']),
    new Set([website])
  )
  assert.deepEqual(
    invalidatedOwners(map, ['docs/public/reference/support-release.md']),
    new Set([website])
  )
  assert.ok(invalidatedOwners(map, ['packages/core/src/index.ts']).has(website))
  assert.ok(
    invalidatedOwners(map, ['docs/ai/framework/ARCHITECTURE.md']).has(website)
  )
  assert.ok(
    !invalidatedOwners(map, ['docs/ai/workflows/example.md']).has(website)
  )
  const unit = { directory: 'packages/utils', testSelection: { mode: 'full' } }

  assert.ok(
    separateTypes(unit, ['packages/utils/src/__tests__/number.test.ts'])
  )
  assert.ok(
    !separateTypes(unit, [
      'packages/utils/src/__tests__/session-cancel-policies.test.ts'
    ])
  )
  assert.ok(!separateTypes(unit, ['packages/utils/src/index.ts']))
  const all = rows.map((w) => w.name)

  assert.ok(all.length >= 2)
  assert.deepEqual(workspaceDispatch(scope).map.workspaceMatrix, rows)
  assert.deepEqual(dispatch().reused, all)
  assert.deepEqual(dispatch().map.workspaceMatrix, [])
  assert.deepEqual(dispatch({ environment: 'changed' }).reused, [])
  assert.deepEqual(dispatch({ selection: {} }).reused, [])
  assert.deepEqual(dispatch({ workspaces: undefined }).reused, [])
  for (const file of [
    'yarn.lock',
    'package.json',
    'scripts/run-workspace-checks.mjs',
    '.github/workflows/main.yml',
    'turbo.json',
    'scripts/ci/test-cadence.json'
  ]) {
    assert.deepEqual(dispatch({ changes: [file] }).reused, [], file)
  }

  const consumed = dispatch({
    changes: ['docs/ai/apps/asyra-design/specs/design-preparation.md']
  })

  assert.deepEqual(
    consumed.map.workspaceMatrix.map((w) => w.directory),
    ['apps/asyra-design']
  )
  assert.deepEqual(
    dispatch({
      changes: [
        'apps/asyra-design/__tests__/current-feature-contracts.test.mjs'
      ]
    }).map.workspaceMatrix.map((w) => w.directory),
    ['apps/asyra-design']
  )
  assert.deepEqual(
    dispatch({
      changes: ['apps/asyra-design/src/index.ts']
    }).map.workspaceMatrix.map((w) => w.directory),
    ['apps/asyra-design', 'sdk/design']
  )
  const { runtime } = await import('../ci/check-reuse.cjs')
  const image = { ImageVersion: '24', ImageOS: 'linux' }

  assert.notEqual(
    runtime(image),
    runtime({ ...image, VITE_COLLABORATION_WS_URL: 'ws://localhost:3001' })
  )
  const touched = dispatch({ changes: [whiteboard] }).map.workspaceMatrix

  assert.deepEqual(
    touched.map((w) => w.directory),
    ['apps/asyra-whiteboard']
  )
  assert.ok(
    !dispatch({ changes: ['packages/core/src/index.ts'] }).reused.length
  )
  assert.deepEqual(
    dispatch({ changes: ['docs/ai/workflows/example.md'] }).reused,
    all
  )
  assert.deepEqual(
    dispatch({ identity: { ...prior, base: identity.head } }).reused,
    []
  )
  assert.deepEqual(
    dispatch({ identity: { ...prior, run: identity.run } }).reused,
    []
  )
})

test('10. Cross-push reuse - an incremental receipt proves the changed tests and retains required routing', async () => {
  const { decideReuse } = await import('../ci/check-reuse.cjs')
  const { routingFiles, requiredCases } =
    await import('../ci/routing-contract.cjs')
  const changed = 'scripts/__tests__/workflow-cli.test.cjs'
  const tests = [
    changed,
    ...routingFiles,
    'scripts/__tests__/workflow-producers.test.cjs'
  ]
  const selection = { mode: 'files', inputs: [], tests }
  const result = {
    ...selection,
    status: 'passed',
    executedTests: tests,
    routingCases: requiredCases
  }

  const decide = (changes, patch = {}) =>
    decideReuse(
      'repositoryScripts',
      selection,
      { selection, result, environment: 'image', changes, ...patch },
      'image'
    )

  assert.equal(decide([]).kind, 'reuse')
  // Without a verified comparison the fallback cannot invent a test subset.
  assert.equal(decide([changed]).kind, 'fresh')
  assert.equal(
    decide([changed, 'scripts/ci/validation-history.cjs']).kind,
    'fresh'
  )
  assert.equal(
    decide([changed], { result: { ...result, executedTests: [] } }).kind,
    'fresh'
  )
  assert.equal(decide([changed], { environment: 'other' }).kind, 'fresh')
  assert.equal(
    decide([changed], { result: { ...result, routingCases: [] } }).kind,
    'fresh'
  )
})
