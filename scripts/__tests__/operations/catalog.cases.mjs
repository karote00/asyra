import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { sim, design } from './expectations.mjs'

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8' }
)
  .split('\0')
  .filter(Boolean)

function assertDesignSchedules(graph, tests) {
  const root = 'apps/asyra-design/'
  const server = 'server/__tests__/'
  const prefix = 'test:' + root
  const source = tests.filter((id) => id.startsWith(prefix))

  // Check the actual operation graph, including dependencies shared between
  // focused contracts, stateful replays and the large vector measurements.
  const selected = (file, event) =>
    graph
      .consumers(root + file)
      .filter(
        (id) =>
          id.startsWith(prefix) && graph.operation(id).events.includes(event)
      )
      .map((id) => id.slice(prefix.length))
      .filter((name) => name.startsWith(server))
      .sort()

  for (const [fixture, focus, replay, cost] of [
    ['responses-exchange', 'responses-handoff', 'responses-replay'],
    [
      'prepared-delivery',
      'prepared-delivery',
      'prepared-history',
      'prepared-vector-cost'
    ]
  ]) {
    const input = server + fixture + '-fixture.ts'

    const entry = (name) => server + name + '.integration.test.ts'

    for (const event of ['local', 'pr', 'main']) {
      assert.deepEqual(selected(input, event), [entry(focus)])
    }

    assert.deepEqual(selected(input, 'daily'), [entry(replay)])
    assert.deepEqual(selected(input, 'weekly'), [
      entry(replay),
      ...(cost ? [entry(cost)] : [])
    ])
  }

  const periodic = [
    'batch-usage.integration',
    'conversation-production-handoff.integration',
    'coordinate-handoff.integration',
    'created-targets.integration',
    'discovery-delivery.integration',
    'discovery-identity-recovery',
    'knowledge-contract-corpus',
    'local-ai-provider',
    'local-tool-operation-composition',
    'mechanical-inspection.integration',
    'purpose-discovery.integration',
    'selected-prefix-recovery'
  ].map((name) => server + name + '.test.ts')

  periodic.push('src/ai/__tests__/knowledge-handoff.test.ts')
  for (const name of periodic) {
    assert.deepEqual(
      graph.operation(prefix + name).events,
      ['daily', 'weekly'],
      name
    )
  }

  const metadata = prefix + server + 'metadata-inspection.integration.test.ts'

  assert.deepEqual(graph.operation(metadata).events, ['weekly'])
  for (const id of source) {
    const events = graph.operation(id).events

    assert.ok(events.includes('pr') || events.includes('weekly'), id)
  }

  const provider = selected('server/local-ai-provider.ts', 'pr')

  for (const name of [
    'ai-model-provider',
    'execution-flow-proof',
    'responses-handoff.integration'
  ]) {
    assert.ok(provider.includes(server + name + '.test.ts'), name)
  }

  const movement = graph.consumers(root + 'src/common-apis/movement.ts')

  for (const name of [
    server + 'creation-results.integration.test.ts',
    server + 'prepared-delivery.integration.test.ts',
    'src/ai/__tests__/interrupted-design.integration.test.ts'
  ]) {
    const id = prefix + name

    assert.ok(
      movement.includes(id) && graph.operation(id).events.includes('pr'),
      name
    )
  }
}

test('one tree binds actual test, check, tool and build operations in both directions', (t) => {
  const seen = new Set()
  const graph = sourceOperations({
    files,

    read(file) {
      assert.ok(!seen.has(file), file)
      seen.add(file)
      assert.doesNotMatch(
        file,
        /(?:^|\/)e2e\/|\.browser\.spec\.|\.profile\.test\.|\.manual\.test\.|(?:^|\/)\.gitignore$/
      )

      return readFileSync(file, 'utf8')
    }
  })
  const ids = graph.ids()

  for (const file of [
    'brand-neutral-code',
    'display-name-separators',
    'repository-text',
    'changeset-all-patch',
    'workspace-map',
    'workspace-automation'
  ]) {
    assert.equal(
      ids.filter((id) => id === 'test:scripts/__tests__/' + file + '.test.mjs')
        .length,
      1
    )
  }

  const tests = ids.filter((id) => id.startsWith('test:'))

  assertDesignSchedules(graph, tests)

  const prefix = 'test:apps/asyra-design/server/__tests__/api-delivery-'
  const audit = tests.filter((id) => id.startsWith(prefix))
  const affected = new Set(
    graph.consumers('apps/asyra-design/src/common-apis/movement.ts')
  )

  const selected = (event) =>
    audit
      .filter((id) => graph.operation(id).events.includes(event))
      .map((id) => id.slice(prefix.length))
      .sort()

  const daily = ['actions', 'faults', 'native', 'recovery'].map(
    (name) => name + '.integration.test.ts'
  )
  const change = [
    'audit.integration.test.ts',
    'catalog.test.ts',
    'schema.test.ts'
  ]

  assert.deepEqual(selected('pr'), change)
  assert.deepEqual(selected('daily'), daily)
  assert.deepEqual(selected('weekly'), daily)
  assert.equal(audit.length, change.length + daily.length)
  assert.deepEqual(
    selected('pr').filter((file) => affected.has(prefix + file)),
    ['audit.integration.test.ts']
  )
  for (const name of daily) {
    assert.ok(affected.has(prefix + name), name)
    assert.equal(graph.operation(prefix + name).runner, 'vitest')
  }

  assert.ok(
    !tests.includes('test:scripts/__tests__/release-knowledge.test.mjs')
  )
  assert.ok(
    !tests.includes(
      'test:apps/asyra-sim/scripts/__tests__/e2e-ci-groups.test.mjs'
    )
  )
  assert.ok(
    !tests.some((id) =>
      /example-inventory|example-package-inputs|examples-readiness/.test(id)
    )
  )
  const rules = 'test:scripts/__tests__/eslint-readability.test.mjs'
  const consumers = graph.consumers('scripts/eslint-readability.mjs')

  assert.ok(consumers.includes(rules))
  for (const id of ids.filter((id) => id.startsWith('eslint:'))) {
    assert.ok(
      graph.operation(id).inputs.includes('scripts/eslint-readability.mjs'),
      id
    )
  }

  for (const id of [
    rules,
    'test:scripts/__tests__/eslint-template-boundary.test.mjs'
  ]) {
    const op = graph.operation(id)

    assert.deepEqual(op.calls, [])
    assert.ok(op.inputs.includes('scripts/ci/lint-rules.mjs'))
    assert.ok(!op.inputs.includes('scripts/ci/test-cadence.json'))
    assert.ok(!op.inputs.includes('eslint.config.js'))
  }

  const hosting = 'test:scripts/__tests__/hosting-retirement.test.mjs'

  assert.ok(!graph.consumers(design).includes(hosting))
  assert.ok(
    graph.consumers('.github/workflows/app-cloudflare.yml').includes(hosting)
  )
  assert.deepEqual(graph.operation(hosting).calls, [])
  const tools = resourceIndex({
    files,

    read: (file) => readFileSync(file, 'utf8'),

    platform: 'linux-node24-x64'
  })

  t.diagnostic(
    ids.length + ' operations and ' + seen.size + ' distinct source reads'
  )
  const declared = new Set(files)
  const reverse = new Map()
  const workspaces = new Set()
  const signatures = new Set()

  for (const id of ids) {
    const row = graph.operation(id)

    assert.equal(row.id, id)
    const profiles = tools.resources(row)

    assert.equal(profiles.length, row.tools.length ? 1 : 0, id)
    for (const profile of profiles) {
      if (['build', 'tsc', 'vitest', 'supervised'].includes(row.runner)) {
        assert.equal(profile.kind, 'installation', id)
        assert.ok(profile.inputs.includes(row.owner + '/package.json'), id)
        workspaces.add(row.owner)
      } else {
        assert.equal(profile.kind, 'tools', id)
      }

      signatures.add(profile.key)
      for (const tool of row.tools) {
        assert.ok(profile.project.dependencies[tool], id + ' - ' + tool)
      }

      assert.ok(
        !Object.keys(profile.project.dependencies).some((name) =>
          /playwright|puppeteer/.test(name)
        ),
        id
      )
    }

    assert.ok(row.inputs.length > 0)
    for (const file of graph.inputs(id)) {
      assert.ok(declared.has(file), file)
      if (!reverse.has(file)) {
        reverse.set(file, new Set(graph.consumers(file)))
      }

      assert.ok(reverse.get(file).has(id), file + ' - ' + id)
    }
  }

  for (const file of [
    'scripts/production-artifact-verification.mjs',
    'scripts/production-artifact-reporter.mjs',
    'scripts/app-cloudflare.mjs',
    'scripts/__tests__/artifact-commands.cases.mjs',
    'scripts/__tests__/fixtures/artifact-probe.mjs',
    'scripts/__tests__/fixtures/sibling-probe.mjs'
  ]) {
    assert.deepEqual(graph.consumers(file), [], file)
  }

  assert.ok(workspaces.size)
  t.diagnostic(
    workspaces.size +
      ' installation owners and ' +
      signatures.size +
      ' unique profiles'
  )
  for (const file of files.filter((file) =>
    /(?:^|\/)\.gitignore$/.test(file)
  )) {
    assert.deepEqual(graph.consumers(file), [], file)
  }

  assert.deepEqual(
    graph.consumers(sim),
    ['dependency:', 'eslint:', 'naming:', 'test:'].map((prefix) => prefix + sim)
  )
  assert.deepEqual(graph.operation('test:' + sim).tools, [])
  assert.deepEqual(graph.order(['test:' + sim]), ['test:' + sim])
  for (const file of [
    design,
    'sdk/simulation/src/index.ts',
    'packages/utils/src/index.ts'
  ]) {
    const affected = graph.consumers(file)

    for (const check of ['naming', 'eslint', 'dependency']) {
      assert.ok(affected.includes(check + ':' + file))
    }

    assert.ok(
      affected.some((id) => id.startsWith('build:')),
      file
    )
  }

  assert.ok(!graph.consumers(design).some((id) => id.includes('asyra-bim')))
  for (const file of [
    '.github/workflows/main.yml',
    'apps/asyra-sim/package.json'
  ]) {
    assert.ok(graph.consumers(file).includes('test:' + sim))
  }

  assert.deepEqual(
    graph
      .consumers('scripts/__tests__/fixtures/security-audit/picomatch.ndjson')
      .filter((id) => id.startsWith('test:')),
    ['test:scripts/__tests__/security-audit.test.mjs']
  )
  assert.deepEqual(
    graph.consumers('apps/asyra-bim/e2e/batch-output.spec.ts'),
    []
  )
  assert.ok(
    graph
      .consumers('create-app/starter-app/template/gitignore')
      .includes('test:scripts/__tests__/create-app-archive.test.mjs')
  )
})
