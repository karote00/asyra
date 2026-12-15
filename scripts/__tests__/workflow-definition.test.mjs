import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { runInNewContext } from 'node:vm'
import yaml from 'js-yaml'
import ts from 'typescript'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readJSON = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8'))

const readText = (relativePath) =>
  fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8')

test('scope parser install executes with pinned Yarn and skips lifecycle builds', (t) => {
  const workflow = yaml.load(readText('.github/workflows/main.yml'))
  const step = workflow.jobs.scope.steps.find(
    (entry) => entry.name === 'Install declared parser dependencies'
  )

  assert.ok(step)
  const command = step.run.match(/(?:^|&&\s*)yarn (install\b[^\n]*)$/)

  assert.ok(command, 'Expected the actual scope Yarn install command')
  const args = command[1].trim().split(/\s+/)

  assert.ok(args.includes('--immutable'))
  const fixtureRoot = path.join(repositoryRoot, 'tmp/workflow-install')

  fs.mkdirSync(fixtureRoot, { recursive: true })
  const fixture = fs.mkdtempSync(path.join(fixtureRoot, 'parser-'))

  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }))
  fs.writeFileSync(path.join(fixture, 'yarn.lock'), '')
  const packageManager = readJSON('package.json').packageManager

  fs.writeFileSync(
    path.join(fixture, 'package.json'),
    JSON.stringify({
      name: 'scope-admission-fixture',
      private: true,
      packageManager,
      scripts: {
        postinstall: `node -e "require('fs').writeFileSync('build-ran', 'yes')"`
      }
    })
  )
  fs.writeFileSync(
    path.join(fixture, '.yarnrc.yml'),
    'nodeLinker: node-modules\n'
  )

  const execute = (argv) =>
    spawnSync('yarn', argv, {
      cwd: fixture,
      encoding: 'utf8',
      timeout: 30000,
      env: {
        ...process.env,
        COREPACK_ENABLE_NETWORK: '0',
        YARN_ENABLE_NETWORK: '0',
        YARN_ENABLE_GLOBAL_CACHE: '0',
        YARN_ENABLE_IMMUTABLE_INSTALLS: '0',
        YARN_ENABLE_TELEMETRY: '0',
        YARN_ENABLE_SCRIPTS: '1',
        YARN_GLOBAL_FOLDER: path.join(fixture, 'global'),
        YARN_CACHE_FOLDER: path.join(fixture, 'cache')
      }
    })

  const version = execute(['--version'])

  assert.equal(version.status, 0, version.stderr)
  assert.equal(`yarn@${version.stdout.trim()}`, packageManager)
  // Prepare a lockfile without linking or running the fixture's lifecycle script.
  const prepare = execute(['install', '--mode=update-lockfile'])

  assert.equal(prepare.status, 0, prepare.stdout + prepare.stderr)
  const lockfile = fs.readFileSync(path.join(fixture, 'yarn.lock'), 'utf8')
  const install = execute(args)

  assert.equal(install.status, 0, install.stdout + install.stderr)
  assert.equal(
    fs.readFileSync(path.join(fixture, 'yarn.lock'), 'utf8'),
    lockfile
  )
  assert.equal(fs.existsSync(path.join(fixture, 'build-ran')), false)
  const ordinary = execute(['install', '--immutable'])

  assert.equal(ordinary.status, 0, ordinary.stdout + ordinary.stderr)
  assert.equal(fs.readFileSync(path.join(fixture, 'build-ran'), 'utf8'), 'yes')
})

test('source-only PR classification needs just root tooling and cannot inherit lifecycle builds', async () => {
  const { parserInstall } = await import('../ci-scope.mjs')
  const workspaces = ['apps/asyra-design']
  const source = 'apps/asyra-design/src/main.tsx'

  const select = (
    paths,
    cadence = 'change',
    manifest = readJSON('package.json')
  ) => parserInstall(paths, cadence, workspaces, manifest)

  assert.equal(select([source]), 'tools')
  assert.equal(select(['scripts/ci-scope.mjs']), 'tools')
  assert.equal(select(['docs/README.md']), 'none')
  assert.equal(select(['packages/demo/src/__tests__/unit.test.ts']), 'tools')
  assert.equal(select([], 'daily'), 'project')
  for (const input of [
    'package.json',
    'apps/asyra-design/package.json',
    'yarn.lock',
    '.yarnrc.yml',
    '.yarn/patches/patch.patch'
  ]) {
    assert.equal(select([input, source]), 'project')
  }

  for (const hook of ['preinstall', 'install', 'postinstall']) {
    assert.equal(
      select([source], 'change', { scripts: { [hook]: 'node task' } }),
      'project'
    )
  }

  const scope = yaml.load(readText('.github/workflows/main.yml')).jobs.scope
  const tools = scope.steps.find((s) => s.run?.includes('workspaces focus'))

  assert.match(tools.if, /parser.outputs.install == 'tools'/)
  assert.equal(tools.env.YARN_ENABLE_SCRIPTS, 'false')
  assert.match(
    scope.steps.find((s) => s.name === 'Install declared parser dependencies')
      .if,
    /parser.outputs.install == 'project'/
  )
})

test('GitHub Actions use least privilege and immutable action revisions', () => {
  const workflowPaths = [
    '.github/workflows/main.yml',
    '.github/workflows/e2e.yml'
  ]

  for (const workflowPath of workflowPaths) {
    const workflow = readText(workflowPath)

    assert.match(workflow, /^permissions:\n {2}contents: read$/m, workflowPath)
    for (const line of workflow.match(/^\s*-?\s*uses:\s*\S+$/gm) ?? []) {
      if (
        /^uses: \.\/\.github\/workflows\/[a-z0-9-]+\.yml$/.test(line.trim())
      ) {
        assert.equal(workflowPath, '.github/workflows/main.yml')
        assert.match(
          readText(line.trim().slice('uses: ./'.length)),
          /^ {2}workflow_call:/m
        )
      } else {
        assert.match(line, /@[0-9a-f]{40}(?:\s+#.*)?$/u, line)
      }
    }
  }

  const dependabot = readText('.github/dependabot.yml')

  assert.match(dependabot, /package-ecosystem: ['"]github-actions['"]/)
  assert.match(dependabot, /directory: ['"]\/['"]/)
  assert.match(dependabot, /interval: ['"]weekly['"]/)
})

test('PR workflows skip Draft jobs and run when the PR becomes ready', () => {
  for (const workflowPath of [
    '.github/workflows/main.yml',
    '.github/workflows/e2e.yml'
  ]) {
    const workflow = readText(workflowPath)
    const eventOwner =
      workflowPath === '.github/workflows/e2e.yml'
        ? readText('.github/workflows/main.yml')
        : workflow

    if (workflowPath === '.github/workflows/e2e.yml') {
      assert.match(workflow, /^ {2}workflow_call:/m)
      assert.doesNotMatch(workflow, /^ {2}pull_request:/m)
    }

    const events = eventOwner.match(/pull_request:\n\s+types: \[([^\]]+)\]/)[1]

    for (const event of [
      'opened',
      'synchronize',
      'reopened',
      'ready_for_review'
    ]) {
      assert.ok(events.split(', ').includes(event), `${workflowPath}: ${event}`)
    }

    for (const [name, job] of Object.entries(yaml.load(workflow).jobs)) {
      const condition = job.if ?? ''
      // An unconditional exclusion joined only by AND also excludes all drafts.
      const excludesPullRequests =
        (condition
          .replace(/^\$\{\{\s*/, '')
          .startsWith("github.event_name != 'pull_request' &&") ||
          condition.startsWith("${{ github.event_name == 'push' &&")) &&
        !condition.includes('||')

      assert.ok(
        excludesPullRequests ||
          condition.includes('github.event.pull_request.draft == false'),
        workflowPath + ' - ' + name
      )
    }
  }
})

test('Draft filtering preserves ready events and ignores label changes', () => {
  const ci = readText('.github/workflows/main.yml')
  const e2e = readText('.github/workflows/e2e.yml')

  assert.doesNotMatch(ci, /^ {2}push:/m)
  assert.doesNotMatch(ci, /types: \[[^\]]*labeled/)
  assert.match(e2e, /^ {2}workflow_dispatch:/m)
  assert.doesNotMatch(e2e, /^ {2}schedule:/m)
  assert.deepEqual(
    yaml.load(readText('.github/workflows/daily.yml')).on.schedule,
    [{ cron: '0 21 * * *' }]
  )
})

test('CI schedules discovered workspaces through one bounded build-then-test matrix', () => {
  const workflow = readText('.github/workflows/main.yml')
  const scripts = readJSON('package.json').scripts

  assert.match(workflow, /node scripts\/validation-checks\.mjs --check shared/)
  assert.match(
    workflow,
    /workspace: \$\{\{ fromJson\(needs\.scope\.outputs\.workspace_matrix\) \}\}/
  )
  assert.match(
    workflow,
    /run: node scripts\/validation-checks\.mjs --check "\$VALIDATION_WORKSPACE"/
  )
  assert.doesNotMatch(workflow, /yarn turbo run test:ci react:build/)
  const jobs = workflow.split('\njobs:\n')[1].split(/(?=^ {2}[\w-]+:\n)/m)
  const workspaceJob = jobs.find((block) =>
    block.startsWith('  workspace-validation:')
  )

  assert.ok(workspaceJob)
  const jobName = workspaceJob.match(/^ {4}name: (.+)$/m)?.[1]

  assert.equal(jobName, '${{ matrix.workspace.directory }}')
  assert.doesNotMatch(
    jobName,
    /matrix\.workspace\.(?:buildTask|testTask|artifactId)/
  )
  assert.match(workspaceJob, /strategy:\n\s+fail-fast: false/)
  assert.match(workspaceJob, /max-parallel: 4/)
  const jobMinutes =
    "vars.TEST_JOB_MINUTES || (matrix.workspace.directory == 'apps/asyra-sim' && inputs.cadence != '' && '40') || '30'"

  assert.ok(
    workspaceJob.includes(
      'timeout-minutes: ${{ fromJSON(' + jobMinutes + ') }}'
    )
  )
  assert.ok(
    workspaceJob.includes('TEST_JOB_MINUTES: ${{ ' + jobMinutes + ' }}')
  )
  assert.match(workspaceJob, /name: Record original test job deadline/)
  assert.match(
    workspaceJob,
    /python3 apps\/asyra-sim\/scripts\/supervise-tests\.py --init-ci/
  )
  assert.match(workspaceJob, /name: Report test supervision/)
  assert.match(workspaceJob, /actions\/upload-artifact@/)
  assert.equal(
    scripts['test:workspaces:ci'],
    'yarn lint:naming && yarn test:scripts:ci && turbo run test:ci --concurrency=2'
  )
  assert.doesNotMatch(
    workspaceJob,
    /Install Chromium for selected workspace E2E/
  )
  assert.match(workspaceJob, /name: Build then test the selected workspace/)
  assert.match(
    workspaceJob,
    /id: workspace-checks[\s\S]*?run: node scripts\/validation-checks\.mjs --check "\$VALIDATION_WORKSPACE"/
  )
  const diagnosticsStep = workspaceJob
    .split(/(?=^ {6}- name: )/m)
    .find((block) =>
      block.includes('name: Upload failed workspace E2E diagnostics')
    )

  assert.ok(diagnosticsStep)
  assert.match(
    diagnosticsStep,
    /if: always\(\) && steps\.workspace-checks\.outcome == 'failure'/
  )
  assert.match(
    diagnosticsStep,
    /name: workspace-e2e-diagnostics-\$\{\{ matrix\.workspace\.artifactId \}\}/
  )
  assert.match(
    diagnosticsStep,
    /\.ci-workspace-results\/\$\{\{ matrix\.workspace\.artifactId \}\}\*\.playwright\.json/
  )
  assert.match(
    diagnosticsStep,
    /\$\{\{ matrix\.workspace\.directory \}\}\/test-results\//
  )
  const upload = yaml
    .load(workflow)
    .jobs['workspace-validation'].steps.find(
      (step) => step.name === 'Upload this workspace result'
    )

  assert.equal(upload.if, 'always()')
  assert.equal(
    upload.with.name,
    'workspace-result-${{ matrix.workspace.artifactId }}'
  )
  assert.equal(
    upload.with.path,
    ".ci-workspace-results/${{ matrix.workspace.combined && '*' || matrix.workspace.artifactId }}.json"
  )
  assert.equal(upload.with['if-no-files-found'], 'error')
  assert.equal(upload.with['include-hidden-files'], true)
})

test('standard manifest E2E owners use the runner Chrome in CI and locally', () => {
  const workflow = readText('.github/workflows/main.yml')

  assert.doesNotMatch(workflow, /playwright install --with-deps chromium/)
  const workspaceRunner = readText('scripts/ci/run-browser-workspace.mjs')

  assert.match(workspaceRunner, /PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath/)
  assert.match(workspaceRunner, /reportReadSuccessfully = false/)
  const source = ts.createSourceFile(
    'run-browser-workspace.mjs',
    workspaceRunner,
    ts.ScriptTarget.Latest,
    true
  )
  const cleanupBlocks = []

  const visit = (node) => {
    if (
      ts.isTryStatement(node) &&
      node.finallyBlock?.getText(source).includes('reportReadSuccessfully')
    ) {
      cleanupBlocks.push(node.finallyBlock.getText(source))
    }

    ts.forEachChild(node, visit)
  }

  visit(source)
  assert.equal(cleanupBlocks.length, 1)
  for (const reportReadSuccessfully of [true, false]) {
    const removed = []
    const diagnostics = []

    runInNewContext(cleanupBlocks[0], {
      reportReadSuccessfully,
      reportPath: 'report.json',
      fs: { rmSync: (file, options) => removed.push([file, options.force]) },
      console: { error: (message) => diagnostics.push(message) }
    })

    assert.deepEqual(
      removed,
      reportReadSuccessfully ? [['report.json', true]] : []
    )
    assert.deepEqual(
      diagnostics,
      reportReadSuccessfully
        ? []
        : ['Preserving failed Playwright report: report.json']
    )
  }

  assert.match(workspaceRunner, /Preserving failed Playwright report/)
  assert.doesNotMatch(workspaceRunner, /PLAYWRIGHT_JSON_OUTPUT_NAME/)
  const workspaces = [
    ['apps/asyra-framework-site', 'test:e2e:ci'],
    ['apps/asyra-sim', 'test:e2e:ci'],
    ['apps/asyra-fieldscope', 'test:e2e:ci'],
    ['apps/starter-app', 'test:e2e:ci']
  ]

  for (const [directory, task] of workspaces) {
    const manifest = readJSON(`${directory}/package.json`)
    const config = readText(`${directory}/playwright.config.ts`)

    assert.ok(manifest.scripts[task], `${directory} must expose ${task}`)
    assert.match(config, /channel:\s*'chrome'/, directory)
  }
})

test('Sim CI browser owner uses the bounded documented group runner', () => {
  const sim = readJSON('apps/asyra-sim/package.json')
  const config = readText('apps/asyra-sim/playwright.config.ts')
  const groups = readText('apps/asyra-sim/scripts/e2e-ci-groups.mjs')
  const runner = readText('apps/asyra-sim/scripts/run-e2e-ci.mjs')
  const strategy = readText(
    'docs/ai/apps/asyra-sim/validation/TEST_STRATEGY.md'
  )

  assert.equal(
    sim.scripts['test:e2e:ci'],
    'APP_URL=http://127.0.0.1:5174 node scripts/run-e2e-ci.mjs'
  )
  assert.match(config, /globalTimeout:\s*180_000/)
  assert.match(groups, /CI_E2E_GROUPS/)
  assert.match(groups, /collectBrowserSpecFiles/)
  assert.match(groups, /mergePlaywrightReports/)
  assert.match(runner, /CI_E2E_GROUPS/)
  assert.match(runner, /PLAYWRIGHT_JSON_OUTPUT_FILE/)
  assert.match(runner, /process\.env\.RUNNER_TEMP/)
  assert.match(runner, /for \(const group of selectedGroups\)/)
  assert.match(runner, /selectBrowserGroups\(process\.argv\.slice\(2\)\)/)
  assert.match(runner, /groupFailures\.push/)
  assert.doesNotMatch(runner, /if \(groupFailures\.length\) break/)
  assert.match(
    strategy,
    /standard CI browser owner runs the complete Playwright inventory in six/
  )
})

test('CI, E2E, and release validation own their bounded integration gates', () => {
  const collaboration = readJSON('packages/collaboration/package.json')
  const designViteConfig = readText('apps/asyra-design/vite.config.ts')
  const ci = readText('.github/workflows/main.yml')
  const e2e = readText('.github/workflows/e2e.yml')
  const releaseValidation = readText('scripts/release-validate.js')

  assert.equal(collaboration.scripts.clean, 'rm -rf dist')
  assert.match(designViteConfig, /outDir:\s*['"]dist\/frontend['"]/)
  assert.doesNotMatch(designViteConfig, /outDir:\s*['"]\.\.\/\.\.\/dist['"]/)
  assert.match(ci, /node scripts\/validation-checks\.mjs --check build-graph/)
  assert.match(ci, /node scripts\/validation-checks\.mjs --check dependencies/)
  assert.doesNotMatch(ci, /yarn changeset:pr:check/)
  assert.doesNotMatch(ci, /yarn release:app:check/)
  assert.match(e2e, /test:e2e:collaboration/)
  assert.match(releaseValidation, /yarn release:app:check --prod=\$\{appName\}/)
})

test('development CI does not execute publication readiness or release notes checks', () => {
  const ci = readText('.github/workflows/main.yml')

  assert.doesNotMatch(
    ci,
    /yarn (?:release:packages|release:consumer|release:records|docs:updates:check)/
  )
  assert.doesNotMatch(ci, /control-plane\/cli\.cjs (?:prove|candidate)/)
})
test('PR CI serializes revisions and cancels every obsolete job', () => {
  const workflow = yaml.load(readText('.github/workflows/main.yml'))

  assert.equal(
    workflow.concurrency.group,
    'ci-${{ inputs.cadence || github.workflow }}-${{ github.event.pull_request.number || github.ref }}'
  )
  assert.equal(
    workflow.concurrency['cancel-in-progress'],
    "${{ github.event_name == 'pull_request' }}"
  )

  const visit = (workflowPath) => {
    const current = yaml.load(readText(workflowPath))

    for (const [name, job] of Object.entries(current.jobs)) {
      const condition = job.if ?? ''

      // Without an explicit status function GitHub applies success(), which
      // becomes false on cancellation. Explicit status gates must opt out too.
      if (/\b(?:always|success|failure|cancelled)\(/u.test(condition)) {
        assert.doesNotMatch(
          condition,
          /\balways\(/u,
          `${workflowPath}: ${name}`
        )
        assert.match(condition, /!cancelled\(\)/u, `${workflowPath}: ${name}`)
      }

      if (job.uses?.startsWith('./.github/workflows/')) {
        visit(job.uses.slice(2))
      }
    }
  }

  visit('.github/workflows/main.yml')
})

test('CI aggregates still report failed or skipped dependencies but stop on cancellation', () => {
  const workflow = yaml.load(readText('.github/workflows/main.yml'))

  for (const name of [
    'production-artifact-tests',
    'e2e-tests',
    'collaboration-e2e-tests',
    'validate'
  ]) {
    const check =
      workflow.jobs[name].name?.replace(/^\$\{\{\s*|\s*\}\}$/gu, '') ??
      JSON.stringify(name)

    for (const [event_name, draft] of [
      ['pull_request', true],
      ['pull_request', false],
      ['workflow_dispatch', false]
    ]) {
      const label = runInNewContext(check, {
        github: { event_name, event: { pull_request: { draft } } }
      })

      assert.equal(
        label === name,
        event_name === 'pull_request' && !draft,
        name
      )
    }

    const expression = workflow.jobs[name].if.replace(
      /^\$\{\{\s*|\s*\}\}$/gu,
      ''
    )

    for (const dependencyResult of ['success', 'failure', 'skipped']) {
      for (const cancelled of [false, true]) {
        const result = runInNewContext(expression, {
          github: {
            event_name: 'pull_request',
            event: { pull_request: { draft: false } }
          },

          always: () => true,

          success: () => !cancelled && dependencyResult === 'success',

          failure: () => dependencyResult === 'failure',

          cancelled: () => cancelled
        })

        assert.equal(
          result,
          !cancelled,
          `${name}: ${dependencyResult}, cancelled=${cancelled}`
        )
      }
    }
  }
})

test('functional E2E installs its declared recording runtime before starting tests', () => {
  const workflow = yaml.load(readText('.github/workflows/e2e.yml'))
  const job = workflow.jobs['e2e-tests']
  const installCommand =
    'yarn workspace @asyra/asyra-design exec playwright install ffmpeg'
  const installs = job.steps.filter((step) => step.run === installCommand)

  assert.equal(installs.length, 1)
  assert.equal(
    job.env.PLAYWRIGHT_BROWSERS_PATH,
    '${{ github.workspace }}/tmp/playwright-runtime'
  )
  const dependencies = job.steps.findIndex(
    (step) => step.run === 'yarn install --immutable'
  )
  const install = job.steps.indexOf(installs[0])
  const execute = job.steps.findIndex(
    (step) => step.run === 'bash scripts/run-e2e.sh'
  )

  assert.ok(dependencies >= 0 && dependencies < install && install < execute)
  for (const step of job.steps) {
    assert.equal(step.env?.PLAYWRIGHT_BROWSERS_PATH, undefined)
  }
})

test('E2E automation cancels superseded runs and uses runner Chrome', () => {
  const e2e = readText('.github/workflows/e2e.yml')
  const workflowDirectory = path.join(repositoryRoot, '.github', 'workflows')
  const allWorkflows = fs
    .readdirSync(workflowDirectory)
    .filter((file) => /\.ya?ml$/u.test(file))
    .map((file) => readText(`.github/workflows/${file}`))
    .join('\n')

  assert.match(e2e, /concurrency:/)
  assert.match(
    e2e,
    /group: e2e-\$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}/
  )
  assert.match(e2e, /cancel-in-progress: true/)
  assert.deepEqual(
    allWorkflows
      .split('\n')
      .filter((line) => /playwright\s+install\b/u.test(line))
      .map((line) => line.trim()),
    ['run: yarn workspace @asyra/asyra-design exec playwright install ffmpeg']
  )
  assert.doesNotMatch(
    readText('scripts/run-e2e.sh'),
    /E2E_RENDER_PERFORMANCE_BROWSER/
  )
})

test('ordinary E2E uses the diagnostic-enabled app runtime after the workspace build', () => {
  const runner = readText('scripts/run-e2e.sh')
  const collaborationBuild = runner.indexOf('build:collaboration-server')
  const collaborationStart = runner.indexOf('collaboration:server:start')
  const collaborationReady = runner.indexOf(
    'node scripts/wait-for-http.mjs "$E2E_COLLABORATION_HEALTH_URL" GET 60000'
  )
  const appStart = runner.indexOf('yarn workspace @asyra/asyra-design start')

  assert.doesNotMatch(runner, /yarn react:build/)
  assert.ok(
    runner.includes(
      'yarn turbo run react:build --filter=@asyra/asyra-design... --concurrency=2'
    )
  )
  assert.match(runner, /yarn workspace @asyra\/asyra-design start/)
  assert.doesNotMatch(runner, /workspace @asyra\/asyra-design preview/)
  assert.ok(
    collaborationBuild >= 0,
    'ordinary E2E must build its collaboration server'
  )
  assert.ok(
    collaborationStart > collaborationBuild,
    'ordinary E2E must start collaboration after its server build'
  )
  assert.ok(
    collaborationReady > collaborationStart,
    'ordinary E2E must wait for collaboration before App startup'
  )
  assert.match(
    runner,
    /node scripts\/wait-for-http\.mjs "\$E2E_COLLABORATION_HEALTH_URL" GET 60000/,
    'Collaboration readiness must use the server GET-only health contract'
  )
  assert.equal(
    (runner.match(/node scripts\/wait-for-http\.mjs/g) ?? []).length,
    3
  )
  assert.doesNotMatch(runner, /wait-on/)
  assert.ok(
    appStart > collaborationReady,
    'ordinary E2E must start the App only after collaboration is ready'
  )
  assert.match(runner, /E2E_COLLABORATION_SERVER_PID/)
  assert.match(runner, /kill "\$E2E_COLLABORATION_SERVER_PID"/)
})

test('render timing limits are observations while deterministic work stays blocking', () => {
  const render = readText(
    'apps/asyra-design/e2e/render-delta-performance.spec.ts'
  )
  const contracts = readText('apps/asyra-design/e2e/render-contracts.mjs')
  const mechanical = readText(
    'apps/asyra-sim/e2e/__tests__/mechanical-review.spec.ts'
  )

  assert.ok(
    !/PHASE_BUDGETS|CRITICAL_PATH_P95_BUDGET_MS|expectPhaseWithinBudget\(/.test(
      render
    ),
    'render timings must not use absolute phase budgets as blockers'
  )
  assert.ok(
    !/strategyGeometryFirstSampleMs\)[\s\S]{0,100}toBeLessThanOrEqual/.test(
      render
    ),
    'first sample timing must remain observational'
  )
  assert.match(render, /RENDER_DELTA_TIMING_OBSERVATION/)
  assert.match(render, /assertRenderDeltaContracts\(summary, SAMPLE_FRAMES\)/)
  assert.match(contracts, /summary\.fullRehydrateCallsDuringDelta, 0/)
  assert.match(contracts, /summary\.renderSnapshotDeltaApplies, sampleFrames/)
  assert.match(
    contracts,
    /summary\.elementSaveCallsDuringDelta <= sampleFrames/
  )
  assert.match(
    contracts,
    /summary\.computedSnapshotCallsDuringDelta <= sampleFrames \+ 1/
  )
  assert.match(contracts, /summary\.strategyGeometrySteadyState\.count/)
  assert.match(render, /geometryStrategyCount\)\.toBe\(0\)/)
  assert.doesNotMatch(mechanical, /metrics\.p95Ms\)\.toBeLessThan\(100\)/)
  assert.match(mechanical, /frame-timing\.json/)
})

test('render contract E2E uses runner Chrome in CI and locally', () => {
  const runner = readText('scripts/run-e2e.sh')

  assert.doesNotMatch(runner, /E2E_RENDER_PERFORMANCE_BROWSER/)
  assert.match(
    runner,
    /yarn workspace @asyra\/asyra-design playwright test --config playwright\.config\.ts e2e\/render-delta-performance\.spec\.ts --workers=1/
  )
  assert.match(runner, /render-contracts/)
  assert.match(
    runner,
    /Running render contracts and collecting timing observations/
  )
  assert.match(
    runner,
    /E2E_SKIP_PERFORMANCE=true .*yarn test:e2e:asyra-design --reporter=line,json "\$@"/
  )
  assert.doesNotMatch(runner, /test:e2e:status-toast|full\)|E2E_SUITE:-all/)
})

test('maintained E2E configuration excludes the retired balanced correctness gate', () => {
  const e2e = readText('.github/workflows/e2e.yml')
  const workflow = yaml.load(e2e)

  assert.doesNotMatch(
    readText('.github/workflows/main.yml'),
    /balanced_ai_correctness/
  )
  assert.doesNotMatch(
    readText('scripts/ci-relationships.json'),
    /balanced-ai-correctness/
  )
  assert.doesNotMatch(
    e2e,
    /balanced_ai_correctness|BALANCED_AI_CORRECTNESS|balanced-ai-correctness/
  )
  assert.doesNotMatch(
    readText('docs/ai/apps/asyra-design/modules/e2e.md'),
    /RUN_BALANCED_AI_CORRECTNESS|test:e2e:balanced-ai-correctness|balanced-ai-correctness-scope/
  )
  assert.equal(
    fs.existsSync(
      path.join(repositoryRoot, 'scripts/balanced-ai-correctness-scope.mjs')
    ),
    false
  )
  for (const trigger of ['workflow_call', 'workflow_dispatch']) {
    assert.equal(workflow.on[trigger].inputs.selected_suites.type, 'string')
  }

  const run = workflow.jobs['e2e-tests'].steps.find(
    (step) => step.name === 'Run E2E Tests'
  )

  assert.equal(run.run, 'bash scripts/run-e2e.sh')
  assert.equal(run.env.E2E_SUITE, 'functional')
  assert.equal(
    run.env.E2E_REPORT,
    '${{ github.workspace }}/tmp/ci-results/design.json'
  )
})

test('Render contracts and functional E2E have independent required jobs', () => {
  const workflow = readText('.github/workflows/e2e.yml')
  const jobs = workflow.split('\njobs:\n')[1].split(/(?=^ {2}[\w-]+:\n)/m)

  assert.doesNotMatch(workflow, /flow-inspector-board/)
  const renderContracts = jobs.find((job) =>
    job.startsWith('  render-contracts:')
  )
  const functional = jobs.find((job) => job.startsWith('  e2e-tests:'))

  assert.ok(
    renderContracts,
    'render correctness/work contracts must report their own result'
  )
  assert.match(renderContracts, /E2E_SUITE: render-contracts/)
  assert.match(
    renderContracts,
    /Run render contracts and collect timing observations/
  )
  assert.match(functional, /E2E_SUITE: functional/)
  assert.doesNotMatch(functional, /Verify Flow Inspector board/)
  for (const job of [renderContracts, functional]) {
    assert.doesNotMatch(job, /continue-on-error: true/)
    assert.doesNotMatch(job, /^ {4}needs:/m)
  }

  const main = readText('.github/workflows/main.yml')

  assert.match(main, /CI_E2E_RESULT: \$\{\{ needs\.design-e2e\.result \}\}/)
})

test('Design functional E2E reserves job time for setup and evidence upload', () => {
  const job = yaml.load(readText('.github/workflows/e2e.yml')).jobs['e2e-tests']
  const run = job.steps.find((step) => step.env?.E2E_SUITE === 'functional')

  assert.equal(run['timeout-minutes'], 45)
  assert.equal(job['timeout-minutes'] - run['timeout-minutes'], 5)
})

test('formal eval suite is part of the existing repository CI test entry', () => {
  const { scripts } = readJSON('package.json')

  assert.equal(
    scripts['test:agent-evals'],
    'node --test scripts/agent-evals/__tests__/engine.test.mjs'
  )
  assert.ok(
    readJSON('scripts/ci-relationships.json').registeredScriptTests.includes(
      'scripts/agent-evals/__tests__/engine.test.mjs'
    )
  )
  assert.ok(scripts['test:workspaces:ci'].includes('yarn test:scripts:ci'))
})

test('PR jobs fetch only the integration and base, aggregate reads only its owned sources', () => {
  const {
    scope,
    validate,
    'shared-validation': shared
  } = yaml.load(readText('.github/workflows/main.yml')).jobs

  const checkout = (job) =>
    job.steps.find((s) => s.uses?.startsWith('actions/checkout@')).with

  assert.equal(checkout(scope)['fetch-depth'], 3)
  assert.equal(checkout(shared)['fetch-depth'], 2)
  assert.equal(checkout(validate)['persist-credentials'], false)
  assert.deepEqual(checkout(validate)['sparse-checkout'].trim().split('\n'), [
    'scripts',
    'apps/asyra-bim/scripts'
  ])
  const setup = shared.steps.find((s) =>
    s.uses?.startsWith('actions/setup-node@')
  )

  assert.match(setup.with.cache, /shared_install/)
  const focus = shared.steps.find((s) =>
    s.run?.includes('yarn workspaces focus')
  )

  assert.match(focus.env.TOOL_WORKSPACES, /needs.scope.outputs.tool_workspaces/)
  assert.ok(focus.run.includes('yarn workspaces focus "${owners[@]}"'))
  assert.equal(checkout(scope)['sparse-checkout-cone-mode'], false)
  assert.match(
    checkout(shared)['sparse-checkout'],
    /needs.scope.outputs.source_checkout/
  )
  assert.equal(checkout(shared)['sparse-checkout-cone-mode'], false)
  const project = shared.steps.find((s) => s.run === 'yarn install --immutable')

  assert.match(focus.if, /shared_install == 'tools'/)
  assert.match(project.if, /shared_install == 'project'/)
  assert.equal(focus.env.YARN_ENABLE_SCRIPTS, 'false')
  assert.equal(focus.env.YARN_ENABLE_IMMUTABLE_INSTALLS, 'true')
})

test('shared CI builds Framework declarations before public documentation checks', () => {
  const workflow = readText('.github/workflows/main.yml')
  const sharedJob = workflow
    .split('\n  shared-validation:\n')[1]
    .split('\n  workspace-validation:\n')[0]
  const buildStep = sharedJob.indexOf('Build Framework declarations')
  const scriptsTest = sharedJob.indexOf(
    'node scripts/validation-checks.mjs --check shared'
  )

  assert.ok(buildStep >= 0 && buildStep < scriptsTest)
  assert.match(
    sharedJob,
    /node scripts\/validation-checks\.mjs --check declarations/
  )
  assert.ok(
    sharedJob.indexOf('Download CI scope evidence for shared checks') <
      buildStep
  )
  assert.doesNotMatch(
    sharedJob,
    /build:(?:ai-agent-runtime|collaboration|core|factory)/
  )
})

test('Asyra FieldScope selected profile groups are independent and each blocks validation', () => {
  const workflow = yaml.load(readText('.github/workflows/main.yml'))

  for (const group of ['heavy', 'source', 'remaining']) {
    const job = workflow.jobs[`fieldscope-profile-${group}`]

    assert.deepEqual(job.needs, ['scope'])
    assert.equal(job.with.group, group)
    assert.ok(job.with.files.includes(`.${group}`))
    assert.ok(job.if.includes(`.${group}`))
    assert.ok(
      workflow.jobs.validate.needs.includes(`fieldscope-profile-${group}`)
    )
    const gate = workflow.jobs.validate.steps.find(
      (step) =>
        step.name === `Require complete Asyra FieldScope ${group} profiles`
    )

    for (const files of ['[]', '["src/example.profile.test.ts"]']) {
      for (const result of ['success', 'failure', 'cancelled', 'skipped', '']) {
        const run = spawnSync('bash', ['-c', gate.run], {
          env: { ...process.env, PROFILE_FILES: files, PROFILE_RESULT: result }
        })

        assert.equal(
          run.status === 0,
          files === '[]' ? result === 'skipped' : result === 'success'
        )
      }
    }
  }

  const profile = yaml.load(
    readText('.github/workflows/fieldscope-profile.yml')
  )

  assert.match(
    readText('apps/asyra-fieldscope/scripts/supervise-tests.py'),
    /DEFAULT_HARD_STOP_MS = 20 \* 60 \* 1000/u
  )
  assert.ok(
    profile.jobs.profile['timeout-minutes'] > 20 &&
      profile.jobs.profile['timeout-minutes'] <= 30,
    'The bounded job must reserve setup and artifact time around the unchanged 20-minute supervisor deadline'
  )
  assert.equal(profile.on.workflow_call.inputs.files.required, true)
  assert.equal(profile.on.workflow_call.inputs.group.required, true)
  assert.ok(
    profile.jobs.profile.steps.some(
      (step) => step.with?.ref === '${{ github.sha }}'
    )
  )
  assert.ok(
    profile.jobs.profile.steps.some(
      (step) =>
        step.run ===
        'yarn turbo run react:build --filter=@asyra/asyra-fieldscope --concurrency=2'
    )
  )
  const run = profile.jobs.profile.steps.find(
    (step) => step.name === 'Run selected profile group'
  )

  assert.equal(run.env.PROFILE_FILES, '${{ inputs.files }}')
  assert.equal(run.env.PROFILE_GROUP, '${{ inputs.group }}')
})

test('Asyra FieldScope profile failures retain complete bounded supervision artifacts', () => {
  const profile = yaml.load(
    readText('.github/workflows/fieldscope-profile.yml')
  )
  const upload = profile.jobs.profile.steps.find((step) =>
    step.uses?.startsWith('actions/upload-artifact@')
  )

  assert.ok(upload, 'profile diagnostics must survive the ephemeral runner')
  assert.equal(upload.if, 'always()')
  assert.equal(
    upload.with.name,
    'fieldscope-profile-${{ inputs.group }}-${{ strategy.job-index }}'
  )
  assert.equal(
    upload.with.path,
    'apps/asyra-fieldscope/.artifacts/test-supervision/'
  )
  assert.equal(upload.with['include-hidden-files'], true)
})

test('shared CI downloads the scope plan instead of putting large JSON in the environment', () => {
  const job = yaml.load(readText('.github/workflows/main.yml')).jobs[
    'shared-validation'
  ]
  const runIndex = job.steps.findIndex((step) => step.id === 'selected_checks')
  const step = job.steps[runIndex]

  assert.equal(step.env.CI_EXECUTION_PLAN, undefined)
  assert.equal(
    step.env.CI_SCOPE_EVIDENCE_FILE,
    'tmp/ci-scope/ci-scope-evidence.json'
  )
  const downloadIndex = job.steps.findIndex(
    (entry) =>
      entry.uses?.startsWith('actions/download-artifact@') &&
      entry.with?.name === 'ci-scope-evidence'
  )

  assert.ok(downloadIndex >= 0 && downloadIndex < runIndex)
  assert.notEqual(job.steps[downloadIndex]['continue-on-error'], true)
  assert.equal(
    path.posix.join(
      job.steps[downloadIndex].with.path,
      'ci-scope-evidence.json'
    ),
    step.env.CI_SCOPE_EVIDENCE_FILE
  )
  const ignored = spawnSync(
    'git',
    ['check-ignore', '--no-index', step.env.CI_SCOPE_EVIDENCE_FILE],
    { cwd: repositoryRoot, encoding: 'utf8' }
  )

  assert.equal(
    ignored.status,
    0,
    'Generated CI evidence must not be scanned as authored source'
  )
})

test('heavy profile files run in bounded independent jobs without cancelling sibling evidence', () => {
  const profile = yaml.load(
    readText('.github/workflows/fieldscope-profile.yml')
  )

  assert.deepEqual(profile.jobs.profile.strategy, {
    'fail-fast': false,
    'max-parallel': 2,
    matrix: {
      file: "${{ fromJSON(inputs.group == 'heavy' && inputs.files || '[\"\"]') }}"
    }
  })
  const run = profile.jobs.profile.steps.find(
    (step) => step.name === 'Run selected profile group'
  )

  assert.equal(run.env.PROFILE_FILE, '${{ matrix.file }}')
  const script = run.run.split("python3 - <<'PYTHON'\n")[1].split('\nPYTHON')[0]

  for (const selected of [
    '',
    'src/first.profile.test.ts',
    'src/second.profile.test.ts',
    'src/unselected.profile.test.ts'
  ]) {
    const result = spawnSync(
      'python3',
      [
        '-c',
        'import subprocess, json\nsubprocess.run = lambda args, **kwargs: print(json.dumps(args))\n' +
          script
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          PROFILE_GROUP: 'heavy',
          PROFILE_FILES: JSON.stringify([
            'src/first.profile.test.ts',
            'src/second.profile.test.ts'
          ]),
          PROFILE_FILE: selected
        }
      }
    )

    if (selected.includes('unselected')) {
      assert.notEqual(result.status, 0)
      continue
    }

    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(JSON.parse(result.stdout), [
      'python3',
      'apps/asyra-fieldscope/scripts/run-profile-groups.py',
      '--group',
      'heavy',
      ...(selected
        ? [selected]
        : ['src/first.profile.test.ts', 'src/second.profile.test.ts']
      ).flatMap((file) => ['--file', file])
    ])
  }
})

test('functional CI provisions and admits the pinned offline native client before E2E', () => {
  const workflow = yaml.load(readText('.github/workflows/e2e.yml'))
  const steps = workflow.jobs['e2e-tests'].steps
  const setupIndex = steps.findIndex(
    (step) => step.name === 'Prepare offline native test client'
  )
  const runIndex = steps.findIndex(
    (step) => step.env?.E2E_SUITE === 'functional'
  )

  assert.ok(setupIndex >= 0, 'functional E2E requires native client setup')
  assert.ok(setupIndex < runIndex, 'native admission must precede E2E')
  const setup = steps[setupIndex]

  assert.notEqual(setup['continue-on-error'], true)
  assert.match(setup.run, /nativeTestClientVersion/)
  assert.match(setup.run, /native-client-admission\.mjs/)
  assert.match(setup.run, /npm install.*--prefix/)
  assert.match(setup.run, /@openai\/codex@\$native_version/)
  assert.match(setup.run, /resolveNativeTestExecutable/)
  assert.match(setup.run, /GITHUB_ENV/)
  assert.ok(
    setup.run.indexOf('resolveNativeTestExecutable') <
      setup.run.indexOf('GITHUB_ENV')
  )
  assert.doesNotMatch(setup.run, /secrets\.|codex login|--global/)
})

test('FieldScope browser validation uses the normal workspace runner without external evidence', () => {
  const { jobs } = yaml.load(readText('.github/workflows/main.yml'))
  const workspace = jobs['workspace-validation']

  assert.deepEqual(workspace.needs, ['scope', 'workspace-builds'])
  const run = workspace.steps.find((step) => step.id === 'workspace-checks')

  assert.match(run.run, /validation-checks\.mjs/)
  assert.ok(!Object.keys(run.env).some((key) => key.startsWith('FIELDSCOPE_')))
})
