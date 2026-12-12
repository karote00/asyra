import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import yaml from 'js-yaml'
import ts from 'typescript'
import { ESLint } from 'eslint'
import { getFileInfo } from 'prettier'
import { fileURLToPath, URL } from 'node:url'

test('frozen source formatting exemption preserves current-source lint and semantic checks', async () => {
  const cwd = fileURLToPath(new URL('../../', import.meta.url))
  const eslint = new ESLint({ cwd })
  const frozen =
    'apps/asyra-fieldscope/src/domain/__tests__/fixtures/pre-p5b-source/crop-models.ts'
  const current = 'apps/asyra-fieldscope/src/domain/crop-models.ts'
  const otherFixture =
    'apps/asyra-fieldscope/src/domain/__tests__/fixtures/current-example.ts'

  for (const filePath of [frozen, current, otherFixture]) {
    assert.equal(await eslint.isPathIgnored(filePath), false)
    const [result] = await eslint.lintText(
      'export function example(value: boolean) { if (value) return 1; return 0 }',
      { filePath }
    )

    assert.equal(
      result.messages.some((message) => message.ruleId === 'curly'),
      filePath !== frozen
    )
    const [semantic] = await eslint.lintText('export const value: any = 1\n', {
      filePath
    })

    assert.ok(
      semantic.messages.some(
        (message) => message.ruleId === '@typescript-eslint/no-explicit-any'
      )
    )
    const info = await getFileInfo(path.join(cwd, filePath), {
      ignorePath: path.join(cwd, '.prettierignore')
    })

    assert.equal(info.ignored, filePath === frozen)
  }
})

import {
  createWorkspaceVersionPlan,
  resolveWorkspaceDependencyRange
} from '../workspace-versions.js'
import {
  countUtilsBuildExecutions,
  runOwnedBuildCommand
} from './workspace-build-validation-helpers.mjs'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readJSON = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8'))

const readText = (relativePath) =>
  fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8')

test('the local naming command runs the same formal gate retained in CI', () => {
  const scripts = readJSON('package.json').scripts

  assert.equal(
    scripts['lint:naming'],
    'node --test scripts/__tests__/brand-neutral-code.test.mjs scripts/__tests__/display-name-separators.test.mjs'
  )
  assert.ok(
    scripts['test:scripts'].includes(
      'scripts/__tests__/brand-neutral-code.test.mjs'
    )
  )
  assert.ok(
    scripts['test:scripts'].includes(
      'scripts/__tests__/display-name-separators.test.mjs'
    )
  )
})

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

test('the committed lockfile retains canonical descriptor order after workspace renames', () => {
  const descriptors = Object.keys(yaml.load(readText('yarn.lock'))).filter(
    (descriptor) => descriptor !== '__metadata'
  )

  for (let index = 1; index < descriptors.length; index++) {
    assert.ok(
      descriptors[index - 1] < descriptors[index],
      `Lockfile descriptors are out of order: ${descriptors[index - 1]} before ${descriptors[index]}. Regenerate with Yarn using a fresh install state before immutable validation.`
    )
  }
})

test('workspace test:ci contracts cannot turn test failures into successful skips', () => {
  for (const root of ['apps', 'packages', 'tools']) {
    for (const entry of fs.readdirSync(path.join(repositoryRoot, root), {
      withFileTypes: true
    })) {
      if (!entry.isDirectory()) {
        continue
      }

      const manifestPath = path.join(
        repositoryRoot,
        root,
        entry.name,
        'package.json'
      )

      if (!fs.existsSync(manifestPath)) {
        continue
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      const task = manifest.scripts?.['test:ci']

      if (!task) {
        continue
      }

      assert.doesNotMatch(
        task,
        /\|\|\s*echo\s+['"]No test files found/u,
        `${manifestPath} must preserve test:ci failures`
      )
    }
  }
})

test('Asyra FieldScope E2E CI command supplies its portable local app URL', () => {
  const manifest = readJSON('apps/asyra-fieldscope/package.json')
  const example = readText('apps/asyra-fieldscope/.env.example')

  assert.match(
    manifest.scripts['test:e2e:ci'],
    /^APP_URL=http:\/\/127\.0\.0\.1:5178 node scripts\/run-e2e-ci\.mjs$/u
  )
  assert.match(example, /^APP_URL=http:\/\/127\.0\.0\.1:5178$/m)
})

test('root E2E commands name the app and separate local from CI runners', () => {
  const root = readJSON('package.json')

  for (const app of [
    'asyra-design',
    'asyra-framework-site',
    'asyra-sim',
    'asyra-fieldscope',
    'starter-app'
  ]) {
    const manifest = readJSON(`apps/${app}/package.json`)

    assert.equal(
      root.scripts[`test:e2e:${app}`],
      `yarn workspace @asyra/${app} test:e2e`,
      `${app} local E2E command`
    )
    if (manifest.scripts['test:e2e:ci']) {
      assert.equal(
        root.scripts[`test:e2e:${app}:ci`],
        `yarn workspace @asyra/${app} test:e2e:ci`,
        `${app} CI E2E command`
      )
    }
  }
})

test('root lint ignores App consumer artifacts without excluding maintained source or tests', async () => {
  const { ESLint } = await import('eslint')
  const eslint = new ESLint({ cwd: repositoryRoot })

  for (const relativePath of [
    'apps/asyra-sim/.artifacts/consumers/example/app/src/main.tsx',
    'apps/asyra-sim/distribution/example/sdk/app/src/main.tsx'
  ]) {
    assert.equal(
      await eslint.isPathIgnored(path.join(repositoryRoot, relativePath)),
      true,
      relativePath
    )
  }

  for (const relativePath of [
    'apps/asyra-sim/src/main.tsx',
    'apps/asyra-sim/src/storage/__tests__/project-format.test.ts'
  ]) {
    assert.equal(
      await eslint.isPathIgnored(path.join(repositoryRoot, relativePath)),
      false,
      relativePath
    )
  }
})

const retainedEvidence = readJSON(
  'scripts/__tests__/fixtures/retained-app-update-evidence.json'
)

const isRetainedEvidence = (file, bytes) =>
  /^fixtures\/app-update-text-(consumer|subsequent|cross-version)\/evidence\//.test(
    file
  ) &&
  retainedEvidence[file] === createHash('sha256').update(bytes).digest('hex')

test('historical path exceptions require exact retained evidence bytes', () => {
  for (const [file, digest] of Object.entries(retainedEvidence)) {
    assert.match(digest, /^[a-f0-9]{64}$/)
    const bytes = fs.readFileSync(path.join(repositoryRoot, file))

    assert.equal(isRetainedEvidence(file, bytes), true, file)
    assert.equal(
      isRetainedEvidence(file, Buffer.concat([bytes, Buffer.from('changed')])),
      false
    )
    assert.equal(isRetainedEvidence(`${file}.new`, bytes), false)
    assert.equal(
      isRetainedEvidence(
        'fixtures/app-update-text-consumer/src/main.ts',
        bytes
      ),
      false
    )
  }
})

test('tracked authored files reject absolute home paths while original evidence stays unchanged', () => {
  const result = spawnSync(
    'git',
    [
      'grep',
      '-Il',
      '-z',
      '-E',
      String.raw`/Users/[^/]+|/home/[^/]+|[A-Za-z]:\\Users\\[^\\]+`,
      '--',
      '.',
      ':(exclude)scripts/__tests__/workspace-automation.test.mjs'
    ],
    { cwd: repositoryRoot, encoding: 'utf8' }
  )

  assert.ok([0, 1].includes(result.status), result.stderr)
  const violations = result.stdout
    .split('\0')
    .filter(Boolean)
    .filter(
      (file) =>
        !isRetainedEvidence(
          file,
          fs.readFileSync(path.join(repositoryRoot, file))
        )
    )

  assert.deepEqual(violations, [])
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
        condition.startsWith("github.event_name != 'pull_request' &&") &&
        !condition.includes('||')

      assert.ok(
        excludesPullRequests ||
          condition.includes('github.event.pull_request.draft == false'),
        workflowPath + ' - ' + name
      )
    }
  }
})

test('Draft filtering preserves explicit full triggers without rerunning unrelated label changes', () => {
  const ci = readText('.github/workflows/main.yml')
  const e2e = readText('.github/workflows/e2e.yml')

  assert.match(ci, /push:\n {4}branches:\n {6}- main/)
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
    "vars.TEST_JOB_MINUTES || (matrix.workspace.directory == 'apps/asyra-sim' && matrix.workspace.e2eSelection.mode == 'full' && '40') || '30'"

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
    'yarn test:scripts && turbo run test:ci --concurrency=2'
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
  assert.match(
    workspaceJob,
    /name: Upload this workspace result[\s\S]*?\.ci-workspace-results\/\$\{\{ matrix\.workspace\.artifactId \}\}\.json/
  )
})

test('standard manifest E2E owners use the runner Chrome in CI and locally', () => {
  const workflow = readText('.github/workflows/main.yml')

  assert.doesNotMatch(workflow, /playwright install --with-deps chromium/)
  const workspaceRunner = readText('scripts/run-workspace-checks.mjs')

  assert.match(workspaceRunner, /PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath/)
  assert.match(workspaceRunner, /reportReadSuccessfully = false/)
  const source = ts.createSourceFile(
    'run-workspace-checks.mjs',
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

test('Dependabot separates routine, major, and security update lanes', () => {
  const dependabot = readText('.github/dependabot.yml')

  assert.match(
    dependabot,
    /github-actions-version-updates:\n\s+applies-to: ['"]version-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]/
  )
  assert.match(
    dependabot,
    /github-actions-security-updates:\n\s+applies-to: ['"]security-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]/
  )
  assert.match(
    dependabot,
    /npm-minor-and-patch:\n\s+applies-to: ['"]version-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]\n\s+update-types:\n\s+- ['"]minor['"]\n\s+- ['"]patch['"]/
  )
  assert.match(
    dependabot,
    /npm-security-updates:\n\s+applies-to: ['"]security-updates['"]\n\s+patterns:\n\s+- ['"]\*['"]/
  )
  assert.doesNotMatch(
    dependabot,
    /npm-minor-and-patch:[\s\S]*?update-types:[\s\S]*?- ['"]major['"]/
  )
})

test('workspace manifests omit confirmed unused dependencies', () => {
  const designSystem = readJSON('packages/design-system/package.json')
  const preset = readJSON('packages/preset/package.json')

  for (const dependency of [
    '@storybook/blocks',
    '@storybook/types',
    'postcss-cli'
  ]) {
    assert.equal(designSystem.devDependencies?.[dependency], undefined)
  }

  assert.equal(preset.devDependencies?.['@types/bezier-js'], undefined)
  assert.equal(preset.dependencies?.['bezier-js'], undefined)
})

const getBuildTask = (manifest) => {
  const packageBuildTask = `build:${manifest.name.split('/').pop()}`
  const task = [packageBuildTask, 'react:build', 'build'].find(
    (candidate) => manifest.scripts?.[candidate]
  )

  assert.ok(task, `${manifest.name} must declare a canonical build task`)

  return task
}

test('repository root is a private workspace and not a publishable package', () => {
  const rootManifest = readJSON('package.json')

  assert.equal(rootManifest.private, true)
  assert.equal(rootManifest.main, undefined)
  assert.equal(fs.existsSync(path.join(repositoryRoot, 'index.js')), false)
  assert.equal(rootManifest.license, 'MIT')
  assert.match(rootManifest.repository.url, /github\.com\/karote00\/asyra/)
})

const getWorkspaceManifests = () => {
  const rootManifest = readJSON('package.json')
  const manifests = new Map()

  for (const pattern of rootManifest.workspaces) {
    if (pattern === 'create-app/*') {
      continue
    }

    if (!pattern.endsWith('/*')) {
      const manifest = readJSON(`${pattern}/package.json`)

      manifests.set(manifest.name, manifest)
      continue
    }

    const baseDirectory = path.join(repositoryRoot, pattern.replace('/*', ''))

    for (const entry of fs.readdirSync(baseDirectory, {
      withFileTypes: true
    })) {
      if (!entry.isDirectory()) {
        continue
      }

      const manifestPath = path.join(baseDirectory, entry.name, 'package.json')

      if (!fs.existsSync(manifestPath)) {
        continue
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

      manifests.set(manifest.name, manifest)
    }
  }

  return manifests
}

test('Turbo uses exact workspace task relationships generated from manifests', () => {
  const manifests = getWorkspaceManifests()
  const turbo = readJSON('turbo.json')

  assert.deepEqual(turbo.globalEnv, [
    'APP_URL',
    'COLLABORATION_WS_HOST',
    'COLLABORATION_WS_PORT',
    'VITE_COLLABORATION_WS_URL'
  ])

  for (const [packageName, manifest] of manifests) {
    if (manifest.contentOnly) {
      assert.equal(manifest.scripts, undefined)
      assert.ok(
        !Object.keys(turbo.tasks).some((key) =>
          key.startsWith(`${packageName}#`)
        )
      )
      continue
    }

    const buildTask = getBuildTask(manifest)
    const taskName = `${packageName}#${buildTask}`
    const internalDependencies = Object.keys({
      ...(manifest.dependencies ?? {}),
      ...(manifest.devDependencies ?? {})
    }).filter((dependency) => manifests.has(dependency))
    const expectedDependencies = internalDependencies.flatMap((dependency) => {
      const dependencyManifest = manifests.get(dependency)

      return dependencyManifest.contentOnly
        ? []
        : [`${dependency}#${getBuildTask(dependencyManifest)}`]
    })

    assert.ok(turbo.tasks[taskName], `${taskName} must exist`)
    assert.deepEqual(
      turbo.tasks[taskName]?.dependsOn ?? [],
      expectedDependencies,
      `${taskName} must depend on the exact build task of each workspace dependency`
    )
  }
})

test('root commands validate the committed Turbo graph without rewriting it', () => {
  const rootManifest = readJSON('package.json')

  assert.equal(rootManifest.scripts.predev, undefined)
  assert.match(rootManifest.scripts['react:build'], /gen:turbo:check/)
  assert.equal(
    rootManifest.scripts['gen:turbo'],
    'node scripts/gen-turbo.js --write'
  )
  assert.equal(
    rootManifest.scripts['gen:turbo:check'],
    'node scripts/gen-turbo.js --check'
  )
  assert.match(rootManifest.scripts['test:workspaces:local'], /test:scripts/)
  assert.match(rootManifest.scripts['test:workspaces:ci'], /test:scripts/)
  assert.match(
    rootManifest.scripts['test:workspaces:local'],
    /turbo run test:local --concurrency=2/
  )
  for (const scriptName of [
    'examples:run',
    'examples:inventory',
    'examples:inventory:check',
    'examples:verify',
    'examples:verify:prebuilt',
    'examples:verify:registry'
  ]) {
    assert.equal(rootManifest.scripts[scriptName], undefined)
  }

  assert.doesNotMatch(
    rootManifest.scripts['test:scripts'],
    /example-inventory|example-package-inputs|examples-readiness/
  )
})

test('Asyra Design keeps frontend startup, live transport, and local persistence separate', () => {
  const rootManifest = readJSON('package.json')
  const developmentGuide = readText('apps/asyra-design/docs/development.md')
  const collaborationReference = readText(
    'docs/ai/apps/asyra-design/modules/collaboration-reference.md'
  )

  assert.equal(
    rootManifest.scripts['start:asyra-design'],
    'yarn workspace @asyra/asyra-design start'
  )
  assert.equal(rootManifest.scripts['dev:all'], undefined)
  assert.match(developmentGuide, /yarn start:asyra-design/)
  assert.match(developmentGuide, /In a generated project:[\s\S]*yarn start/)
  assert.match(developmentGuide, /fileId.*must be non-empty/i)
  assert.match(developmentGuide, /yarn document:backend/)
  assert.match(developmentGuide, /yarn collaboration:server/)
  assert.match(collaborationReference, /durable unaccepted-publication outbox/i)
  assert.match(
    collaborationReference,
    /three-second persistence window, and backend materialization/i
  )
  assert.match(
    collaborationReference,
    /yarn workspace @asyra\/asyra-design collaboration:server:start/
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

test('Framework site deployments are independent of PR CI and Git pushes', () => {
  const deployment = readText('.github/workflows/site-cloudflare.yml')
  const ci = readText('.github/workflows/main.yml')
  const sitePlaywright = readText(
    'apps/asyra-framework-site/playwright.config.ts'
  )

  assert.match(sitePlaywright, /new URL\(process\.env\.SITE_URL/)
  assert.match(deployment, /workflow_dispatch:/)
  assert.doesNotMatch(
    deployment,
    /^ {2}(push|pull_request|workflow_run|schedule):/m
  )
  assert.doesNotMatch(ci, /^ {2}deploy:/m)
})

test('Vite builds rely on dedicated lint gates and static output configuration', () => {
  const designManifest = readJSON('apps/asyra-design/package.json')
  const designViteConfig = readText('apps/asyra-design/vite.config.ts')
  const designSystemManifest = readJSON('packages/design-system/package.json')
  const designSystemViteConfig = readText(
    'packages/design-system/vite.config.ts'
  )

  for (const manifest of [designManifest, designSystemManifest]) {
    assert.equal(manifest.devDependencies?.['vite-plugin-eslint'], undefined)
  }

  assert.doesNotMatch(designViteConfig, /vite-plugin-eslint/)
  assert.doesNotMatch(designSystemViteConfig, /vite-plugin-eslint/)
})

test('Tailwind 4 uses the dedicated Vite plugin in canonical and generated apps', () => {
  const appManifest = readJSON('apps/asyra-design/package.json')
  const appViteConfig = readText('apps/asyra-design/vite.config.ts')
  const appStyles = readText('apps/asyra-design/src/index.css')
  const designSystemManifest = readJSON('packages/design-system/package.json')
  const designSystemViteConfig = readText(
    'packages/design-system/vite.config.ts'
  )
  const generatedManifest = readJSON(
    'create-app/asyra-design/template/package.json'
  )
  const generatedViteConfig = readText(
    'create-app/asyra-design/template/vite.config.ts'
  )
  const generatedStyles = readText(
    'create-app/asyra-design/template/src/index.css'
  )

  for (const manifest of [
    appManifest,
    designSystemManifest,
    generatedManifest
  ]) {
    assert.equal(manifest.devDependencies.tailwindcss, '^4.3.3')
    assert.equal(manifest.devDependencies['@tailwindcss/vite'], '^4.3.3')
    assert.equal(manifest.devDependencies.autoprefixer, undefined)
    assert.equal(manifest.devDependencies.postcss, undefined)
  }

  for (const viteConfig of [
    appViteConfig,
    designSystemViteConfig,
    generatedViteConfig
  ]) {
    assert.match(viteConfig, /from '@tailwindcss\/vite'/u)
    assert.doesNotMatch(viteConfig, /from 'tailwindcss'/u)
  }

  for (const styles of [appStyles, generatedStyles]) {
    assert.match(styles, /@import 'tailwindcss';/u)
    assert.match(styles, /@config '\.\.\/tailwind\.config\.js';/u)
    assert.match(styles, /@source inline\('h-8'\);/u)
    assert.doesNotMatch(styles, /@tailwind/u)
  }

  assert.equal(
    fs.existsSync(
      path.join(repositoryRoot, 'apps/asyra-design/postcss.config.js')
    ),
    false
  )
  assert.equal(
    fs.existsSync(
      path.join(repositoryRoot, 'packages/design-system/postcss.config.js')
    ),
    false
  )
  assert.equal(
    fs.existsSync(
      path.join(
        repositoryRoot,
        'create-app/asyra-design/template/postcss.config.js'
      )
    ),
    false
  )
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

  assert.match(runner, /yarn react:build/)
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
  assert.match(runner, /E2E_SKIP_PERFORMANCE=true yarn test:e2e:asyra-design/)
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
    run.env.FLOW_CI_REPORT,
    '${{ github.workspace }}/tmp/flow-ci/design.json'
  )
})

test('collaboration follows the shared TypeScript library build convention', () => {
  const collaboration = readJSON('packages/collaboration/package.json')
  const collaborationTypeScript = readJSON(
    'packages/collaboration/tsconfig.json'
  )
  const factory = readJSON('packages/factory/package.json')
  const factoryTypeScript = readJSON('packages/factory/tsconfig.json')

  assert.equal(
    collaboration.scripts['build:collaboration'],
    factory.scripts['build:factory']
  )
  assert.deepEqual(
    collaborationTypeScript.compilerOptions,
    factoryTypeScript.compilerOptions
  )
  assert.deepEqual(collaborationTypeScript.include, factoryTypeScript.include)
  assert.deepEqual(collaborationTypeScript.exclude, factoryTypeScript.exclude)
})

test('AI agent runtime isolates optional adapters behind explicit public entries', () => {
  const manifestPath = path.join(
    repositoryRoot,
    'packages/ai-agent-runtime/package.json'
  )

  assert.ok(
    fs.existsSync(manifestPath),
    '@asyra/ai-agent-runtime must have a workspace manifest'
  )

  const runtime = readJSON('packages/ai-agent-runtime/package.json')
  const runtimeTypeScript = readJSON('packages/ai-agent-runtime/tsconfig.json')
  const app = readJSON('apps/asyra-design/package.json')
  const factory = readJSON('packages/factory/package.json')
  const factoryTypeScript = readJSON('packages/factory/tsconfig.json')
  const turbo = readJSON('turbo.json')

  assert.equal(runtime.name, '@asyra/ai-agent-runtime')
  assert.match(runtime.version, /^\d+\.\d+\.\d+$/u)
  assert.equal(runtime.main, 'dist/index.js')
  assert.equal(runtime.types, 'dist/index.d.ts')
  assert.equal(
    runtime.scripts['build:ai-agent-runtime'],
    factory.scripts['build:factory']
  )
  assert.deepEqual(runtime.dependencies ?? {}, {})
  assert.deepEqual(runtime.peerDependencies, { lodash: '^4.18.1' })
  assert.deepEqual(runtime.peerDependenciesMeta, { lodash: { optional: true } })
  assert.equal(runtime.devDependencies.lodash, runtime.peerDependencies.lodash)
  assert.equal(app.dependencies.lodash, runtime.peerDependencies.lodash)
  const entries = {
    '.': 'index',
    './node': 'node/index',
    './schema': 'schema/index'
  }
  const exports = {}
  const paths = {}

  for (const [subpath, entry] of Object.entries(entries)) {
    exports[subpath] = {
      types: `./dist/${entry}.d.ts`,
      import: `./dist/${entry}.js`,
      default: `./dist/${entry}.js`
    }
    paths[runtime.name + subpath.slice(1)] = [`./src/${entry}.ts`]
    assert.ok(
      fs.existsSync(
        path.join(
          repositoryRoot,
          'packages/ai-agent-runtime/src',
          `${entry}.ts`
        )
      ),
      `${subpath} must have a current source entry`
    )
  }

  assert.deepEqual(runtime.exports, exports)
  assert.deepEqual(runtime.typesVersions, {
    '*': { node: ['dist/node/index.d.ts'], schema: ['dist/schema/index.d.ts'] }
  })
  assert.deepEqual(runtimeTypeScript.compilerOptions, {
    ...factoryTypeScript.compilerOptions,
    lib: ['ES2022', 'DOM'],
    paths
  })
  assert.deepEqual(runtimeTypeScript.include, factoryTypeScript.include)
  assert.deepEqual(runtimeTypeScript.exclude, factoryTypeScript.exclude)
  assert.equal(
    app.dependencies['@asyra/ai-agent-runtime'],
    'workspace:*',
    'Asyra Design must opt into the optional workspace runtime explicitly'
  )
  assert.deepEqual(
    turbo.tasks['@asyra/ai-agent-runtime#build:ai-agent-runtime']?.dependsOn,
    []
  )
  assert.ok(
    turbo.tasks['@asyra/asyra-design#react:build']?.dependsOn.includes(
      '@asyra/ai-agent-runtime#build:ai-agent-runtime'
    )
  )
})

test('root app commands are scoped by app and purpose', () => {
  const rootScripts = readJSON('package.json').scripts
  const appCommands = {
    'asyra-design': ['@asyra/asyra-design', 'start', 'test:local', 'test:ci'],
    'asyra-framework-site': [
      '@asyra/asyra-framework-site',
      'dev',
      'test:local',
      'test:ci'
    ],
    'asyra-sim': ['@asyra/asyra-sim', 'dev', 'test:local', 'test:ci'],
    'asyra-fieldscope': [
      '@asyra/asyra-fieldscope',
      'dev',
      'test:local',
      'test:ci'
    ],
    'starter-app': ['@asyra/starter-app', 'dev', 'test:local', 'test:ci']
  }

  for (const [
    app,
    [workspace, startTask, localTestTask, ciTestTask]
  ] of Object.entries(appCommands)) {
    assert.ok(rootScripts[`start:${app}`], `missing start:${app}`)
    assert.ok(rootScripts[`test:${app}`], `missing test:${app}`)
    assert.ok(rootScripts[`test:${app}:ci`], `missing test:${app}:ci`)
    assert.ok(rootScripts[`lint:${app}`], `missing lint:${app}`)
    assert.ok(rootScripts[`test:e2e:${app}`], `missing test:e2e:${app}`)
    assert.equal(
      rootScripts[`start:${app}`],
      `yarn workspace ${workspace} ${startTask}`
    )
    assert.equal(
      rootScripts[`test:${app}`],
      `yarn workspace ${workspace} ${localTestTask}`
    )
    assert.equal(
      rootScripts[`test:${app}:ci`],
      `yarn workspace ${workspace} ${ciTestTask}`
    )
    if (app === 'asyra-design') {
      assert.equal(rootScripts[`lint:${app}`], 'yarn eslint apps/asyra-design')
      assert.equal(
        rootScripts[`test:e2e:${app}`],
        'yarn workspace @asyra/asyra-design test:e2e'
      )
    } else {
      assert.equal(
        rootScripts[`lint:${app}`],
        `yarn workspace ${workspace} lint`
      )
      assert.equal(
        rootScripts[`test:e2e:${app}`],
        `yarn workspace ${workspace} test:e2e`
      )
    }
  }

  const simRunner = readText('apps/asyra-sim/scripts/run-e2e.mjs')

  assert.match(simRunner, /process\.argv\.length === 2/)
  assert.match(simRunner, /run-e2e-ci\.mjs/)
  assert.match(
    simRunner,
    /require\.resolve\('@playwright\/test\/cli'\),\s*'test',\s*\.\.\.process\.argv\.slice\(2\)/
  )
  assert.ok(
    rootScripts['test:scripts'].includes(
      'apps/asyra-sim/scripts/__tests__/e2e-ci-groups.test.mjs'
    )
  )
  for (const script of [
    'test',
    'test:local',
    'test:ci',
    'test:e2e',
    'lint:ci',
    'dev:all'
  ]) {
    assert.equal(
      rootScripts[script],
      undefined,
      `ambiguous root script remains: ${script}`
    )
  }

  assert.equal(rootScripts.lint, 'eslint .')
  assert.equal(rootScripts['lint:workspaces:ci'], undefined)
})

test('workspace version planning materializes release ranges without changing files', () => {
  const factoryManifest = readJSON('packages/factory/package.json')
  const dependencyVersion = factoryManifest.version

  assert.equal(
    resolveWorkspaceDependencyRange({
      environment: 'prod',
      dependencyVersion
    }),
    `^${dependencyVersion}`
  )
  assert.equal(
    resolveWorkspaceDependencyRange({
      environment: 'dev',
      dependencyVersion
    }),
    'workspace:*'
  )
  assert.equal(
    resolveWorkspaceDependencyRange({
      environment: 'release',
      dependencyVersion
    }),
    dependencyVersion
  )

  const plan = createWorkspaceVersionPlan({
    rootDirectory: repositoryRoot,
    environment: 'release'
  })
  const appManifest = readJSON('apps/asyra-design/package.json')
  const collaborationManifest = readJSON('packages/collaboration/package.json')
  const appUpdate = plan.find(
    ({ packageName }) => packageName === '@asyra/asyra-design'
  )
  const collaborationUpdate = plan.find(
    ({ packageName }) => packageName === '@asyra/collaboration'
  )

  assert.equal(appManifest.dependencies['@asyra/collaboration'], 'workspace:*')
  assert.equal(
    appUpdate?.manifest.dependencies['@asyra/collaboration'],
    collaborationManifest.version
  )
  assert.equal(
    appUpdate?.manifest.devDependencies['@asyra/factory'],
    factoryManifest.version
  )
  assert.equal(
    collaborationUpdate?.manifest.dependencies['@asyra/factory'],
    factoryManifest.version
  )
})

test('Board, render contracts and functional E2E have independent required jobs', () => {
  const workflow = readText('.github/workflows/e2e.yml')
  const jobs = workflow.split('\njobs:\n')[1].split(/(?=^ {2}[\w-]+:\n)/m)
  const board = jobs.find((job) => job.startsWith('  flow-inspector-board:'))
  const renderContracts = jobs.find((job) =>
    job.startsWith('  render-contracts:')
  )
  const functional = jobs.find((job) => job.startsWith('  e2e-tests:'))

  assert.ok(board, 'Board must report its own result')
  assert.match(board, /FLOW_PROOF_BROWSER_CHANNEL: chrome/)
  assert.ok(
    renderContracts,
    'render correctness/work contracts must report their own result'
  )
  assert.match(board, /node --test --test-concurrency=1 .*board\*\.test\.cjs/)
  assert.match(renderContracts, /E2E_SUITE: render-contracts/)
  assert.match(
    renderContracts,
    /Run render contracts and collect timing observations/
  )
  assert.match(functional, /E2E_SUITE: functional/)
  assert.doesNotMatch(functional, /Verify Flow Inspector board/)
  for (const job of [board, renderContracts, functional]) {
    assert.doesNotMatch(job, /continue-on-error: true/)
    assert.doesNotMatch(job, /^ {4}needs:/m)
  }

  const main = readText('.github/workflows/main.yml')

  assert.match(main, /FLOW_E2E_RESULT: \$\{\{ needs\.design-e2e\.result \}\}/)
})

test('Design functional E2E reserves job time for setup and evidence upload', () => {
  const job = yaml.load(readText('.github/workflows/e2e.yml')).jobs['e2e-tests']
  const run = job.steps.find((step) => step.env?.E2E_SUITE === 'functional')

  assert.equal(run['timeout-minutes'], 45)
  assert.equal(job['timeout-minutes'] - run['timeout-minutes'], 5)
})

test('scope discovery checkout includes the accepted Git base required by CI evidence', () => {
  const workflow = readText('.github/workflows/main.yml')
  const scopeJob = workflow
    .split('\n  scope:\n')[1]
    .split('\n  shared-validation:\n')[0]

  assert.match(scopeJob, /fetch-depth: 0/)
})

test('Flow Inspector CI proof checkout includes the accepted verifier baseline', () => {
  const workflow = readText('.github/workflows/main.yml')
  const flowJob = workflow
    .split('\n  flow-inspector-validation:\n')[1]
    .split('\n  fieldscope-profile-')[0]

  assert.match(flowJob, /fetch-depth: 0/)
  assert.match(flowJob, /persist-credentials: false/)
  assert.match(
    flowJob,
    /yarn turbo run react:build --filter=@asyra\/asyra-design\.\.\. --concurrency=2/
  )
  const buildStep = flowJob.indexOf(
    'Build Asyra Design for Flow Inspector app proofs'
  )
  const contractsTest = flowJob.indexOf(
    'Test Flow Inspector control-plane contracts'
  )

  assert.ok(buildStep < contractsTest)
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

test('build execution counter includes nested local and CI task starts', () => {
  const outer =
    '@asyra/utils:build:utils: cache bypass, force executing a6eb2e98342a9a8d'
  const nestedLocal = `@asyra/starter-app:react:build: ${outer}`
  const nestedCi =
    '@asyra/starter-app:react:build: ::group::@asyra/utils:build:utils'

  assert.equal(countUtilsBuildExecutions(`${outer}\n${nestedLocal}`), 2)
  assert.equal(countUtilsBuildExecutions(`${outer}\n${nestedCi}`), 2)
  assert.equal(countUtilsBuildExecutions(outer), 1)
})

test('a timed-out build command terminates its descendant process', async () => {
  let failure

  try {
    await runOwnedBuildCommand(
      'sh',
      ['-c', 'sleep 30 & echo "descendant=$!"; wait'],
      { githubActions: false, timeoutMs: 100 }
    )
  } catch (error) {
    failure = error
  }

  assert.match(failure?.message ?? '', /timed out/u)
  const descendantPid = Number(failure.output.match(/descendant=(\d+)/u)?.[1])

  assert.ok(Number.isInteger(descendantPid) && descendantPid > 0)
  let status = ''

  for (let attempt = 0; attempt < 20; attempt += 1) {
    status = spawnSync('ps', ['-o', 'stat=', '-p', String(descendantPid)], {
      encoding: 'utf8'
    }).stdout.trim()
    if (status === '' || status.startsWith('Z')) {
      break
    }

    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  assert.ok(status === '' || status.startsWith('Z'), status)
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

for (const configPath of [
  'apps/asyra-office/vitest.config.ts',
  'apps/asyra-sim/vitest.config.ts',
  'apps/asyra-fieldscope/vitest.config.ts',
  'apps/asyra-fieldscope/vitest.profile.config.ts',
  'packages/factory/src/__tests__/flow-proof.config.ts',
  'packages/factory/src/__tests__/history-replay.config.ts'
]) {
  test(`${configPath} keeps cases and hooks independent of machine speed`, async () => {
    const { default: config } = await import(
      new URL(`../../${configPath}`, import.meta.url).href
    )

    assert.equal(config.test.testTimeout, 0)
    assert.equal(config.test.hookTimeout, 0)
  })
}

test('full FieldScope validation isolates the continuous harvest suite and requires its browser evidence', (t) => {
  const { jobs } = yaml.load(readText('.github/workflows/main.yml'))
  const producer = jobs['fieldscope-harvest']
  const workspace = jobs['workspace-validation']
  const selection = jobs.scope.steps.find((s) => s.id === 'harvest')
  const root = path.join(repositoryRoot, 'tmp/harvest-workflow')

  assert.ok(producer && selection)
  fs.mkdirSync(root, { recursive: true })
  const folder = fs.mkdtempSync(path.join(root, 'selection-'))
  const output = path.join(folder, 'output')

  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  for (const [directory, mode, expected] of [
    ['apps/asyra-fieldscope', 'full', 'true'],
    ['apps/asyra-fieldscope', 'related', 'false'],
    ['apps/asyra-fieldscope', 'not-selected', 'false'],
    ['apps/asyra-sim', 'full', 'false']
  ]) {
    fs.writeFileSync(output, '')
    const result = spawnSync('bash', ['-e', '-c', selection.run], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_OUTPUT: output,
        WORKSPACE_MATRIX: JSON.stringify([
          { directory, e2eSelection: { mode } }
        ])
      }
    })

    assert.equal(result.status, 0, result.stderr)
    assert.equal(fs.readFileSync(output, 'utf8').trim(), 'required=' + expected)
  }

  assert.match(producer.if, /fieldscope_harvest_required == 'true'/)
  assert.deepEqual(producer.strategy.matrix.shard, [1, 2, 'robot'])
  assert.equal(producer.strategy['fail-fast'], false)
  const run = producer.steps.find((s) => s.env?.FIELDSCOPE_HARVEST_SHARD)

  assert.match(run.env.FIELDSCOPE_HARVEST_SHARD, /matrix.shard/)
  assert.match(run.env.PLAYWRIGHT_JSON_OUTPUT_FILE, /matrix.shard/)
  assert.ok(
    producer.steps.some(
      (s) => s.run === 'yarn workspace @asyra/asyra-fieldscope test:e2e:ci'
    )
  )
  assert.ok(workspace.needs.includes('fieldscope-harvest'))
  const receipt = workspace.steps.find((s) => s.id === 'harvest-report')

  assert.match(receipt.if, /fieldscope_harvest_required == 'true'/)
  assert.match(receipt.if, /apps\/asyra-fieldscope/)
  assert.equal(
    receipt.with.pattern,
    producer.steps
      .find((s) => s.name === 'Upload continuous harvest results')
      .with.name.replace('${{ matrix.shard }}', '*')
  )
  assert.equal(receipt.with['merge-multiple'], true)
  assert.match(
    workspace.steps.find((s) => s.id === 'workspace-checks').env
      .FIELDSCOPE_HARVEST_DIRECTORY,
    /harvest-report/
  )
})
