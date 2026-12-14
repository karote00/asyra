import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  collectLocalInputs,
  selectLocalValidation,
  localCheckCommands
} from '../local-validation-inputs.mjs'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'
import * as localValidation from '../local-validation-inputs.mjs'
import {
  validationCheckCommands,
  readValidationPlan
} from '../validation-checks.mjs'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('full local source validation shares CI transport without authorizing browser work', (t) => {
  const { root, base } = fixture(t)
  const inputs = { changedPaths: [], baseRevision: null, headRevision: base }
  const plan = selectLocalValidation({ repositoryRoot, inputs, full: true })
  const output = path.join(root, 'evidence')
  const commands = localCheckCommands(plan, output, repositoryRoot)

  localValidation.writeLocalValidationEvidence(plan, commands, output)
  const evidence = JSON.parse(
    fs.readFileSync(path.join(output, 'scope-evidence.json'), 'utf8')
  )
  const ciPlan = readValidationPlan(evidence)

  assert.deepEqual(
    validationCheckCommands(ciPlan, output, repositoryRoot, evidence.identity),
    commands
  )
  assert.equal(plan.executionPlan.mode, 'full')
  assert.ok(commands.some(({ id }) => id === 'security-audit'))
  assert.ok(commands.some(({ id }) => id === 'fieldscope-profiles'))
  assert.equal(
    commands.some(({ id }) => id === 'control-plane-tests'),
    false
  )
  assert.deepEqual(plan.e2eSuites, [])
  assert.deepEqual(plan.executionPlan.checks.productionArtifacts.apps, [])
  assert.ok(
    plan.workspaceMatrix.every((w) => w.e2eSelection.mode === 'not-selected')
  )
  assert.ok(plan.workspaceMatrix.length > 20)
  for (const workspace of plan.workspaceMatrix) {
    if (workspace.directory === 'apps/asyra-sim') {
      assert.equal(workspace.testSelection.mode, 'files')
      assert.ok(
        workspace.testSelection.inputs.some((f) =>
          f.endsWith('/representative-work.test.ts')
        )
      )
      assert.ok(
        !workspace.testSelection.inputs.some((f) =>
          f.endsWith('/component-prior-gates.test.ts')
        )
      )
    } else if (workspace.directory.startsWith('sdk/')) {
      assert.equal(workspace.testSelection.mode, 'not-selected')
    } else {
      assert.equal(workspace.testSelection.mode, 'full')
    }

    const command = commands.find(({ id }) => id === workspace.name)

    assert.equal(
      command.env.CI_SCOPE_EVIDENCE_FILE,
      path.join(output, 'scope-evidence.json')
    )
  }

  assert.throws(
    () =>
      readValidationPlan({
        ...evidence,
        relationshipMapDigest: '0'.repeat(64)
      }),
    /digest/
  )
})

test('pull requests select changes and cannot widen scope through labels', () => {
  const workflow = fs.readFileSync(
    path.join(repositoryRoot, '.github/workflows/main.yml'),
    'utf8'
  )

  assert.doesNotMatch(
    workflow,
    /CI_SCOPE_FULL_VALIDATION|ci:full|pull_request\.labels/
  )
  assert.match(workflow, /CI_CADENCE: .*'change'/)

  assert.match(
    workflow,
    /types: \[opened, synchronize, reopened, ready_for_review\]/
  )
  assert.doesNotMatch(workflow, /types:.*labeled/)
  assert.match(
    workflow,
    /node scripts\/validation-checks.mjs --check security-audit/
  )
  assert.match(
    workflow,
    /node scripts\/validation-checks.mjs --check declarations/
  )
  assert.doesNotMatch(
    workflow,
    /node scripts\/validation-checks.mjs --check control-plane-tests/
  )
})

test('catalog CLI executes admitted commands and rejects stale or unselected evidence', (t) => {
  const { root, base } = fixture(t)
  const inputs = { changedPaths: [], baseRevision: null, headRevision: base }
  const plan = selectLocalValidation({ repositoryRoot, inputs, full: true })

  plan.inputs.baseRevision = base
  const output = path.join(root, 'evidence')

  localValidation.writeLocalValidationEvidence(
    plan,
    localCheckCommands(plan, output, repositoryRoot),
    output
  )
  const evidenceFile = path.join(output, 'scope-evidence.json')
  const evidence = JSON.parse(fs.readFileSync(evidenceFile, 'utf8'))
  const bin = path.join(root, 'bin')
  const receipt = path.join(root, 'invocation.json')

  fs.mkdirSync(bin)
  fs.writeFileSync(
    path.join(bin, 'yarn'),
    `#!/usr/bin/env node
import fs from 'node:fs'
fs.writeFileSync(process.env.RECEIPT, JSON.stringify(process.argv.slice(2)))
process.exit(Number(process.env.CHECK_EXIT || 0))
`,
    { mode: 0o755 }
  )
  const env = {
    ...process.env,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    RECEIPT: receipt,
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    CI_CADENCE: 'full',
    CI_SCOPE_EVIDENCE_FILE: evidenceFile,
    CI_RELATIONSHIP_MAP_DIGEST: evidence.relationshipMapDigest,
    ...Object.fromEntries(
      Object.entries(evidence.identity).map(([key, value]) => [
        `CI_SCOPE_${key.toUpperCase()}`,
        value
      ])
    )
  }

  const run = (id, overrides = {}) =>
    spawnSync(
      process.execPath,
      ['scripts/validation-checks.mjs', '--check', id],
      { cwd: repositoryRoot, env: { ...env, ...overrides }, encoding: 'utf8' }
    )

  assert.notEqual(run('dependencies', { CI_CADENCE: 'weekly' }).status, 0)
  assert.equal(fs.existsSync(receipt), false)
  const successful = run('dependencies')

  assert.equal(successful.status, 0, successful.stderr)
  assert.deepEqual(JSON.parse(fs.readFileSync(receipt)), ['deps:validate'])
  assert.notEqual(run('dependencies', { CHECK_EXIT: '17' }).status, 0)
  const workspace = plan.workspaceMatrix[0]

  fs.mkdirSync(path.join(root, 'scripts'))
  fs.writeFileSync(
    path.join(root, 'scripts/run-workspace-checks.mjs'),
    "import fs from 'node:fs'; fs.writeFileSync(process.env.RECEIPT, JSON.stringify(process.env))"
  )
  const scheduled = JSON.stringify({ name: workspace.name })
  const workspaceRun = spawnSync(
    process.execPath,
    [
      path.join(repositoryRoot, 'scripts/validation-checks.mjs'),
      '--check',
      workspace.name
    ],
    {
      cwd: root,
      env: {
        ...env,
        WORKSPACE_CHECK_RESULTS_DIRECTORY: '.ci-workspace-results',
        CI_WORKSPACE_MATRIX_ITEM: scheduled
      },
      encoding: 'utf8'
    }
  )

  assert.equal(workspaceRun.status, 0, workspaceRun.stderr)
  const forwarded = JSON.parse(fs.readFileSync(receipt))

  assert.equal(forwarded.CI_SCOPE_EVIDENCE_FILE, evidenceFile)
  assert.equal(
    forwarded.WORKSPACE_CHECK_RESULTS_DIRECTORY,
    '.ci-workspace-results'
  )
  assert.equal(forwarded.CI_WORKSPACE_MATRIX_ITEM, scheduled)
  assert.equal(forwarded.CI_SCOPE_HEAD, evidence.identity.head)
  fs.unlinkSync(receipt)
  const stale = run('dependencies', { CI_SCOPE_ATTEMPT: 'stale' })

  assert.notEqual(stale.status, 0)
  assert.match(stale.stderr, /expected execution identity/)
  assert.equal(fs.existsSync(receipt), false)
  const missing = run('not-an-admitted-check')

  assert.notEqual(missing.status, 0)
  assert.match(missing.stderr, /admitted validation check/)
  assert.equal(fs.existsSync(receipt), false)
  evidence.relationshipMap.executionPlan.checks.dependencyValidation.mode =
    'not-selected'
  fs.writeFileSync(evidenceFile, JSON.stringify(evidence))
  const tampered = run('dependencies')

  assert.notEqual(tampered.status, 0)
  assert.match(tampered.stderr, /digest/)
  assert.equal(fs.existsSync(receipt), false)
})

function fixture(t) {
  const parent = path.join(repositoryRoot, 'tmp/local-validation-fixtures')

  fs.mkdirSync(parent, { recursive: true })
  const root = fs.mkdtempSync(path.join(parent, 'git-'))

  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim()

  const write = (name, content) =>
    fs.writeFileSync(path.join(root, name), content)

  git('init', '-q')
  git('config', 'user.name', 'Local validation fixture')
  git('config', 'user.email', 'fixture@example.invalid')
  write('.gitignore', '.env\n')
  for (const name of [
    'committed.txt',
    'staged.txt',
    'unstaged.txt',
    'cancelled.txt',
    'removed.txt',
    'old name.txt'
  ]) {
    write(name, 'original')
  }

  git('add', '.')
  git('commit', '-qm', 'initial')
  const base = git('rev-parse', 'HEAD')

  git('update-ref', 'refs/remotes/origin/main', base)

  return { root, git, write, base }
}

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

function workspaceFixture(t, { withDesign = false } = {}) {
  const repo = fixture(t)

  const addWorkspace = (directory, name, dependencies = {}) => {
    fs.mkdirSync(path.join(repo.root, directory, 'src'), { recursive: true })
    repo.write(
      `${directory}/package.json`,
      JSON.stringify({
        name,
        scripts: { build: 'tsc', 'test:ci': 'vitest run', lint: 'eslint .' },
        dependencies
      })
    )
    repo.write(`${directory}/src/index.ts`, 'export const initial = 1')
  }

  if (withDesign) {
    const directory = 'apps/asyra-design'

    addWorkspace(directory, '@fixture/design')
    const testFile = directory + '/e2e/app.spec.ts'

    fs.mkdirSync(path.join(repo.root, directory, 'e2e'))
    repo.write(testFile, 'export {}')
    fs.mkdirSync(path.join(repo.root, 'scripts/ci'), { recursive: true })
    repo.write(
      'scripts/ci/design-journeys.json',
      JSON.stringify({
        [testFile]: [
          {
            id: 'app',
            testName: 'app',
            projectName: 'chromium',
            implementationPaths: [directory + '/src/index.ts']
          }
        ]
      })
    )
  }

  addWorkspace('packages/example', '@fixture/example')
  addWorkspace('packages/consumer', '@fixture/consumer', {
    '@fixture/example': 'workspace:*'
  })
  addWorkspace('apps/client', '@fixture/client', {
    '@fixture/consumer': 'workspace:*'
  })
  addWorkspace('tools/helper', '@fixture/helper', {
    '@fixture/example': 'workspace:*'
  })
  repo.git('add', '.')
  repo.git('commit', '-qm', 'workspaces')

  return { ...repo, base: repo.git('rev-parse', 'HEAD'), addWorkspace }
}

test('local selection reuses CI owner closure for packages, downstream packages, apps and tools', (t) => {
  const { root, base, write } = workspaceFixture(t)

  write('packages/example/src/index.ts', 'export const changed = 2')
  const inputs = collectLocalInputs({ repositoryRoot: root, base })
  const plan = selectLocalValidation({ repositoryRoot: root, inputs })
  const manifests = readWorkspaceManifests(root)
  const expected = classifyChanges(
    inputs.changedPaths,
    manifests,
    manifests,
    new Map(),
    new Map(),
    [],
    [],
    { repositoryRoot: root, baseRevision: base, local: true, sourceOnly: true }
  )

  assert.deepEqual(plan.executionPlan, expected.relationshipMap.executionPlan)
  assert.deepEqual(plan.workspaceMatrix.map(({ name }) => name).sort(), [
    '@fixture/client',
    '@fixture/consumer',
    '@fixture/example',
    '@fixture/helper'
  ])
  assert.equal(
    plan.e2eOwners.every(({ status }) => status === 'not-defined'),
    true
  )
  assert.deepEqual(plan.unresolved, [])
  assert.equal(fs.existsSync(path.join(root, 'tmp/local-validation')), false)
})

test('new workspaces are automatically selected and unknown inputs remain unresolved', (t) => {
  const { root, base, addWorkspace, write } = workspaceFixture(t)

  addWorkspace('apps/new-client', '@fixture/new-client')
  let plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: collectLocalInputs({ repositoryRoot: root, base })
  })

  assert.equal(
    plan.workspaceMatrix.some(({ name }) => name === '@fixture/new-client'),
    true
  )
  write('unknown-file.weird', 'unknown')
  plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: collectLocalInputs({ repositoryRoot: root, base })
  })
  assert.ok(plan.unresolved.length > 0)
})

test('documentation-only selection does not run application E2E', (t) => {
  const { root, base, write } = workspaceFixture(t)

  write('apps/client/README.md', '# Client')
  const plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: collectLocalInputs({ repositoryRoot: root, base })
  })

  assert.deepEqual(plan.executionPlan.checks.e2e.selected, [])
  assert.equal(plan.workspaceMatrix.length, 0)
})

test('full validation resolves declaration task records to executable task names', (t) => {
  const { root, base } = workspaceFixture(t, { withDesign: true })
  const plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: collectLocalInputs({ repositoryRoot: root, base }),
    full: true
  })

  const commands = localCheckCommands(plan, path.join(root, 'tmp/result'), root)

  assert.equal(commands[0].id, 'security-audit')
  const declarations = commands.find(({ id }) => id === 'declarations')

  assert.ok(declarations)
  assert.ok(declarations.args.every((value) => typeof value === 'string'))
  for (const { task } of plan.executionPlan.checks.frameworkDeclarations
    .tasks) {
    assert.ok(declarations.args.includes(task))
  }
})

test('local shared checks consume file evidence and reject a mismatched execution identity', (t) => {
  const { root, base } = workspaceFixture(t, { withDesign: true })
  const plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: collectLocalInputs({ repositoryRoot: root, base }),
    full: true
  })

  const outputDirectory = path.join(root, 'tmp/result')
  const commands = localCheckCommands(plan, outputDirectory, root)
  const shared = commands.find(({ id }) => id === 'shared')

  assert.equal(shared.env.CI_CADENCE, 'full')
  assert.equal(typeof shared.env.CI_SCOPE_EVIDENCE_FILE, 'string')
  assert.equal(fs.existsSync(outputDirectory), false)
  assert.equal('CI_EXECUTION_PLAN' in shared.env, false)
  localValidation.writeLocalValidationEvidence(plan, commands, outputDirectory)

  const bin = path.join(root, 'bin')
  const trace = path.join(root, 'commands.log')

  fs.mkdirSync(bin)
  fs.writeFileSync(
    path.join(bin, 'yarn'),
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CHECK_TRACE"\n',
    { mode: 0o700 }
  )
  const env = {
    ...process.env,
    GITHUB_EVENT_NAME: 'pull_request',
    ...shared.env,
    PATH: bin + path.delimiter + process.env.PATH,
    CHECK_TRACE: trace
  }

  const run = () =>
    spawnSync(shared.executable, shared.args, {
      cwd: repositoryRoot,
      env,
      encoding: 'utf8',
      timeout: 10000
    })

  const result = run()

  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(fs.readFileSync(trace, 'utf8').trim().split('\n'), [
    'lint',
    'test:scripts:ci',
    'lint:naming'
  ])
  const report = JSON.parse(fs.readFileSync(shared.evidence.path, 'utf8'))

  assert.equal(report.identity.run, path.basename(outputDirectory))
  assert.equal(report.relationshipMapDigest, plan.relationshipMapDigest)
  assert.deepEqual(report.checks.lint.executedFiles, ['.'])
  assert.ok(
    Object.values(report.checks).every(({ status }) => status === 'passed')
  )

  const evidence = JSON.parse(
    fs.readFileSync(env.CI_SCOPE_EVIDENCE_FILE, 'utf8')
  )

  env.CI_CADENCE = 'change'
  assert.notEqual(run().status, 0)
  env.CI_CADENCE = 'full'
  evidence.identity.head = '0'.repeat(40)
  fs.writeFileSync(env.CI_SCOPE_EVIDENCE_FILE, JSON.stringify(evidence))
  fs.unlinkSync(trace)
  fs.unlinkSync(shared.evidence.path)
  const rejected = run()

  assert.equal(rejected.status, 1)
  assert.match(rejected.stderr, /CI scope evidence does not match/)
  assert.equal(fs.existsSync(trace), false)
  assert.equal(fs.existsSync(shared.evidence.path), false)
})

test('local validation CLI writes evidence only on execution and completes shared checks', (t) => {
  const { root, git, write } = workspaceFixture(t)

  write('.gitignore', '.env\ntmp/\n')
  fs.mkdirSync(path.join(root, 'scripts'))
  write(
    'scripts/run-ci-checks.mjs',
    [
      "import { execFileSync } from 'node:child_process'",
      `execFileSync(process.execPath, [${JSON.stringify(path.join(repositoryRoot, 'scripts/run-ci-checks.mjs'))}], { stdio: 'inherit' })`
    ].join('\n')
  )
  git('add', '.')
  git('commit', '-qm', 'local runner fixture')
  const base = git('rev-parse', 'HEAD')

  git('update-ref', 'refs/remotes/origin/main', base)

  write('apps/client/README.md', '# Client documentation')
  const bin = path.join(root, 'tmp/bin')
  const trace = path.join(root, 'tmp/commands.log')

  fs.mkdirSync(bin, { recursive: true })
  fs.writeFileSync(
    path.join(bin, 'yarn'),
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CHECK_TRACE"\n',
    { mode: 0o700 }
  )

  const run = (args) =>
    spawnSync(
      process.execPath,
      [
        path.join(repositoryRoot, 'scripts/local-validation.mjs'),
        '--base',
        base,
        ...args
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          PATH: bin + path.delimiter + process.env.PATH,
          CHECK_TRACE: trace
        },
        encoding: 'utf8',
        timeout: 20000
      }
    )

  const preview = run([])

  assert.equal(preview.status, 0, preview.stderr)
  assert.equal(fs.existsSync(path.join(root, 'tmp/local-validation')), false)
  assert.equal(fs.existsSync(trace), false)
  const execution = run(['--run'])

  const [directory] = fs.readdirSync(path.join(root, 'tmp/local-validation'))
  const log = fs.readFileSync(
    path.join(root, 'tmp/local-validation', directory, '1.log'),
    'utf8'
  )

  assert.equal(execution.status, 0, execution.stdout + execution.stderr + log)
  assert.match(execution.stdout, /Local validation passed/)
  const result = JSON.parse(
    fs.readFileSync(
      path.join(root, 'tmp/local-validation', directory, 'result.json'),
      'utf8'
    )
  )

  assert.equal(result.status, 'passed')
  assert.equal(result.sourceVerified, true)
  assert.equal(result.checks.find(({ id }) => id === 'shared').status, 'passed')
  assert.equal(fs.readFileSync(trace, 'utf8'), 'lint:naming\n')
  git('add', 'apps/client/README.md')
  git('commit', '-qm', 'Document the client')
  const owner = run(['--e2e', '--run'])

  assert.equal(owner.status, 0, owner.stderr)
  const id = owner.stdout.match(
    /Local E2E not-required - [a-f0-9]+ - ([a-f0-9-]+)/
  )?.[1]

  assert.ok(id, owner.stdout)
  assert.equal(run(['--verify-e2e', id]).status, 0)
  write('apps/client/README.md', '# Updated documentation')
  const stale = run(['--verify-e2e', id])

  assert.notEqual(stale.status, 0)
  assert.match(stale.stderr, /stale/)
  git('add', 'apps/client/README.md')
  git('commit', '-qm', 'Clarify documentation')
  const reused = run(['--verify-e2e', id])

  assert.equal(reused.status, 0, reused.stderr)
  const bypass = run(['--verify-e2e', id, '--base', 'HEAD'])

  assert.notEqual(bypass.status, 0)
  assert.match(bypass.stderr, /merge base/)
  assert.notEqual(run(['--reuse', id, '--run']).status, 0)
  assert.equal(run(['--e2e', '--run', '--reuse', id]).status, 0)
  const evidence = path.join(root, 'tmp/local-validation', id, 'plan.json')
  const altered = JSON.parse(fs.readFileSync(evidence))

  altered.inputs.identity = 'rewritten'
  fs.writeFileSync(evidence, JSON.stringify(altered))
  assert.notEqual(run(['--verify-e2e', id]).status, 0)
  assert.equal(fs.readFileSync(trace, 'utf8'), 'lint:naming\n')
})

test('existing separately owned E2E groups declare local argv and result evidence', () => {
  const policy = JSON.parse(
    fs.readFileSync(
      path.join(repositoryRoot, 'scripts/ci-relationships.json'),
      'utf8'
    )
  )

  for (const suite of policy.e2eSuites) {
    assert.ok(['yarn', 'node'].includes(suite.localCommand.executable))
    assert.ok(suite.localCommand.args.length > 0)
    assert.ok(['playwright', 'tap'].includes(suite.localCommand.evidence))
    if (suite.localCommand.evidence === 'playwright') {
      assert.ok(suite.localCommand.args.includes('--max-failures=1'))
    }

    assert.equal(suite.localCommand.args.includes('scripts/run-e2e.sh'), false)
  }
})

test('selected security audit runs before local builds and shared checks', (t) => {
  const { root, git, write } = workspaceFixture(t)

  write('package.json', JSON.stringify({ private: true, scripts: {} }))
  write('yarn.lock', '__metadata:\n  version: 8\n')
  git('add', 'package.json', 'yarn.lock')
  git('commit', '-qm', 'root manifest')
  const base = git('rev-parse', 'HEAD')

  write(
    'yarn.lock',
    '__metadata:\n  version: 8\n# changed dependency resolution'
  )
  const plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: collectLocalInputs({ repositoryRoot: root, base })
  })

  assert.equal(plan.executionPlan.checks.securityAudit.mode, 'full')
  const commands = localCheckCommands(plan, path.join(root, 'tmp/result'), root)

  assert.deepEqual(commands[0], {
    id: 'security-audit',
    executable: 'yarn',
    args: ['security:audit'],
    env: {},
    evidence: { type: 'exit' }
  })
  assert.equal(commands.filter(({ id }) => id === 'security-audit').length, 1)
})

test('unselected security audit does not query the registry for documentation edits', (t) => {
  const { root, base, write } = workspaceFixture(t)

  write('apps/client/README.md', '# Client')
  const plan = selectLocalValidation({
    repositoryRoot: root,
    inputs: collectLocalInputs({ repositoryRoot: root, base })
  })

  assert.equal(plan.executionPlan.checks.securityAudit.mode, 'not-selected')
  const commands = localCheckCommands(plan, path.join(root, 'tmp/result'), root)

  assert.equal(
    commands.some(({ id }) => id === 'security-audit'),
    false
  )
})

for (const paths of [
  ['apps/asyra-fieldscope/src/domain/crop-layout.ts'],
  ['packages/render-engine-pixi/src/mesh-material-shader.ts'],
  [
    'packages/render-engine/src/index.ts',
    'packages/preset/src/components/vector-native-fill.ts',
    'packages/preset/coverage-flow-contracts.json'
  ]
]) {
  test(`local profile commands consume exactly the same selection as CI for ${paths.join(', ')}`, () => {
    const inputs = {
      changedPaths: paths,
      baseRevision: 'a'.repeat(40),
      headRevision: 'b'.repeat(40)
    }
    const ci = classifyChanges(paths, readWorkspaceManifests(repositoryRoot))
    // Omit fictional revisions so manifest reads use the live checkout only.
    const local = selectLocalValidation({
      repositoryRoot,
      inputs: { ...inputs, baseRevision: null }
    })

    assert.deepEqual(
      local.profileFiles,
      ci.relationshipMap.fieldscopeProfileFiles
    )
    const command = localCheckCommands(
      local,
      path.join(repositoryRoot, 'tmp/selection-test')
    ).find((c) => c.id === 'fieldscope-profiles')

    if (!local.profileFiles.length) {
      assert.equal(command, undefined)

      return
    }

    assert.ok(command)
    assert.deepEqual(
      command.args.slice(1),
      local.profileFiles.flatMap((file) => ['--file', file])
    )
  })
}

test('local validation ignores Inspector data just like CI', () => {
  const paths = ['docs/ai/framework/plans/example/example.flow.json']
  const ci = classifyChanges(paths, readWorkspaceManifests(repositoryRoot))
  const plan = selectLocalValidation({
    repositoryRoot,
    inputs: {
      changedPaths: paths,
      baseRevision: null,
      headRevision: 'a'.repeat(40)
    }
  })

  assert.deepEqual(plan.unresolved, [])
  assert.deepEqual(
    plan.executionPlan.checks.repositoryScripts,
    ci.executionPlan.checks.repositoryScripts
  )
  assert.equal(plan.executionPlan.checks.repositoryScripts.mode, 'not-selected')
  assert.equal(
    localCheckCommands(
      plan,
      path.join(repositoryRoot, 'tmp/selection-test')
    ).some((command) => command.id === 'control-plane-tests'),
    false
  )
})

test('target drift follows shared consumers and direct paths, not the distance from main', (t) => {
  const { root, git, write, base } = workspaceFixture(t)

  const change = (file, text) => {
    write(file, text)
    git('add', file)
    git('commit', '-qm', 'Update fixture')
  }

  change('apps/client/src/index.ts', 'export const client=1')
  const branch = git('rev-parse', 'HEAD')

  git('checkout', '-q', '--detach', base)
  change('tools/helper/src/index.ts', 'export const helper=1')
  const independent = git('rev-parse', 'HEAD')

  change('packages/example/src/index.ts', 'export const upstream=1')
  const related = git('rev-parse', 'HEAD')

  change('apps/client/src/index.ts', 'export const client=2')
  const direct = git('rev-parse', 'HEAD')

  git('checkout', '-q', '--detach', branch)
  const inputs = collectLocalInputs({ repositoryRoot: root, base })

  const check = (target) => localValidation.checkTarget(root, inputs, target)

  assert.doesNotThrow(() => check(independent))
  assert.throws(() => check(related), /rebase/i)
  assert.throws(() => check(direct), /rebase/i)
  assert.throws(() => check('missing'), /Git input/)
})

test('browser inputs follow command, source closure and execution environment across commits', async (t) => {
  const { browserKeys } = await import('../ci/browser-freshness.mjs')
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
    const plan = selectLocalValidation({
      repositoryRoot: root,
      inputs,
      e2e: true
    })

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
      repository: { toolWorkspaces: { test: tool } },
      browser: { 'apps/client': { daily: [proof] } }
    })

  update('scripts/ci/test-cadence.json', policy('one', 'first.spec.ts'))
  const beforeTools = keys()

  update('scripts/ci/test-cadence.json', policy('two', 'first.spec.ts'))
  assert.deepEqual(keys(), beforeTools)
  update('scripts/ci/test-cadence.json', policy('two', 'second.spec.ts'))
  assert.notEqual(keys()[0], beforeTools[0])
  update('scripts/outer.mjs', "import './ci-relationships.json'")

  const relations = (label, proof) =>
    JSON.stringify({
      repositoryScriptGroups: { other: { tests: [label] } },
      isolatedBrowserProofs: {
        'apps/client': { groups: [{ proofPatterns: [proof] }] }
      }
    })

  update('scripts/ci-relationships.json', relations('one', 'first.spec.ts'))
  const beforeContract = keys()

  update('scripts/ci-relationships.json', relations('two', 'first.spec.ts'))
  assert.deepEqual(keys(), beforeContract)
  update('scripts/ci-relationships.json', relations('two', 'second.spec.ts'))
  assert.notEqual(keys()[0], beforeContract[0])
  update('apps/client/LICENSE', 'new license')
  const beforeMetadata = keys()

  update('apps/client/LICENSE', 'updated license')
  update('apps/client/vitest.config.ts', 'export default {}')
  assert.deepEqual(keys(), beforeMetadata)
  commands[0].args.push('--different')
  assert.notEqual(keys()[0], current[0])
})

test('removing an unreferenced detached Turbo task retains graph checks without four Starter builds', (t) => {
  const { root, git, write } = workspaceFixture(t)
  const live = '@fixture/example#build'
  const retired = '@fixture/retired#react:build'
  const before = { tasks: { [live]: {}, [retired]: {}, '//#build': {} } }

  write('package.json', '{}')
  write('turbo.json', JSON.stringify(before))
  git('add', 'package.json', 'turbo.json')
  git('commit', '-qm', 'Record generated tasks')
  const baseRevision = git('rev-parse', 'HEAD')
  const manifests = readWorkspaceManifests(root)

  const checks = (after) => {
    write('turbo.json', JSON.stringify(after))
    const s = classifyChanges(
      ['turbo.json'],
      manifests,
      manifests,
      new Map(),
      new Map(),
      [],
      [],
      { repositoryRoot: root, baseRevision }
    )

    assert.deepEqual(s.unknownPaths, [])
    assert.equal(s.executionPlan.checks.turboValidation.mode, 'full')
    const files = s.executionPlan.checks.repositoryScripts.tests

    assert.ok(files.includes('scripts/__tests__/workspace-graph.test.mjs'))

    return files.filter((f) => f.includes('/workspace-build-')).length
  }

  assert.equal(checks({ tasks: { [live]: {}, '//#build': {} } }), 0)
  for (const changed of [
    { tasks: { [live]: {} } },
    { tasks: {} },
    { tasks: { '//#build': {}, [live]: { cache: false } } },
    { tasks: { '//#build': {}, [live]: { dependsOn: [retired] } } },
    { tasks: { '//#build': {}, [live]: {}, 'other#build': {} } },
    { tasks: { '//#build': {}, [live]: {} }, globalEnv: ['NEW_GLOBAL'] }
  ]) {
    assert.equal(checks(changed), 4)
  }
})
