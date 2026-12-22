import {
  blocking,
  condition as normalizedCondition
} from '../../.github/__tests__/workflow-values.mjs'
import { verifyCancellation } from './workflow-jobs.mjs'
import { spawnSync } from 'node:child_process'
import { scheduleIdentity } from '../ci/e2e/schedule.mjs'
import { digest } from '../ci/planning/identity.mjs'
import { testFolder } from './operations/worker-fixture.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readText = (relativePath) =>
  fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8')

test('the scheduled worker verifies its receipt and rejects missing matrix entries before building', (t) => {
  const cwd = testFolder(t)
  const env = {
    GITHUB_REPOSITORY: 'example/project',
    GITHUB_SHA: 'a'.repeat(40),
    GITHUB_RUN_ID: '121',
    GITHUB_RUN_ATTEMPT: '1',
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: 'refs/heads/main',
    WORK_INDEX: '1'
  }
  const plan = {
    version: 1,
    cadence: 'daily',
    identity: scheduleIdentity(env),
    workspace: [{ name: '@example/app' }]
  }
  const folder = path.join(cwd, 'tmp/schedule')

  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, 'selection.json'), JSON.stringify(plan))

  const run = (stamp) => {
    const script = path.join(repositoryRoot, 'scripts/ci/e2e/run-schedule.mjs')
    const result = spawnSync(process.execPath, [script, 'workspace'], {
      cwd,
      env: { ...env, SCHEDULE_DIGEST: stamp },
      encoding: 'utf8'
    })

    assert.ifError(result.error)
    assert.equal(result.status, 1)

    return result.stderr
  }

  assert.match(run(digest(plan)), /Missing scheduled workspace/)
  assert.match(run(digest({ ...plan, workspace: [] })), /verifySchedule/)
})

test('each delegated workflow is callable and respects cancellation', () => {
  const main = yaml.load(readText('.github/workflows/scheduled.yml'))
  const direct = new Set(
    Object.values(main.jobs)
      .map((job) => job.uses)
      .filter(Boolean)
  )

  assert.ok(direct.has('./.github/workflows/e2e.yml'))
  assert.ok(direct.has('./.github/workflows/fieldscope-profile.yml'))
  for (const name of direct) {
    assert.match(name, /^\.\/\.github\/workflows\/[a-z0-9-]+\.yml$/)
    const source = readText(name.slice(2))
    const workflow = yaml.load(source)

    assert.match(source, /^ {2}workflow_call:/m)
    verifyCancellation(name, workflow)
    assert.ok(Object.values(workflow.jobs).every((job) => !job.uses))
  }
})

test('browser workflow is pinned, read-only and isolated from PR events', () => {
  const file = '.github/workflows/e2e.yml'
  const workflow = readText(file)

  assert.match(workflow, /^permissions:\n {2}contents: read$/m)
  for (const line of workflow.match(/^\s*-?\s*uses:\s*\S+$/gm) ?? []) {
    assert.match(line, /@[0-9a-f]{40}(?:\s+#.*)?$/u, line)
  }

  assert.match(workflow, /^ {2}workflow_call:/m)
  assert.match(workflow, /^ {2}workflow_dispatch:/m)
  assert.doesNotMatch(workflow, /^ {2}(?:pull_request|schedule):/m)
  assert.match(workflow, /test:e2e:collaboration/)
  for (const [name, job] of Object.entries(yaml.load(workflow).jobs)) {
    const condition = normalizedCondition(job.if) ?? ''

    assert.ok(
      condition.includes('github.event.pull_request.draft == false') ||
        (!condition.includes('||') &&
          condition.includes("github.event_name != 'pull_request' &&")),
      name
    )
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
    /group: e2e-\$\{\{ github\.workflow \}\}-\$\{\{ github\.ref \}\}/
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
    readText('scripts/ci/test-cadence.json'),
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
    (step) => step.env?.E2E_SUITE === 'functional'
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
  const { jobs } = yaml.load(workflow)

  assert.doesNotMatch(workflow, /flow-inspector-board/)
  assert.doesNotMatch(
    JSON.stringify(jobs['e2e-tests']),
    /Verify Flow Inspector board/
  )
  for (const [id, suite] of [
    ['render-contracts', 'render-contracts'],
    ['e2e-tests', 'functional']
  ]) {
    const job = jobs[id]

    assert.ok(job, id + ' reports its own result')
    assert.deepEqual([job.needs].flat(), ['admission'])
    blocking(job, id)
    for (const step of job.steps) {
      blocking(step, id)
    }

    const selected = job.steps.filter((step) => step.env?.E2E_SUITE === suite)

    assert.equal(selected.length, 1)
    assert.equal(selected[0].run, 'bash scripts/run-e2e.sh')
    assert.equal(selected[0].if, undefined)
  }

  const scheduled = yaml.load(readText('.github/workflows/scheduled.yml'))

  assert.ok(scheduled.jobs.verify.needs.includes('design-e2e'))
  assert.match(
    scheduled.jobs['design-e2e'].with.selected_suites,
    /needs.scope.outputs.design/
  )
  assert.match(
    readText('scripts/ci/e2e/run-schedule.mjs'),
    /render-contracts-result/
  )
})

test('Design functional E2E reserves job time for setup and evidence upload', () => {
  const job = yaml.load(readText('.github/workflows/e2e.yml')).jobs['e2e-tests']
  const run = job.steps.find((step) => step.env?.E2E_SUITE === 'functional')

  assert.equal(run['timeout-minutes'], 45)
  assert.equal(job['timeout-minutes'] - run['timeout-minutes'], 5)
})

test('functional CI provisions and admits the pinned offline native client before E2E', () => {
  const workflow = yaml.load(readText('.github/workflows/e2e.yml'))
  const steps = workflow.jobs['e2e-tests'].steps
  const setupIndex = steps.findIndex((step) =>
    step.run?.includes('resolveNativeTestExecutable')
  )
  const runIndex = steps.findIndex(
    (step) => step.env?.E2E_SUITE === 'functional'
  )

  assert.ok(setupIndex >= 0, 'functional E2E requires native client setup')
  assert.ok(setupIndex < runIndex, 'native admission must precede E2E')
  const setup = steps[setupIndex]

  assert.equal(setup.if, undefined)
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

test('browser workflow Node setup owners select the Node.js 24 line', () => {
  for (const workflowPath of ['.github/workflows/e2e.yml']) {
    const workflow = readText(workflowPath)
    const versions = [
      ...workflow.matchAll(/node-version:\s*['"]?([^'"\s]+)['"]?/g)
    ].map((match) => match[1])

    assert.ok(versions.length > 0, `${workflowPath} Node setup`)
    assert.equal(
      versions.every((version) => /^24(?:\.|$)/.test(version)),
      true,
      `${workflowPath} versions: ${versions.join(', ')}`
    )
    assert.doesNotMatch(workflow, /Setup Node\.js 20|node-version:\s*['"]?20/)
  }
})

test('Design browser contract keeps the dedicated interceptor and drops the empty directory marker', () => {
  assert.ok(
    fs.existsSync(
      path.join(
        repositoryRoot,
        'apps/asyra-design/test-data/ai-drawing/__tests__/action-batch-interceptor.test.ts'
      )
    )
  )
  assert.ok(
    !fs.existsSync(path.join(repositoryRoot, 'apps/asyra-design/e2e/.gitkeep'))
  )
})
