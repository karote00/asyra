import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { browserOwners } from '../../ci/browser-owners.mjs'
import { execFileSync } from 'node:child_process'
import { testCadence } from '../../ci-cadence.mjs'
import { browserCandidate } from '../../ci/browser-candidate.mjs'
import { browserCommands } from '../../ci/browser-commands.mjs'
import { testFolder } from './worker-fixture.mjs'
import contracts from '../../ci/browser-contracts.config.mjs'
import { browserWork } from '../../ci/browser-work.mjs'

const baseRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8'
}).trim()

const preview = (...changedPaths) =>
  browserCandidate(process.cwd(), {
    baseRevision,
    headRevision: baseRevision,
    changedPaths
  })

test('local validation checks changed skill examples against the current spec inventory once', (t) => {
  const guide = '.agents/skills/app-visual-review-sync/SKILL.md'
  const spec = 'apps/asyra-design/e2e/area-selection.spec.ts'
  const renamed = 'apps/asyra-design/e2e/renamed.spec.ts'
  const root = process.cwd()
  const read = fs.readFileSync
  const exists = fs.existsSync
  let reads = 0
  let removed = false
  let stale = false

  t.mock.method(fs, 'readFileSync', (file, ...args) => {
    const contents = read(file, ...args)

    if (file !== path.join(root, guide)) {
      return contents
    }

    reads++

    return stale
      ? contents.replace('area-selection.spec.ts', 'missing.spec.ts')
      : contents
  })
  t.mock.method(fs, 'existsSync', (file) =>
    removed && file === path.join(root, spec) ? false : exists(file)
  )

  const inspect = (...changedPaths) =>
    browserOwners(root, { baseRevision, changedPaths })

  inspect('docs/ai/README.md')
  assert.equal(reads, 0)
  inspect(guide, spec)
  assert.equal(reads, 1)
  stale = true
  assert.throws(() => preview(guide), /missing\.spec\.ts/)
  stale = false
  removed = true
  assert.throws(() => inspect(spec), /area-selection\.spec\.ts/)
  assert.throws(() => inspect(spec, renamed), /area-selection\.spec\.ts/)
  assert.equal(reads, 4)
})

test('explicit local validation selects the schedule contract once without product suites', (t) => {
  const folder = testFolder(t)
  const paths = [
    'scripts/ci/e2e/run-schedule.mjs',
    'scripts/ci/e2e/schedule.mjs',
    'scripts/__tests__/browser-workflow.cases.mjs',
    '.github/workflows/scheduled.yml'
  ]

  for (const changed of [...paths.map((file) => [file]), paths]) {
    const commands = browserCommands(preview(...changed), folder, {
      repository: 'local'
    })

    assert.deepEqual(
      commands.map((c) => c.id),
      ['e2e-discovery'],
      changed.join(', ')
    )
    assert.deepEqual(commands[0].args, [
      testCadence.browserCadence.discoveryEntry,
      'scripts/__tests__/browser-source-contracts.test.mjs'
    ])
  }
})

test('local Vitest discovery requests one contract and a machine-readable stream without a shared report file', (t) => {
  const file =
    'apps/asyra-whiteboard/scripts/__tests__/playwright-config.test.ts'
  const commands = browserCommands(preview(file), testFolder(t), {
    repository: 'local'
  })
  const selected = commands.find((command) => command.id === 'e2e-discovery')

  assert.deepEqual(selected.args, [
    testCadence.browserCadence.discoveryEntry,
    file
  ])
  assert.ok(contracts.test.include.includes(file))
  assert.deepEqual(contracts.test.reporters, [['json', { stdout: true }]])
  assert.equal(contracts.test.outputFile, undefined)
})
test('local product evidence follows actual browser owners independently from source checks', (t) => {
  const folder = testFolder(t)
  const discovery = 'scripts/__tests__/browser-discovery.test.mjs'
  const plan = preview(
    'apps/asyra-design/src/features/pen-tool/feature.ts',
    discovery
  )
  const commands = browserCommands(plan, folder, { repository: 'local' })

  assert.ok(commands.some((c) => c.id === 'e2e-functional'))
  assert.ok(commands.some((c) => c.args.includes(discovery)))
  assert.ok(commands.some((c) => c.env.ARTIFACT_APPS === '["asyra-design"]'))
  for (const command of commands.filter(
    (c) => c.evidence.type === 'workspace'
  )) {
    assert.deepEqual(command.args, ['scripts/ci/run-browser-workspace.mjs'])
    browserWork(JSON.parse(command.env.CI_WORKSPACE_MATRIX_ITEM))
  }

  for (const file of [
    'README.md',
    '.gitignore',
    'apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs',
    'apps/asyra-design/vitest.config.ts',
    'apps/asyra-design/LICENSE',
    'sdk/fieldscope/__tests__/farm-document.test.ts'
  ]) {
    const empty = browserCommands(preview(file), folder, {
      repository: 'local'
    })

    assert.deepEqual(
      empty.map((c) => c.id),
      [],
      file
    )
  }
})

test('a direct source SDK edit selects its browser consumer without treating the SDK as a browser producer', () => {
  for (const [source, expected] of [
    ['src/domain/crop-models.ts', 'public-greenhouse.spec.ts'],
    ['src/farm-document.ts', 'public-greenhouse.spec.ts'],
    ['src/index.ts', 'public-greenhouse.spec.ts'],
    ['src/engine/graphics.ts', 'panels.spec.ts'],
    ['src/render-app/site-geometry.ts', 'panels.spec.ts'],
    ['tsconfig.json', 'public-greenhouse.spec.ts']
  ]) {
    const plan = preview('sdk/fieldscope/' + source)
    const work = plan.workspaceMatrix.filter(
      (w) => w.e2eSelection.mode === 'related'
    )

    assert.deepEqual(
      work.map((w) => w.directory),
      ['apps/asyra-fieldscope'],
      source
    )
    assert.ok(
      work[0].e2eSelection.inputs.some((file) => file.endsWith('/' + expected)),
      source + ' - ' + work[0].e2eSelection.inputs.join(', ')
    )
    assert.deepEqual(plan.unresolved, [], source)
  }
})

test('dedicated browser owners select an edited proof exactly and use smoke only for runtime edits', () => {
  for (const [dir, rule] of Object.entries(testCadence.browser).filter(
    ([, rule]) => rule.change === 'scheduled'
  )) {
    const files = (plan) =>
      rule.runner === 'bim'
        ? plan.executionPlan.checks.e2e.bimBrowser.files
        : plan.workspaceMatrix.find((w) => w.directory === dir).e2eSelection
            .inputs

    const proof = dir + '/' + (rule.weekly[0] ?? rule.daily[0])

    assert.deepEqual(files(preview(proof)), [proof])
    assert.deepEqual(files(preview(dir + '/src/index.ts')), [
      dir + '/' + rule.localSmoke
    ])
  }
})

test('a Sim runner edit follows browser-loaded modules without widening unrelated proof groups', () => {
  const dir = 'apps/asyra-sim'
  const plan = preview(dir + '/src/analysis/runner.ts')
  const sim = plan.workspaceMatrix.find((w) => w.directory === dir)
  const files = sim.e2eSelection.inputs

  assert.ok(
    files.includes(
      dir + '/src/analysis/__tests__/budget-baseline.browser.spec.ts'
    )
  )
  assert.ok(
    !files.includes(dir + '/src/storage/__tests__/runtime.browser.spec.ts')
  )
})

test('the moved Design asset and all split build configurations retain their consumers', () => {
  const image = preview('apps/asyra-design/samples/reference-logo.png')

  assert.deepEqual(image.unresolved, [])
  assert.deepEqual(image.executionPlan.checks.e2e.functionalFiles, [
    'e2e/local-ai-provider.spec.ts'
  ])
  assert.deepEqual(image.executionPlan.checks.productionArtifacts.apps, [])
  for (const app of [
    'asyra-design',
    'asyra-fieldscope',
    'asyra-whiteboard',
    'asyra-sim'
  ]) {
    const dir = 'apps/' + app
    const plan = preview(dir + '/vite.build.config.ts')

    assert.deepEqual(plan.unresolved, [], app)
    if (app === 'asyra-design') {
      assert.ok(
        plan.executionPlan.checks.e2e.functionalFiles.includes(
          'e2e/app.spec.ts'
        )
      )
    } else {
      assert.ok(
        plan.workspaceMatrix.find((w) => w.directory === dir).e2eSelection
          .inputs.length,
        app
      )
    }
  }

  const plan = preview('apps/asyra-sim/scripts/consumer-builder.mjs')

  assert.deepEqual(plan.unresolved, [])
  assert.ok(
    plan.workspaceMatrix
      .find((w) => w.directory === 'apps/asyra-sim')
      .e2eSelection.inputs.includes(
        'apps/asyra-sim/e2e/__tests__/projects.spec.ts'
      )
  )
})

test('workspace selection keeps explicit service scenarios separate from regular browser work', () => {
  const owner = 'apps/asyra-whiteboard'
  const service = owner + '/e2e/document-session.spec.ts'
  const ordinary = owner + '/e2e/collaboration.spec.ts'

  for (const input of [service, owner + '/e2e/editor.feature']) {
    const plan = preview(input, ordinary)
    const entry = plan.workspaceMatrix.find((row) => row.directory === owner)
    const work = browserWork(entry)

    assert.ok(work.files.includes(ordinary))
    assert.ok(!work.files.includes(service))
    assert.ok(
      plan.executionPlan.checks.e2e.decisions.some(
        (item) =>
          item.input === input &&
          item.reason === 'explicit-environment' &&
          item.files.includes(service)
      )
    )
  }
})

test('Design command launchers never select application browser runs', () => {
  for (const name of [
    'generate-crdt-7076-document.ts',
    'generate-crdt-7076-document.mjs',
    'native-client-admission.mjs'
  ]) {
    const plan = preview('apps/asyra-design/scripts/' + name)

    assert.deepEqual(plan.unresolved, [], name)
    assert.deepEqual(
      browserCommands(plan, 'tmp', { repository: 'local' }),
      [],
      name
    )
  }
})

test('supervisors, bundle checks and test compiler projects are not browser changes', () => {
  const plan = preview(
    'apps/asyra-sim/scripts/supervise-tests.py',
    'apps/asyra-fieldscope/tsconfig.profiles.json',
    'packages/design-system/tsconfig.checks.json',
    'apps/asyra-design/scripts/production-bundle.mjs',
    'apps/asyra-design/scripts/bundle-cache.mjs'
  )

  assert.deepEqual(plan.unresolved, [])
  assert.deepEqual(
    browserCommands(plan, 'tmp', { repository: 'local' }).map((c) => c.id),
    []
  )
})

test('ordinary local selection never loads the browser command adapter or requires an installation for ignore-only work', async () => {
  const { sourceCandidate } = await import('../../ci/local-source.mjs')
  const result = await sourceCandidate(
    { headRevision: baseRevision, baseRevision, clean: true },
    { worktree: false }
  )

  assert.deepEqual(result.plan.groups, [])
  assert.deepEqual(result.plan.resources, [])
  assert.deepEqual(result.plan.execute, [])
  const { readFileSync } = await import('node:fs')
  const { readImports } = await import('../../ci/operations/module-imports.mjs')
  const { default: ts } = await import('typescript')

  for (const file of [
    'scripts/local-validation.mjs',
    'scripts/local-validation-inputs.mjs',
    'scripts/ci/local-source.mjs'
  ]) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true
    )

    assert.deepEqual(
      source.statements
        .filter(ts.isImportDeclaration)
        .map((n) => n.moduleSpecifier.text)
        .filter((dep) => dep.includes('browser')),
      []
    )
    assert.equal(readImports(ts, file, false, source).uncertain, false)
  }
})

test('shared browser helpers exercise the consuming journeys', () => {
  const design = 'apps/asyra-design'
  const sim = 'apps/asyra-sim'

  for (const [owner, input, proofs] of [
    [design, 'e2e/execution-evidence.ts', ['history-foreground', 'undo-redo']],
    [design, 'e2e/test-utils.ts', ['history-foreground', 'undo-redo']],
    [
      design,
      'src/testing/edit-observation.ts',
      [
        'vector-render-invariants',
        'undo-redo',
        'text-canvas',
        'text-properties'
      ]
    ],
    [
      sim,
      'e2e/download.ts',
      ['__tests__/field-observations', '__tests__/pilot-recovery']
    ]
  ]) {
    const plan = preview(owner + '/' + input)

    assert.deepEqual(plan.unresolved, [])
    const files = plan.executionPlan.checks.e2e.decisions
      .filter((d) => d.owner === owner)
      .flatMap((d) => d.files)

    for (const proof of proofs) {
      assert.ok(
        files.includes(owner + '/e2e/' + proof + '.spec.ts'),
        input + ' requires ' + proof
      )
    }

    assert.ok(!files.some((file) => file.endsWith('/mesh-material.spec.ts')))
  }
})

test('Design journeys reference existing implementation files', () => {
  const inventory = JSON.parse(
    fs.readFileSync('scripts/ci/design-journeys.json', 'utf8')
  )

  for (const rows of Object.values(inventory)) {
    for (const { implementationPaths } of rows) {
      for (const file of implementationPaths) {
        assert.ok(fs.existsSync(file), file)
      }
    }
  }
})

test('manual reload evidence does not replace automated collaboration coverage', () => {
  for (const source of [
    'websocket-provider',
    'collaboration-transport-worker'
  ]) {
    const plan = preview(
      'packages/collaboration/src/document/' + source + '.ts'
    )
    const rows = plan.executionPlan.checks.e2e.decisions.filter(
      (d) => d.owner === 'apps/asyra-design'
    )

    assert.ok(
      rows.some(
        (d) =>
          d.reason === 'explicit-environment' &&
          d.files.includes(
            'apps/asyra-design/e2e/recorded-document-reload.spec.ts'
          )
      )
    )
    assert.ok(
      rows.some(
        (d) =>
          d.reason === 'document-sync' &&
          d.files.includes('apps/asyra-design/e2e/fill-patch.spec.ts')
      )
    )
  }
})
