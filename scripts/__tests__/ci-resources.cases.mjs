import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import yaml from 'js-yaml'
import {
  classifyChanges,
  readWorkspaceManifests,
  workflowScheduling
} from '../ci-scope.mjs'
import { assess, identity } from './workflow-fixtures.cjs'

const manifests = readWorkspaceManifests(process.cwd())

const plan = (files, cadence = 'change') =>
  classifyChanges(
    files,
    manifests,
    manifests,
    new Map(),
    new Map(),
    undefined,
    undefined,
    { cadence }
  )

const pen = 'apps/asyra-design/src/features/pen-tool/feature.ts'
const jobs = yaml.load(
  fs.readFileSync('.github/workflows/main.yml', 'utf8')
).jobs

const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')

test('empty tool preparation skips the runner only when every guard and archive is unselected', () => {
  const p = plan(['.gitignore'])

  assert.equal(p.relationshipMap.checkToolsRequired, false)
  assert.equal(workflowScheduling(p).checkInstall, 'none')
  assert.match(jobs['dependency-validation'].if, /check_install/)
  const scope = { ...p, identity, version: 2 }
  const skipped = {
    validate: 'skipped',
    workspaceValidation: 'skipped',
    selectedCheckResults: null
  }

  assert.equal(assess([], skipped, scope).status, 'passed')
  assert.notEqual(
    assess([], { ...skipped, validate: 'success' }, scope).status,
    'passed'
  )
  assert.notEqual(
    assess([], { ...skipped, selectedCheckResults: {} }, scope).status,
    'passed'
  )
  const changed = { ...plan(['scripts/ci-scope.mjs']), identity, version: 2 }

  assert.equal(changed.relationshipMap.checkToolsRequired, true)
  changed.relationshipMap.checkToolsRequired = false
  changed.relationshipMapDigest = digest(changed.relationshipMap)
  assert.notEqual(assess([], skipped, changed).status, 'passed')
})
test('checkout and dependency installation follow the selected consumers', () => {
  const schedule = workflowScheduling(plan([pen]))

  assert.equal(schedule.workspaceMatrix[0].checkout, 'source')
  assert.equal(schedule.workspaceInstall, 'focus')
  assert.match(
    jobs['workspace-validation'].steps.find((s) =>
      s.uses?.startsWith('actions/checkout@')
    ).with['sparse-checkout'],
    /matrix.workspace.checkout/
  )
  const ordinary = workflowScheduling(plan(['apps/asyra-bim/src/main.tsx']))

  assert.equal(ordinary.workspaceMatrix[0].checkout, 'lean')
  const office = workflowScheduling(plan(['apps/asyra-office/src/main.tsx']))

  assert.equal(office.workspaceMatrix[0].checkout, 'complete')
  for (const cadence of ['daily', 'weekly', 'full']) {
    const scheduled = workflowScheduling(plan([], cadence))

    assert.equal(scheduled.workspaceInstall, 'project')
    assert.ok(scheduled.workspaceMatrix.every((w) => w.checkout === 'complete'))
    assert.equal(scheduled.workspaceBuilds.length, 0)
  }

  assert.equal(
    workflowScheduling(plan(['.yarnrc.yml'])).workspaceInstall,
    'project'
  )
})
test('a PR dependency closure builds each shared prerequisite once without packaging tests', () => {
  const scope = plan([pen, 'apps/asyra-bim/src/main.tsx'])
  const s = workflowScheduling(scope)

  assert.equal(s.workspaceBuilds.length, 21)
  assert.equal(new Set(s.workspaceBuilds).size, s.workspaceBuilds.length)
  assert.ok(s.workspaceBuilds.includes('@asyra/asyra-design'))
  assert.ok(!s.workspaceBuilds.includes('@asyra/design'))
  assert.deepEqual(
    workflowScheduling(
      plan(['apps/asyra-design/__tests__/test-entrypoints.test.mjs'])
    ).workspaceBuilds,
    []
  )
  assert.ok(jobs['workspace-builds'])
  assert.ok(jobs['workspace-validation'].needs.includes('workspace-builds'))
})

test('shared builds bind bytes, complete output sets, graph, commit and attempt', async (t) => {
  const { buildPlan, packOutputs, restoreOutputs, buildArguments } =
    await import('../ci/workspace-builds.mjs')
  const scope = {
    ...plan([pen, 'apps/asyra-bim/src/main.tsx']),
    identity,
    version: 2
  }
  const tasks = JSON.parse(fs.readFileSync('turbo.json')).tasks
  const approved = buildPlan(scope, tasks)
  const sdk = scope.workspaceMatrix.find((w) => w.directory === 'sdk/design')
  const design = scope.workspaceMatrix.find(
    (w) => w.directory === 'apps/asyra-design'
  )

  assert.deepEqual(buildArguments(approved, design), [])
  assert.ok(buildArguments(approved, sdk).includes('--only'))
  assert.ok(!buildArguments(null, sdk).includes('--only'))
  const parent = path.join(process.cwd(), 'tmp/workspace-build-fixtures')

  fs.mkdirSync(parent, { recursive: true })
  const root = fs.mkdtempSync(path.join(parent, 'case-'))

  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const source = path.join(root, 'source')
  const target = path.join(root, 'target')

  for (const { directory } of approved.owners) {
    fs.mkdirSync(path.join(source, directory, 'dist', 'lib'), {
      recursive: true
    })
    fs.mkdirSync(path.join(target, directory), { recursive: true })
    fs.writeFileSync(
      path.join(source, directory, 'dist', 'lib', 'data'),
      directory
    )
  }

  const payload = packOutputs(approved, source)
  const hash = createHash('sha256').update(payload).digest('hex')

  const { restorePrerequisites, completeBuilds } =
    await import('../ci/workspace-builds.mjs')
  const inherited = {
    identity: approved.identity,
    relationshipMapDigest: approved.relationshipMapDigest,
    environment: 'node',
    digest: hash,
    owners: approved.owners.map((w) => w.name)
  }
  const subset = approved.owners.filter((w) => !tasks[w.task].dependsOn.length)
  const fresh = {
    ...approved,
    identity: { ...identity, run: '204' },
    owners: subset
  }
  const sandbox = path.join(root, 'inherited')

  for (const w of approved.owners) {
    fs.mkdirSync(path.join(sandbox, w.directory), { recursive: true })
  }

  fs.writeFileSync(path.join(sandbox, 'turbo.json'), JSON.stringify({ tasks }))

  const inherit = (record = inherited, bytes = payload) =>
    restorePrerequisites(fresh, record, bytes, sandbox, 'node')

  assert.deepEqual(inherit(inherited, payload.subarray(2)), [])
  assert.deepEqual(inherit({ ...inherited, environment: 'other' }), [])
  assert.deepEqual(
    inherit({ ...inherited, identity: { ...identity, attempt: '5' } }),
    []
  )
  const restored = inherit()

  assert.equal(restored.length, subset.length)
  for (const w of approved.owners) {
    assert.equal(
      fs.existsSync(path.join(sandbox, w.directory, 'dist')),
      restored.includes(w.name)
    )
  }

  const calls = []

  completeBuilds(fresh, sandbox, restored, () =>
    assert.fail('Repeated a restored build')
  )
  completeBuilds(
    { ...approved, identity: fresh.identity },
    sandbox,
    restored,
    (_cmd, args) => {
      assert.ok(args.includes('--only'))
      for (const task of args.filter((a) => a.includes('#'))) {
        assert.ok(
          tasks[task].dependsOn.every(
            (parent) =>
              calls.includes(parent) || subset.some((w) => w.task === parent)
          )
        )
        const owner = approved.owners.find((w) => w.task === task)

        assert.ok(!restored.includes(owner.name))
        const folder = path.join(sandbox, owner.directory, 'dist')

        fs.mkdirSync(folder)
        fs.writeFileSync(path.join(folder, 'result'), task)
        calls.push(task)
      }
    }
  )
  assert.equal(new Set(calls).size, approved.owners.length - subset.length)
  assert.equal(calls.length, new Set(calls).size)

  const restore = (plan, buffer = payload) =>
    restoreOutputs(plan, buffer, hash, target)

  assert.throws(() => restore(approved, payload.subarray(2)), /digest/)
  for (const field of ['attempt', 'run', 'integration']) {
    const stale = buildPlan(
      { ...scope, identity: { ...identity, [field]: 'other' } },
      tasks
    )

    assert.throws(() => restore(stale), /identity/)
  }

  assert.throws(
    () => restore({ ...approved, owners: approved.owners.slice(1) }),
    /identity/
  )
  assert.throws(
    () => restore({ ...approved, relationshipMapDigest: 'other' }),
    /identity/
  )
  const first = approved.owners[0]

  fs.unlinkSync(path.join(source, first.directory, 'dist/lib/data'))
  assert.throws(() => packOutputs(approved, source), /Empty/)
  assert.throws(
    () =>
      buildPlan(scope, {
        ...tasks,
        [first.task]: { outputs: ['dist/**'], dependsOn: ['wrong'] }
      }),
    /graph/
  )
  restore(approved)
  for (const { directory } of approved.owners) {
    assert.equal(
      fs.readFileSync(path.join(target, directory, 'dist/lib/data'), 'utf8'),
      directory
    )
  }

  assert.throws(() => restore(approved), /exist/i)
})

test('a single build chain with one test owner stays in one worker and keeps both receipts', async () => {
  const { buildPlan, prepareBuilds } =
    await import('../ci/workspace-builds.mjs')
  const scope = plan([pen])
  const sdk = scope.workspaceMatrix.find((w) => w.directory === 'sdk/design')

  assert.throws(
    () =>
      prepareBuilds(
        { ...scope, identity },
        '',
        path.join(process.cwd(), 'tmp', 'unavailable'),
        sdk,
        false
      ),
    /combined build selection/
  )
  const scheduled = workflowScheduling(scope)

  assert.deepEqual(scheduled.workspaceBuilds, [])
  assert.equal(scheduled.workspaceMatrix.length, 1)
  assert.equal(scheduled.workspaceMatrix[0].name, '@asyra/design')
  assert.equal(scheduled.workspaceMatrix[0].combined, true)
  assert.equal(scope.workspaceMatrix.length, 2)
  const compiled = buildPlan(
    scope,
    JSON.parse(fs.readFileSync('turbo.json')).tasks
  )

  assert.equal(compiled.combined, '@asyra/design')
  assert.equal(compiled.owners.length, 22)
  assert.deepEqual(
    compiled.owners
      .map((w) => w.name)
      .filter((n) => scope.workspaceMatrix.some((w) => w.name === n))
      .sort(),
    scope.workspaceMatrix.map((w) => w.name).sort()
  )
  assert.ok(
    jobs['workspace-validation'].steps.some((s) =>
      s.with?.path?.includes('matrix.workspace.multiple')
    )
  )
})

test('the full PR workspace graph builds the exact Turbo task union once without scheduling test tasks', async (t) => {
  const { buildPlan, buildPrerequisites, buildArguments } =
    await import('../ci/workspace-builds.mjs')
  const scope = plan(['tsconfig.json'])
  const tasks = JSON.parse(fs.readFileSync('turbo.json')).tasks
  const scheduled = workflowScheduling(scope)
  const compiled = buildPlan(scope, tasks)
  const roots = scope.workspaceMatrix.map((w) => w.name + '#' + w.buildTask)
  const expected = new Set()

  function include(task) {
    if (expected.has(task)) {
      return
    }

    expected.add(task)
    for (const parent of tasks[task].dependsOn ?? []) {
      include(parent)
    }
  }

  roots.forEach(include)
  const parent = path.join(process.cwd(), 'tmp/workspace-build-fixtures')

  fs.mkdirSync(parent, { recursive: true })
  const root = fs.mkdtempSync(path.join(parent, 'graph-'))

  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const owner of compiled.owners) {
    fs.mkdirSync(path.join(root, owner.directory), { recursive: true })
  }

  let calls = 0
  const actual = []

  buildPrerequisites(compiled, root, (runner, args) => {
    assert.equal(runner, 'yarn')
    assert.deepEqual(args.slice(0, 2), ['turbo', 'run'])
    assert.equal(args.at(-1), '--concurrency=2')
    calls++
    actual.push(...args.slice(2, -1))
    for (const owner of compiled.owners) {
      const dir = path.join(root, owner.directory, 'dist')

      fs.mkdirSync(dir)
      fs.writeFileSync(path.join(dir, 'index.js'), owner.task)
    }
  })
  assert.equal(calls, 1)
  assert.deepEqual(
    scheduled.workspaceBuilds,
    compiled.owners.map((w) => w.name)
  )
  for (const w of scope.workspaceMatrix) {
    const args = buildArguments(compiled, w)

    if (args.length) {
      assert.deepEqual(args, [
        'turbo',
        'run',
        w.buildTask,
        '--filter=' + w.name,
        '--concurrency=2',
        '--only'
      ])
      actual.push(w.name + '#' + w.buildTask)
    }
  }

  assert.deepEqual(actual.sort(), [...expected].sort())
  assert.throws(
    () => buildPrerequisites(compiled, root, () => calls++),
    /already exist/
  )
  assert.equal(calls, 1)
})

test('independent owners and metadata changes keep explicit install and checkout boundaries', () => {
  const independent = workflowScheduling(plan(['apps/asyra-bim/src/main.tsx']))

  assert.equal(independent.workspaceMatrix.length, 1)
  assert.deepEqual(independent.workspaceBuilds, [])
  for (const file of [
    'package.json',
    'yarn.lock',
    'apps/asyra-design/package.json',
    '.yarn/patches/change.patch'
  ]) {
    assert.equal(
      workflowScheduling(plan([file])).workspaceInstall,
      'project',
      file
    )
  }

  const app = plan(['apps/asyra-office/src/main.tsx'])

  assert.equal(workflowScheduling(app).workspaceMatrix[0].checkout, 'complete')
  const workflow = yaml.load(
    fs.readFileSync('.github/workflows/main.yml', 'utf8')
  )

  assert.ok(workflow.env.LEAN_CHECKOUT.startsWith(workflow.env.SOURCE_CHECKOUT))
  assert.match(
    workflow.env.LEAN_CHECKOUT,
    /!\/apps\/asyra-design\/samples\/crdt-7076\//
  )
  assert.doesNotMatch(workflow.env.SOURCE_CHECKOUT, /samples|fixtures/)
  for (const job of [jobs['workspace-builds'], jobs['workspace-validation']]) {
    const focus = job.steps.find((s) =>
      s.run?.includes('yarn workspaces focus')
    )

    assert.match(focus.if, /workspace_install == 'focus'/)
    assert.equal(focus.env.YARN_ENABLE_IMMUTABLE_INSTALLS, 'true')
    assert.match(
      job.steps.find((s) => s.run === 'yarn install --immutable').if,
      /workspace_install != 'focus'/
    )
  }
})

test('index and generator inputs prove the graph without executing builds or product checks', () => {
  for (const file of [
    'scripts/gen-turbo.js',
    'scripts/workspace-catalog.mjs',
    'scripts/workspace-index.mjs',
    'scripts/workspace-map/index.html',
    'scripts/workspace-map/map.css',
    'scripts/workspace-map/map.js',
    'scripts/workspace-map/diagram.js',
    'scripts/workspace-map/overview.js',
    'scripts/workspace-map/products.js',
    'scripts/workspace-map/profiles.json',
    'docs/workspace-map.html'
  ]) {
    const scope = plan([file])

    assert.deepEqual(scope.unknownPaths, [], file)
    assert.equal(scope.workspaceMatrix.length, 0, file)
    const { repositoryScripts, turboValidation } = scope.executionPlan.checks

    assert.ok(
      repositoryScripts.tests?.includes(
        'scripts/__tests__/workspace-map.test.mjs'
      ),
      file
    )
    assert.equal(
      repositoryScripts.tests.some((test) => test.includes('workspace-build-')),
      false,
      file
    )
    if (file.includes('workspace-map') || file.includes('workspace-index')) {
      assert.equal(workflowScheduling(scope).checkInstall, 'tools', file)
      assert.equal(turboValidation.mode, 'not-selected', file)
    } else {
      assert.equal(turboValidation.mode, 'full', file)
      assert.ok(
        repositoryScripts.tests.includes(
          'scripts/__tests__/workspace-graph.test.mjs'
        )
      )
    }
  }
})

test('a root shortcut is checked without treating it as an input to product builds', () => {
  const headRoot = JSON.parse(fs.readFileSync('package.json'))
  const baseRoot = structuredClone(headRoot)

  baseRoot.scripts['react:build'] = 'turbo run react:build'
  delete baseRoot.scripts['build:sdk:design']
  const result = classifyChanges(
    ['package.json'],
    manifests,
    manifests,
    new Map(),
    new Map(),
    undefined,
    undefined,
    { inputChanges: { baseRoot, headRoot } }
  )

  assert.deepEqual(result.unknownPaths, [])
  assert.equal(result.workspaceMatrix.length, 0)
  const guards = result.executionPlan.checks

  assert.equal(guards.turboValidation.mode, 'full')
  assert.ok(
    guards.repositoryScripts.tests.includes(
      'scripts/__tests__/workspace-graph.test.mjs'
    )
  )
  assert.equal(workflowScheduling(result).workspaceInstall, 'focus')
})

test('a changed test command alone keeps focused installs but dependency edits invalidate them', () => {
  const file = 'apps/asyra-design/package.json'
  const base = structuredClone(manifests)
  const manifest = base.get('@asyra/asyra-design').manifest

  manifest.scripts['test:dom'] += ' --reporter=verbose'

  const schedule = () =>
    workflowScheduling(classifyChanges([file], manifests, base))

  assert.equal(schedule().workspaceInstall, 'focus')
  manifest.dependencies['new-package'] = '*'
  assert.equal(schedule().workspaceInstall, 'project')
})

test('start long-running checks first without dropping or duplicating owners', () => {
  const scope = plan(['tsconfig.json'])
  const jobs = workflowScheduling(scope).workspaceMatrix

  assert.deepEqual(
    jobs.slice(0, 2).map((w) => w.directory),
    ['apps/asyra-design', 'apps/asyra-sim']
  )
  assert.equal(jobs.length, 4)
  assert.deepEqual(
    jobs.flatMap((w) => w.members).sort(),
    scope.workspaceMatrix.map((w) => w.name).sort()
  )
})

test('checking a profile does not require authorization for a Turbo graph change', async () => {
  const { validateExecutionPlan } = await import('../run-ci-checks.mjs')
  const { productProfiles } = JSON.parse(
    fs.readFileSync('scripts/ci-relationships.json')
  ).repositoryScriptGroups

  for (const file of productProfiles.patterns) {
    const { executionPlan } = plan([file])

    validateExecutionPlan(executionPlan)
    const { turboValidation, repositoryScripts } = executionPlan.checks

    assert.equal(turboValidation.mode, 'not-selected', file)
    assert.ok(
      repositoryScripts.tests.includes(
        'scripts/__tests__/workspace-map.test.mjs'
      ),
      file
    )
    assert.ok(
      !repositoryScripts.tests.includes(
        'scripts/__tests__/workspace-graph.test.mjs'
      ),
      file
    )
  }
})

test('PR workers share checkout and installation without changing individual receipts', async () => {
  const { resolveWorkspaceGroup } = await import('../ci/workspace-entry.mjs')
  const scope = plan(['tsconfig.json'])
  const matrix = workflowScheduling(scope).workspaceMatrix
  const evidence = {
    ...scope,
    version: 2,
    identity,
    relationshipMapDigest: digest(scope.relationshipMap)
  }
  const byName = new Map(scope.workspaceMatrix.map((w) => [w.name, w]))
  const resource = (
    await import('../ci/workspace-resources.cjs')
  ).workspaceResources(scope.relationshipMap)
  const worker = jobs['workspace-validation']

  assert.ok(byName.size > worker.strategy['max-parallel'])
  assert.equal(matrix.length, worker.strategy['max-parallel'])
  const focus = worker.steps.find((step) =>
    step.run?.includes('yarn workspaces focus')
  )

  assert.equal(
    focus.env.WORKSPACE_NAMES,
    "${{ join(matrix.workspace.members, ' ') }}"
  )
  const actual = []

  for (const selected of matrix) {
    const modes = selected.members.map((name) => resource.checkout(name))

    assert.equal(
      selected.checkout,
      ['complete', 'source', 'lean'].find((mode) => modes.includes(mode))
    )
    assert.equal(selected.multiple, selected.members.length > 1)
    const entries = resolveWorkspaceGroup(
      selected,
      evidence,
      identity,
      evidence.relationshipMapDigest
    )

    assert.deepEqual(
      entries,
      selected.members.map((name) => byName.get(name))
    )
    actual.push(...entries.map((w) => w.name))
  }

  assert.deepEqual(actual.sort(), [...byName.keys()].sort())
  const group = matrix.find((row) => row.multiple)
  const other = matrix.find((row) => row !== group)

  for (const mutation of [
    { members: group.members.slice(1) },
    { members: [...group.members, group.name] },
    { members: [group.name, other.name] },
    { members: [...group.members].reverse() },
    { multiple: false },
    { combined: true },
    { checkout: 'unknown' },
    { artifactId: other.artifactId }
  ]) {
    assert.throws(
      () =>
        resolveWorkspaceGroup(
          { ...group, ...mutation },
          evidence,
          identity,
          evidence.relationshipMapDigest
        ),
      /workspace/i
    )
  }

  for (const cadence of ['daily', 'weekly']) {
    const scheduled = plan([], cadence)
    const rows = workflowScheduling(scheduled).workspaceMatrix

    assert.equal(rows.length, scheduled.workspaceMatrix.length)
    assert.ok(
      rows.every(
        (row) => !row.multiple && !row.combined && row.members[0] === row.name
      )
    )
  }
})

test('independent producers never run another source command and collect exactly one result per selected owner', async () => {
  const scope = plan([
    'eslint.config.js',
    'scripts/ci-scope.mjs',
    'scripts/ci/authored-files.mjs'
  ])
  const matrix = workflowScheduling(scope).sourceChecks

  assert.deepEqual(matrix.map((x) => x.id).sort(), [
    'lint',
    'naming',
    'repository-tests'
  ])
  assert.equal(jobs['source-checks'].name, '${{ matrix.check.id }}')
  assert.equal(jobs['source-checks'].strategy['fail-fast'], false)
  assert.ok(jobs['dependency-validation'])
  const { validationCheckCommands, readValidationPlan } =
    await import('../validation-checks.mjs')
  const commands = validationCheckCommands(
    readValidationPlan(scope),
    'tmp/test',
    process.cwd(),
    identity
  )

  for (const { id, name } of matrix) {
    const cmd = commands.find((x) => x.id === id)

    assert.deepEqual(cmd.args, ['scripts/run-ci-checks.mjs', name])
    assert.equal(cmd.evidence.name, name)
  }

  assert.deepEqual(
    commands.filter((c) => c.evidence.type === 'source-check').map((c) => c.id),
    matrix.map((c) => c.id)
  )
  const { collectChecks } = await import('../ci/check-receipts.cjs')
  const { checkResultsFor } = await import('./workflow-fixtures.cjs')
  const evidence = { ...scope, identity, version: 2 }
  const all = checkResultsFor(evidence)
  const reports = matrix.map(({ name }) => ({
    ...all,
    checks: { [name]: { ...all.checks[name], durationMs: 9 } }
  }))

  const collect = (r) => collectChecks(evidence, identity, r)

  assert.equal(Object.keys(collect(reports).checks).length, 3)
  for (const bad of [
    [],
    reports.slice(1),
    [...reports, reports[0]],
    [all],
    [
      { ...reports[0], identity: { ...identity, attempt: '999' } },
      ...reports.slice(1)
    ]
  ]) {
    assert.throws(() => collect(bad))
  }
})

test('push reuse requires verified predecessor, current environment and complete owner evidence', async () => {
  const { decideReuse } = await import('../ci/check-reuse.cjs')
  const selection = {
    mode: 'full',
    inputs: [],
    reason: 'lint-policy-or-scheduled'
  }
  const prior = {
    run: '52',
    attempt: '1',
    head: 'a'.repeat(40),
    changes: [],
    environment: 'image-a',
    result: {
      status: 'passed',
      mode: 'full',
      inputs: [],
      executedFiles: ['.']
    },
    selection
  }

  const decide = (updates = {}, name = 'lint') =>
    decideReuse(name, selection, { ...prior, ...updates }, 'image-a')

  assert.equal(decide().kind, 'reuse')
  assert.equal(decide({ changes: ['docs/ai/workflows/note.md'] }).kind, 'reuse')
  const changed = 'apps/asyra-design/src/init/example.ts'

  assert.deepEqual(decide({ changes: [changed] }), {
    kind: 'incremental',
    files: [changed]
  })
  for (const file of [
    'eslint.config.js',
    'fixtures/consumer/eslint.config.js',
    'scripts/eslint-readability.mjs',
    'scripts/ci/test-cadence.json',
    'yarn.lock',
    '.prettierrc',
    'apps/demo/tsconfig.json',
    'package.json',
    'scripts/run-ci-checks.mjs',
    '.github/workflows/main.yml'
  ]) {
    assert.equal(decide({ changes: [changed, file] }).kind, 'fresh', file)
  }

  for (const updates of [
    { environment: 'image-b' },
    { selection: { ...selection, inputs: ['other.ts'] } },
    { result: { ...prior.result, status: 'failed' } },
    { result: { ...prior.result, executedFiles: [] } },
    { changes: null }
  ]) {
    assert.equal(decide(updates).kind, 'fresh')
  }

  assert.equal(decide({}, 'securityAudit').kind, 'fresh')
})
test('incremental lint requires actual delta coverage and rejects mismatched history and unexpected execution', async () => {
  const { executeCheck } = await import('../run-ci-checks.mjs')
  const { validReceipt } = await import('../ci/check-receipts.cjs')
  const { runtime, checkHistoryDigest, guardProof } =
    await import('../ci/check-reuse.cjs')
  const { checkResultsFor } = await import('./workflow-fixtures.cjs')
  const evidence = {
    ...plan([
      'eslint.config.js',
      'scripts/ci-scope.mjs',
      'scripts/ci/authored-files.mjs',
      'yarn.lock'
    ]),
    identity,
    version: 2
  }
  const current = evidence.executionPlan
  const environment = runtime({ ImageVersion: 'test', ImageOS: 'linux' })
  const file = 'scripts/__tests__/ci-scope.test.mjs'
  const prior = checkResultsFor(evidence).checks
  const changes = [file]

  for (const result of Object.values(prior)) {
    result.environment = environment
  }

  const checks = current.checks
  const history = {
    identity: { ...identity, run: '139', head: 'd'.repeat(40) },
    checks: prior,
    changes,
    selection: Object.fromEntries(
      Object.entries(checks).map(([k, v]) => [k, digest(v)])
    ),
    guards: {}
  }

  const { planRevision } = await import('../ci/revision-impact.cjs')

  history.environment = environment

  const prepare = () => {
    evidence.checkHistory = planRevision(evidence, history)
  }

  prepare()
  const calls = []
  const runners = {
    identity,
    relationshipMapDigest: evidence.relationshipMapDigest,

    lint: (selection) => {
      calls.push(selection)

      return {
        status: 'passed',
        executedFiles: selection.inputs,
        excludedFiles: []
      }
    }
  }

  const run = () =>
    executeCheck(current, 'lint', runners, evidence, environment)

  const report = await run()

  assert.ok(validReceipt(evidence, identity, report, 'lint'))
  assert.equal(report.checks.lint.reuse.kind, 'incremental')
  assert.deepEqual(calls, [{ mode: 'files', inputs: [file] }])
  const altered = structuredClone(report)

  altered.checks.lint.delta.executedFiles = []
  assert.ok(!validReceipt(evidence, identity, altered, 'lint'))
  const expected = digest(evidence.checkHistory)

  checkHistoryDigest(evidence, expected)
  history.changes = ['docs/ai/workflows/checks.md']
  prepare()
  assert.throws(() => checkHistoryDigest(evidence, expected))
  assert.ok(!validReceipt(evidence, identity, report, 'lint'))
  const hit = await run()

  assert.ok(validReceipt(evidence, identity, hit, 'lint'))
  assert.equal(hit.checks.lint.reuse.kind, 'reuse')
  assert.equal(calls.length, 1)
  history.changes = changes
  prepare()
  runners.lint = () => ({
    status: 'not-selected',
    reason: 'no-applicable-files',
    executedFiles: [],
    excludedFiles: [file]
  })
  assert.ok(!validReceipt(evidence, identity, await run(), 'lint'))
  history.deleted = [file]
  prepare()
  const removed = await run()

  assert.equal(removed.checks.lint.status, 'passed')
  assert.ok(validReceipt(evidence, identity, removed, 'lint'))
  removed.checks.lint.delta.excludedFiles = []
  assert.ok(!validReceipt(evidence, identity, removed, 'lint'))
  runners.lint = () => {
    throw new Error('invalid new file')
  }

  const failed = await run()

  assert.equal(failed.checks.lint.status, 'failed')
  assert.ok(!validReceipt(evidence, identity, failed, 'lint'))
  const names = ['dependencyValidation', 'turboValidation']

  for (const name of names) {
    checks[name] = { mode: 'full', inputs: ['yarn.lock'] }
    history.selection[name] = digest(checks[name])
    history.guards[name] = { environment, status: 'success' }
    prepare()
    assert.ok(guardProof(evidence, name, environment))
    assert.ok(!guardProof(evidence, name, 'other'))
  }

  assert.ok(!guardProof(evidence, 'securityAudit', environment))
  history.changes = [pen]
  prepare()
  assert.ok(!guardProof(evidence, names[0], environment))
  assert.ok(guardProof(evidence, names[1], environment))
  history.changes = ['packages/core/package.json']
  prepare()
  for (const name of names) {
    assert.ok(!guardProof(evidence, name, environment))
  }
})
test('the naming worker uses its exact Node test list without downloading the toolchain', async () => {
  const p = plan(['CHANGELOG.md'])
  const scheduled = workflowScheduling(p)

  assert.equal(scheduled.checkInstall, 'none')
  assert.deepEqual(scheduled.sourceChecks, [
    { id: 'naming', name: 'naming', tools: false }
  ])
  assert.ok(
    jobs['source-checks'].steps
      .filter(
        (step) =>
          step.with?.name?.startsWith('source-tools') ||
          step.run?.includes('tar --zstd')
      )
      .every((step) => step.if === 'matrix.check.tools')
  )
  const { namingFiles } = await import('../ci/ci-script-selection.cjs')

  assert.deepEqual(
    namingFiles(),
    JSON.parse(fs.readFileSync('scripts/ci-relationships.json', 'utf8'))
      .namingTests
  )
  assert.equal(namingFiles('node scripts/unrelated.mjs'), null)
})
