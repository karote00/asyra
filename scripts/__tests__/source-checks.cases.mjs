import { requiredCases } from '../ci/routing-contract.cjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { classifyChanges, readWorkspaceManifests } from '../ci-scope.mjs'
import {
  runRepositoryScripts,
  validateExecutionPlan
} from '../run-ci-checks.mjs'
import { validationCheckCommands } from '../validation-checks.mjs'

const manifests = readWorkspaceManifests(process.cwd())

const planFor = (paths, cadence = 'change') =>
  classifyChanges(
    paths,
    manifests,
    manifests,
    new Map(),
    new Map(),
    ['docs/ai'],
    ['docs/ai'],
    { cadence }
  ).executionPlan

test('shared routing keeps workflow edits away from broad validators, release and deployment suites', () => {
  const plan = planFor([
    '.github/workflows/main.yml',
    '.github/workflows/e2e.yml',
    'scripts/ci-scope.mjs',
    'scripts/validation-checks.mjs',
    'docs/ai/workflows/package-release-validation.md'
  ])
  const { lint, repositoryScripts, dependencyValidation, naming } = plan.checks

  assert.equal(dependencyValidation.mode, 'not-selected')
  const calls = []

  const result = runRepositoryScripts(repositoryScripts, (command, args) => {
    calls.push([command, ...args])

    return JSON.stringify(requiredCases)
  })

  assert.deepEqual(result.routingCases, requiredCases)
  assert.ok(
    calls.flat().includes('scripts/__tests__/workflow-results.test.cjs')
  )
  assert.doesNotMatch(
    calls.flat().join(' '),
    /deps-validate|cloudflare|security-audit|release-automation|plan-closeout|task-context|eslint-readability|workspace-graph|workspace-automation/
  )
  assert.equal(lint.mode, 'files')
  assert.deepEqual(lint.inputs, [
    'scripts/ci-scope.mjs',
    'scripts/validation-checks.mjs'
  ])
  assert.equal(naming.mode, 'files')
  assert.doesNotMatch(
    fs.readFileSync('.github/workflows/main.yml', 'utf8'),
    /node --test .*cloudflare/
  )
})

test('test inventory checks the Agent registration without running the Agent evaluation suite', () => {
  const checks = planFor(['scripts/run-repository-tests.mjs']).checks

  assert.ok(
    checks.repositoryScripts.tests.includes(
      'scripts/__tests__/workflow-definition.test.mjs'
    )
  )
  assert.ok(
    !checks.repositoryScripts.tests.some((file) => file.includes('agent-evals'))
  )
  assert.ok(
    planFor([
      'scripts/agent-evals/catalog.mjs'
    ]).checks.repositoryScripts.tests.includes(
      'scripts/agent-evals/__tests__/engine.test.mjs'
    )
  )
})

test('shared installation follows selected tools, products, unknown tests and cadence', async () => {
  const { checkInstall } = await import('../ci/ci-script-selection.cjs')
  const plan = planFor([
    '.github/workflows/main.yml',
    'scripts/run-ci-checks.mjs'
  ])

  assert.equal(checkInstall(plan), 'tools')
  const scripts = plan.checks.repositoryScripts

  scripts.tests.push('scripts/__tests__/unregistered.test.mjs')
  assert.equal(checkInstall(plan), 'project')
  scripts.tests.pop()
  for (const guard of [
    'securityAudit',
    'dependencyValidation',
    'turboValidation',
    'frameworkDeclarations',
    'lint'
  ]) {
    const changed = structuredClone(plan)

    changed.checks[guard].mode = 'full'
    assert.equal(checkInstall(changed), 'project', guard)
  }

  assert.equal(
    checkInstall(planFor(['apps/asyra-design/src/main.tsx'])),
    'tools'
  )
  const sourcePlan = planFor(['apps/asyra-design/src/main.tsx'])

  sourcePlan.checks.dependencyValidation.directories = []
  assert.equal(checkInstall(sourcePlan), 'project')
  assert.equal(checkInstall(planFor([], 'weekly')), 'project')
  assert.equal(checkInstall(planFor([])), 'none')
})

test('only selected runner configuration tests request their runtime workspaces', async () => {
  const { checkInstall, toolWorkspaces } =
    await import('../ci/ci-script-selection.cjs')
  const rootName = JSON.parse(fs.readFileSync('package.json', 'utf8')).name
  const runner = 'scripts/__tests__/vitest-config.test.mjs'
  const display = 'scripts/__tests__/bim-display.test.mjs'
  const ordinary = planFor(['.github/workflows/main.yml'])
  const selected = ordinary.checks.repositoryScripts.tests

  assert.ok(!selected.includes(runner) && !selected.includes(display))
  assert.deepEqual(toolWorkspaces(ordinary), [rootName])
  const bim = planFor(['apps/asyra-bim/playwright.ci.config.ts'])

  assert.equal(checkInstall(bim), 'tools')
  assert.ok(bim.checks.repositoryScripts.tests.includes(display))
  assert.deepEqual(toolWorkspaces(bim), [rootName, '@asyra/asyra-bim'])
  const both = planFor([display, runner])

  assert.equal(checkInstall(both), 'tools')
  assert.deepEqual(toolWorkspaces(both), [
    rootName,
    '@asyra/asyra-bim',
    '@asyra/factory'
  ])
  assert.ok(
    planFor([
      'apps/asyra-office/vitest.config.ts'
    ]).checks.repositoryScripts.tests.includes(runner)
  )
})

test('shared routing sends only the changed workspace to the dependency validator', () => {
  const plan = planFor(['apps/asyra-design/src/main.tsx'])
  const selection = plan.checks.dependencyValidation

  assert.equal(selection.mode, 'workspaces')
  assert.deepEqual(selection.directories, ['apps/asyra-design'])
  const commands = validationCheckCommands(
    { executionPlan: plan, unresolved: [], workspaceMatrix: [], e2eSuites: [] },
    'tmp',
    process.cwd(),
    {}
  )
  const command = commands.find((c) => c.id === 'dependencies')

  assert.deepEqual(command.args, [
    'scripts/deps-validate.js',
    '--workspace',
    'apps/asyra-design'
  ])
  assert.equal(plan.checks.lint.mode, 'files')
  assert.equal(plan.checks.naming.mode, 'files')
})

test('shared routing preserves complete scheduled checks and explicit rule owners', () => {
  for (const cadence of ['daily', 'weekly', 'full', 'release']) {
    const { checks } = planFor([], cadence)

    for (const name of [
      'lint',
      'repositoryScripts',
      'naming',
      'dependencyValidation',
      'turboValidation',
      'securityAudit'
    ]) {
      const expected =
        cadence === 'daily' && name === 'repositoryScripts' ? 'files' : 'full'

      assert.equal(checks[name].mode, expected, cadence + ' ' + name)
    }
  }

  const selected = (file) => planFor([file]).checks.repositoryScripts.tests

  assert.ok(
    selected('turbo.json').includes(
      'scripts/__tests__/workspace-graph.test.mjs'
    )
  )
  assert.ok(
    selected('scripts/security-audit.mjs').includes(
      'scripts/__tests__/security-audit.test.mjs'
    )
  )
  assert.ok(
    selected('scripts/deps-validate.js').includes(
      'scripts/__tests__/deps-validate.test.mjs'
    )
  )
  assert.ok(
    selected('.github/workflows/site-cloudflare.yml').includes(
      '.github/__tests__/site-cloudflare.test.mjs'
    )
  )
  assert.equal(
    planFor(['scripts/__tests__/workspace-graph.test.mjs']).checks
      .turboValidation.mode,
    'full'
  )
  assert.equal(planFor(['eslint.config.mjs']).checks.lint.mode, 'full')
  assert.equal(
    planFor(['docs/ai/framework/PLANS.md']).checks.lint.mode,
    'not-selected'
  )
})

test('shared routing rejects implicit full commands when selection was skipped', () => {
  assert.throws(
    () =>
      runRepositoryScripts(
        { mode: 'not-selected', inputs: [], command: 'test:scripts:ci' },
        () => assert.fail('Unexpected test command')
      ),
    /selection|selected/
  )
})

test('file lint invokes ESLint with literal files only and rejects missing coverage or widening', async () => {
  const { runFileLint } = await import('../run-ci-checks.mjs')
  const selected = 'scripts/ci-scope.mjs'
  const absent = 'scripts/removed-from-this-checkout.mjs'
  const ignored = 'scripts/ci-cadence.mjs'
  const inputs = [selected, absent, ignored]
  const calls = []
  const eslint = {
    isPathIgnored: async (file) => file.endsWith(ignored),

    calculateConfigForFile: async () => ({}),

    lintFiles: async (files) => {
      calls.push(files)

      return files.map((filePath) => ({
        filePath,
        errorCount: 0,
        warningCount: 0
      }))
    }
  }
  const scope = { mode: 'files', inputs }
  const result = await runFileLint(scope, eslint)

  assert.deepEqual(calls, [[process.cwd() + '/' + selected]])
  assert.deepEqual(result.executedFiles, [selected])
  assert.deepEqual(result.excludedFiles, [ignored, absent].sort())
  assert.equal(
    (await runFileLint({ mode: 'files', inputs: [absent] }, eslint)).status,
    'not-selected'
  )
  for (const bad of [
    [],
    ['.'],
    ['../escape'],
    [selected, selected],
    ['scripts']
  ]) {
    await assert.rejects(runFileLint({ mode: 'files', inputs: bad }, eslint))
  }

  assert.equal(calls.length, 1)
  eslint.lintFiles = async () => []
  await assert.rejects(runFileLint(scope, eslint), /coverage/)
})

test('authored checks reject new home paths without reading unrelated existing violations', async () => {
  const { checkHomePaths } = await import('../ci/authored-files.mjs')
  const calls = []

  const read = (file) => {
    calls.push(file)

    return Buffer.from(
      file.endsWith('new.md')
        ? 'new content'
        : ['', 'Users', 'account', 'old'].join('/')
    )
  }

  assert.deepEqual(checkHomePaths(['new.md'], read), [])
  assert.deepEqual(calls, ['new.md'])
  assert.deepEqual(checkHomePaths(['old.md', 'new.md'], read), ['old.md'])
})

test('shared file lint is not followed by whole workspace ESLint in affected builds', () => {
  const plan = planFor(['apps/asyra-design/src/main.tsx'])
  const app = plan.checks.workspaces.find(
    (entry) => entry.directory === 'apps/asyra-design'
  )

  assert.equal(app.lint.mode, 'not-selected')
  assert.equal(app.lint.reason, 'shared-file-lint')
  assert.ok(app.buildTask)
})

test('root test runtime changes do not silently admit scheduled scripts on a change', () => {
  const checks = classifyChanges(
    ['package.json'],
    manifests,
    manifests,
    new Map(),
    new Map(),
    [],
    [],
    {
      inputChanges: {
        baseRoot: {},
        headRoot: { devDependencies: { glob: '1.0.0' } }
      }
    }
  ).executionPlan.checks

  assert.equal(checks.repositoryScripts.mode, 'files')
  assert.ok(
    checks.repositoryScripts.tests.includes(
      'scripts/__tests__/deps-validate.test.mjs'
    )
  )
  assert.equal(checks.securityAudit.mode, 'full')
})

test('partial check receipts cannot omit or add files, use a blanket dot or invent a skip', async () => {
  const { default: policy } = await import('../ci/ci-script-selection.cjs')
  const selection = { mode: 'files', inputs: ['a.ts', 'b.ts'] }
  const result = { status: 'passed', executedFiles: ['a.ts', 'b.ts'] }

  assert.equal(policy.matchesFileResults(selection, result), true)
  for (const files of [
    ['a.ts'],
    ['a.ts', 'a.ts'],
    ['.'],
    ['a.ts', 'b.ts', 'c.ts']
  ]) {
    assert.equal(
      policy.matchesFileResults(selection, { ...result, executedFiles: files }),
      false
    )
  }

  assert.equal(
    policy.matchesFileResults(selection, {
      status: 'not-selected',
      reason: 'no-applicable-files',
      executedFiles: []
    }),
    false
  )
})

test('dependency selections cannot broaden into a root scan or omit a changed owner', () => {
  const plan = planFor([
    'apps/asyra-design/src/main.tsx',
    'apps/asyra-sim/src/main.tsx'
  ])
  const selection = plan.checks.dependencyValidation

  const commands = () =>
    validationCheckCommands(
      {
        executionPlan: plan,
        unresolved: [],
        workspaceMatrix: [],
        e2eSuites: []
      },
      'tmp',
      process.cwd(),
      {}
    )

  assert.equal(selection.mode, 'workspaces')
  for (const directories of [
    [],
    ['apps/asyra-design'],
    ['apps'],
    ['.'],
    ['apps/asyra-design', 'apps/asyra-design']
  ]) {
    selection.directories = directories
    assert.throws(commands, /dependency workspace selection/)
  }
})

test('direct naming test edits use one naming owner and never add a second repository test invocation', () => {
  const plan = planFor(['scripts/__tests__/display-name-separators.test.mjs'])

  assert.equal(plan.checks.naming.mode, 'full')
  assert.equal(plan.checks.repositoryScripts.mode, 'not-selected')
})

test('a graph contract cannot run through a skipped graph guard', () => {
  const plan = planFor(['turbo.json'])

  validateExecutionPlan(plan)
  plan.checks.turboValidation = { mode: 'not-selected', inputs: [] }
  assert.throws(() => validateExecutionPlan(plan), /graph/i)
})

for (const workflow of [
  'main',
  'fieldscope-profile',
  'e2e',
  'production-artifacts'
]) {
  test(
    workflow + ' workflow delegates full validation to shared guards',
    () => {
      const lines = fs
        .readFileSync('.github/workflows/' + workflow + '.yml', 'utf8')
        .split('\n')

      assert.deepEqual(
        lines.filter((line) =>
          /\byarn (?:gen:turbo:check|react:build|build:production-artifacts|test:scripts|lint(?::naming)?|security:audit|deps:validate)(?:\s|$)|node scripts\/gen-turbo\.js/.test(
            line
          )
        ),
        []
      )
      if (workflow === 'e2e') {
        assert.equal(
          lines.filter((line) =>
            line.includes(
              'yarn turbo run react:build --filter=@asyra/asyra-design... --concurrency=2'
            )
          ).length,
          2
        )
        assert.ok(
          lines.some((line) => line.includes("E2E_DESIGN_BUILT: 'true'"))
        )
      }
    }
  )
}

test('a patched Turbo dependency admits the graph guard alongside its contract', () => {
  const patch = '.yarn/patches/turbo.patch'
  const root = { devDependencies: { turbo: '1.0.0' } }
  const lock =
    '__metadata:\n  version: 8\n\n"root@workspace:.":\n  dependencies:\n    turbo: "patch:./.yarn/patches/turbo.patch"\n\n"turbo@patch:./.yarn/patches/turbo.patch":\n  version: 1.0.0\n'
  const scope = classifyChanges(
    [patch],
    manifests,
    manifests,
    new Map(),
    new Map(),
    [],
    [],
    {
      inputChanges: {
        baseRoot: root,
        headRoot: root,
        baseLock: lock,
        headLock: lock
      }
    }
  )
  const checks = scope.executionPlan.checks

  assert.deepEqual(scope.unknownPaths, [])
  assert.ok(
    checks.repositoryScripts.tests.includes(
      'scripts/__tests__/workspace-graph.test.mjs'
    )
  )
  assert.deepEqual(checks.turboValidation, { mode: 'full', inputs: [patch] })
})

test('a scoped script selection cannot run the dedicated naming tests', () => {
  const plan = planFor(['scripts/ci-scope.mjs'])

  plan.checks.repositoryScripts.tests.push(
    'scripts/__tests__/brand-neutral-code.test.mjs'
  )
  assert.throws(() => validateExecutionPlan(plan), /selection|naming/)
})

test('the default file lint adapter loads the root policy for literal inputs', async () => {
  const { runFileLint } = await import('../run-ci-checks.mjs')
  const inputs = ['scripts/ci/shared-guards.mjs']
  const result = await runFileLint({ mode: 'files', inputs })

  assert.deepEqual(result, {
    status: 'passed',
    executedFiles: inputs,
    excludedFiles: []
  })
})

test('PR full lint overlaps independent scripts and retains both failed outcomes', async () => {
  const { executeCheck } = await import('../run-ci-checks.mjs')
  const plan = planFor(['eslint.config.js', 'scripts/ci-scope.mjs'])
  const calls = []
  const lint = Promise.withResolvers()

  assert.equal(plan.checks.lint.mode, 'full')
  assert.equal(plan.checks.repositoryScripts.mode, 'files')
  const runners = {
    lint: () => {
      calls.push('lint')

      return lint.promise
    },

    repositoryScripts: () => {
      calls.push('scripts')
      throw new Error('script rejection')
    },

    naming: () => {
      calls.push('naming')

      return { status: 'passed' }
    }
  }
  const running = executeCheck(plan, 'lint', runners)
  const scripts = await executeCheck(plan, 'repositoryScripts', runners)
  const started = [...calls]
  const naming = await executeCheck(plan, 'naming', runners)

  lint.reject(new Error('lint rejection'))
  const result = await running

  assert.deepEqual(started, ['lint', 'scripts'])
  assert.deepEqual(calls, ['lint', 'scripts', 'naming'])
  assert.equal(result.checks.lint.status, 'failed')
  assert.equal(scripts.checks.repositoryScripts.status, 'failed')
  assert.equal(naming.checks.naming.status, 'passed')
})
