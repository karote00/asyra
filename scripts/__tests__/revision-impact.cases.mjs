import test from 'node:test'
import yaml from 'js-yaml'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import {
  classifyChanges,
  parserInstall,
  readCreateAppManifests,
  readWorkspaceManifests,
  workflowScheduling
} from '../ci-scope.mjs'
import { workspaceDispatch, workspaceProof } from '../ci/workspace-reuse.cjs'
import {
  guardProof,
  reuseProof,
  checkHistoryDigest
} from '../ci/check-reuse.cjs'
import { digestSelection } from '../ci/validation-parity.cjs'
import { identity, checkResultsFor } from './workflow-fixtures.cjs'

const root = process.cwd()
const manifests = readWorkspaceManifests(root)
const cli = readCreateAppManifests(root)
const directories = [...manifests.values()].map((w) => w.directory)
const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'))

const classify = (paths) =>
  classifyChanges(paths, manifests, manifests, cli, cli)

test('9. Work counts - parser and planner share a bound Git diff and reject mismatched revisions', async (t) => {
  const { fixture } = await import('./local-validation-fixtures.mjs')
  const repo = fixture(t)

  repo.write(
    'package.json',
    JSON.stringify({ private: true, name: 'fixture', workspaces: ['apps/*'] })
  )
  repo.git('add', 'package.json')
  repo.git('commit', '-qm', 'Add the root manifest')
  const base = repo.git('rev-parse', 'HEAD')

  repo.write('.gitignore', '.env\nlocal-reports/\n')
  repo.git('commit', '-qm', 'Ignore local reports', '--', '.gitignore')
  const head = repo.git('rev-parse', 'HEAD')
  const output = repo.root + '/scope-output'
  const env = {
    ...process.env,
    CI_CADENCE: 'change',
    GITHUB_EVENT_NAME: 'pull_request',
    CI_SCOPE_BASE: base,
    CI_SCOPE_DIFF_BASE: base,
    CI_SCOPE_HEAD: head,
    CI_UNCHANGED: '',
    GITHUB_STEP_SUMMARY: '',
    GITHUB_OUTPUT: output
  }

  const invoke = (args, extra = {}) =>
    execFileSync(process.execPath, [root + '/scripts/ci-scope.mjs', ...args], {
      cwd: repo.root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...env, ...extra }
    })

  assert.equal(invoke(['--parser-install']), 'none')

  const readOutput = () =>
    Object.fromEntries(
      fs
        .readFileSync(output, 'utf8')
        .trim()
        .split('\n')
        .map((line) => [
          line.slice(0, line.indexOf('=')),
          line.slice(line.indexOf('=') + 1)
        ])
    )

  const { inputs, empty } = readOutput()

  assert.equal(empty, 'true')
  assert.match(inputs, /^[a-f0-9]{64}$/)
  invoke([], { CI_SCOPE_INPUTS: inputs })
  const emitted = readOutput()

  assert.equal(emitted.check_install, 'none')
  for (const name of [
    'workspace_matrix',
    'source_checks',
    'production_apps',
    'e2e_suites'
  ]) {
    assert.deepEqual(JSON.parse(emitted[name]), [], name)
  }

  assert.equal(emitted.workspace_builds, '')
  assert.equal(emitted.create_app_packages, '')
  repo.write('tmp/ci-tools/inputs.json', '{}')
  assert.throws(
    () => invoke([], { CI_SCOPE_INPUTS: inputs }),
    /Unverified scope input list/
  )
  const { scopeInputs } = await import('../ci/scope-inputs.cjs')
  let reads = 0

  const read = () => {
    reads++

    return [design, '.gitignore']
  }

  const first = scopeInputs(identity, read)
  const receipt = digestSelection(first)

  const consume = (id, record, expected = receipt) =>
    scopeInputs(id, read, record, expected)

  assert.deepEqual(consume(identity, JSON.parse(JSON.stringify(first))).paths, [
    design,
    '.gitignore'
  ])
  assert.throws(() => consume({ ...identity, head: '1'.repeat(40) }, first))
  assert.throws(() => consume(identity, { ...first, paths: [] }))
  assert.throws(() => consume(identity, first, ''))
  assert.throws(() => consume(identity, undefined, receipt))
  assert.equal(reads, 1)
  const { jobs } = yaml.load(
    fs.readFileSync('.github/workflows/main.yml', 'utf8')
  )
  const steps = jobs.scope.steps

  assert.match(
    steps.find((s) => s.id === 'scope').env.CI_SCOPE_INPUTS,
    /steps\.parser\.outputs\.inputs/
  )
  assert.ok(
    steps
      .filter((s) => s.with?.cache === 'yarn')
      .every(
        (s) =>
          s.if?.includes("steps.parser.outputs.install != 'none'") &&
          s.if.includes("steps.tools.outputs.restored == ''")
      )
  )
})

const design = 'apps/asyra-design/src/index.tsx'
const app = 'apps/asyra-design'
const sdk = 'sdk/design'
const tools = 'tools/flow-inspector/src/App.tsx'
const bim = 'apps/asyra-bim/src/common-apis/camera-navigation.ts'
const cliPath = 'create-app/asyra-design'
const ignored = execFileSync('git', ['ls-files', '-z', '--', '*.gitignore'], {
  encoding: 'utf8'
})
  .split('\0')
  .filter((file) => /(?:^|\/)\.gitignore$/.test(file))

test('2. Necessity - route each project area and isolate ignore files from real configs', () => {
  const targets = [
    [
      'packages/utils/src/__tests__/number.test.ts',
      ['packages/utils'],
      ['lint', 'naming'],
      'tools'
    ],
    [design, [app, sdk], ['lint', 'naming'], 'tools'],
    [
      cliPath + '/bin/index.js',
      [],
      ['lint', 'naming', 'repository-tests'],
      'project'
    ],
    [tools, [], [], 'none'],
    [sdk + '/src/constants/features.ts', [sdk], ['lint', 'naming'], 'tools'],
    ['eslint.config.js', [], ['lint', 'naming', 'repository-tests'], 'project'],
    ['.github/workflows/main.yml', [], ['naming', 'repository-tests'], 'tools'],
    ['docs/ai/framework/README.md', [], ['naming'], 'none'],
    [
      'domain-knowledge/colors.md',
      [app, sdk],
      ['naming', 'repository-tests'],
      'project'
    ]
  ]

  for (const [file, owners, commands, install] of targets) {
    assert.ok(fs.existsSync(file), file)
    const p = classify([file])
    const schedule = workflowScheduling(p)
    const c = p.executionPlan.checks

    assert.deepEqual(p.unknownPaths, [], file)
    assert.deepEqual(
      p.workspaceMatrix.map((w) => w.directory),
      owners,
      file
    )
    assert.deepEqual(
      schedule.sourceChecks.map((w) => w.id),
      commands,
      file
    )
    assert.equal(schedule.checkInstall, install, file)
    assert.deepEqual(
      p.createAppPackages,
      file.startsWith(cliPath) ? [cliPath] : [],
      file
    )
    assert.deepEqual(c.e2e.selected, [], file)
    assert.deepEqual(c.productionArtifacts.apps, [], file)
    assert.deepEqual(
      c.productionArtifacts.postMergeApps,
      owners.includes(app) ? ['asyra-design'] : [],
      file
    )
    if (file.startsWith(cliPath)) {
      assert.ok(
        c.repositoryScripts.tests.includes(
          'scripts/__tests__/create-app-cli.test.mjs'
        )
      )
    }

    if (file === 'eslint.config.js') {
      assert.equal(c.lint.mode, 'full')
    }

    if (file.startsWith('.github/')) {
      assert.ok(
        c.repositoryScripts.tests.includes(
          'scripts/__tests__/workflow-definition.test.mjs'
        )
      )
    }
  }

  const core = classify(['packages/core/src/apis/create-apis.ts'])

  assert.ok(core.workspaceMatrix.some((w) => w.directory === 'packages/core'))
  assert.ok(core.workspaceMatrix.some((w) => w.directory === 'apps/asyra-bim'))
  assert.deepEqual(
    core.executionPlan.checks.productionArtifacts.postMergeApps.sort(),
    ['asyra-bim', 'asyra-design', 'asyra-sim']
  )
  const yarn = classify(['.yarnrc.yml'])

  assert.equal(yarn.executionPlan.checks.securityAudit.mode, 'full')
  assert.equal(
    yarn.workspaceMatrix.length,
    yarn.relationshipMap.workspaceGraph.filter((w) => w.buildTask).length
  )
  assert.deepEqual(classify(['unknown-routing.input']).unknownPaths, [
    'unknown-routing.input'
  ])
  const empty = classify([])

  assert.ok(ignored.includes('.gitignore'))
  assert.equal(workflowScheduling(empty).checkInstall, 'none')
  assert.deepEqual(workflowScheduling(empty).sourceChecks, [])
  assert.deepEqual(empty.workspaceMatrix, [])
  assert.deepEqual(empty.createAppPackages, [])
  for (const file of ignored) {
    assert.equal(
      parserInstall([file], 'change', directories, manifest),
      'none',
      file
    )
    assert.deepEqual(classify([file]).executionPlan, empty.executionPlan, file)
  }

  for (const file of [design, cliPath + '/bin/index.js', '.yarnrc.yml']) {
    const only = classify([file])

    assert.equal(
      classify([...ignored, file, tools]).relationshipMapDigest,
      only.relationshipMapDigest,
      file
    )
  }
})

test('9. Work counts - one admitted impact serves every worker and the collector', async () => {
  const { invalidatedOwners } = await import('../ci/workspace-reuse.cjs')

  for (const [file, owners] of [
    ['domain-knowledge/colors.md', ['@asyra/asyra-design', '@asyra/design']],
    ['scripts/sdk-editor-package.mjs', ['@asyra/design', '@asyra/whiteboard']],
    [
      'apps/asyra-design/vite.config.ts',
      ['@asyra/asyra-design', '@asyra/design']
    ],
    ['apps/asyra-design/README.md', []],
    ['create-app/asyra-design/bin/index.js', []]
  ]) {
    const map = classify([design, bim, file]).relationshipMap

    assert.deepEqual(
      new Set(
        map.workspaceMatrix
          .filter((w) => w.inputPaths.includes(file))
          .map((w) => w.name)
      ),
      new Set(owners),
      file
    )
    assert.deepEqual(invalidatedOwners(map, [file]), new Set(owners), file)
  }

  const { planRevision } = await import('../ci/revision-impact.cjs')
  const { resolveWorkspaceGroup } = await import('../run-workspace-checks.mjs')
  const scope = { version: 2, ...classify([design, bim]), identity }
  const prior = { ...identity, run: '121', head: 'a'.repeat(40) }
  const rows = scope.workspaceMatrix
  const environment = 'image'
  const records = rows.map((w) => ({
    workspace: w.name,
    environment,
    status: 'success'
  }))
  const proof = workspaceProof(
    { ...scope, identity: prior },
    records,
    null,
    environment
  )
  const checks = checkResultsFor(scope).checks

  for (const value of Object.values(checks)) {
    value.environment = environment
  }

  const history = {
    identity: prior,
    environment,
    workspaces: proof,
    checks,
    selection: Object.fromEntries([
      ...rows.map((w) => [w.directory, digestSelection(w)]),
      ...Object.entries(scope.executionPlan.checks).map(([k, v]) => [
        k,
        digestSelection(v)
      ])
    ]),
    guards: { dependencyValidation: { environment, status: 'success' } },
    changes: [design]
  }
  let visits = 0

  const inspect = (map, changes) => {
    visits++

    return importOwnerImpact(map, changes)
  }

  const { invalidatedOwners: importOwnerImpact } =
    await import('../ci/workspace-reuse.cjs')
  const admitted = planRevision(scope, history, inspect)
  const digest = digestSelection(admitted)

  assert.equal(visits, 1)
  for (const consumer of ['build', 'worker', 'source', 'collector']) {
    const evidence = JSON.parse(
      JSON.stringify({ ...scope, checkHistory: admitted })
    )

    checkHistoryDigest(evidence, digest)
    const dispatch = workspaceDispatch(evidence)

    assert.deepEqual(
      dispatch.map.workspaceMatrix.map((w) => w.directory),
      [app, sdk],
      consumer
    )
    assert.deepEqual(dispatch.reused, ['@asyra/asyra-bim'], consumer)
    assert.equal(dispatch.map.schedule.jobs.length, 1)
    assert.deepEqual(dispatch.map.schedule.jobs[0].members, [
      '@asyra/design',
      '@asyra/asyra-design'
    ])
    assert.equal(dispatch.map.schedule.groups.combined, '@asyra/design')
    assert.equal(dispatch.map.schedule.groups.builds.length, 22)
    assert.equal(
      dispatch.map.schedule.jobs,
      evidence.checkHistory.impact.schedule.jobs
    )
    const selected = dispatch.map.schedule.jobs[0]

    assert.deepEqual(
      resolveWorkspaceGroup(
        selected,
        evidence,
        identity,
        evidence.relationshipMapDigest
      ).map((w) => w.name),
      selected.members
    )
    assert.equal(reuseProof(evidence, 'lint', environment), undefined)
    assert.equal(
      guardProof(evidence, 'dependencyValidation', environment),
      undefined
    )
    assert.equal(visits, 1)
    evidence.checkHistory.impact.reused.push('@asyra/asyra-design')
    assert.throws(() => checkHistoryDigest(evidence, digest))
  }

  const next = (changes) => {
    const checkHistory = planRevision(scope, { ...history, changes })

    return { ...scope, checkHistory }
  }

  for (const paths of [
    ['.gitignore'],
    [tools],
    ['README.md'],
    ['apps/asyra-design/README.md'],
    [cliPath + '/bin/index.js']
  ]) {
    assert.deepEqual(
      workspaceDispatch(next(paths)).map.workspaceMatrix,
      [],
      paths.join()
    )
  }

  for (const file of [
    '.yarnrc.yml',
    'yarn.lock',
    'scripts/ci-scope.mjs',
    'unknown-routing.input'
  ]) {
    assert.deepEqual(workspaceDispatch(next([file])).reused, [], file)
  }

  const mixed = next([design, '.gitignore', tools])

  assert.deepEqual(workspaceDispatch(mixed).reused, ['@asyra/asyra-bim'])
  const ignoredOnly = next(['.gitignore'])

  assert.equal(reuseProof(ignoredOnly, 'lint', environment).kind, 'reuse')
  assert.deepEqual(
    guardProof(ignoredOnly, 'dependencyValidation', environment),
    prior
  )
  assert.equal(
    guardProof(ignoredOnly, 'dependencyValidation', 'different'),
    undefined
  )
  assert.throws(() =>
    checkHistoryDigest(
      { ...ignoredOnly, identity: prior },
      digestSelection(ignoredOnly.checkHistory)
    )
  )
})
