import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, URL } from 'node:url'
import test from 'node:test'

const require = createRequire(import.meta.url)
const {
  assessCurrentFlows
} = require('../../tools/flow-inspector/control-plane/current-flows.cjs')
const {
  admitProject
} = require('../../tools/flow-inspector/flow-files/api.cjs')
const root = fileURLToPath(new URL('../../docs/ai/', import.meta.url))
const projects = new Map()

for (const file of fs.readdirSync(root, { recursive: true })) {
  if (!file.split(path.sep).includes('plans') || !file.endsWith('.flow.json')) {
    continue
  }

  const directory = path.dirname(file)

  if (!projects.has(directory)) {
    projects.set(directory, [])
  }

  projects.get(directory).push(file)
}

for (const [directory, files] of [...projects].sort()) {
  test(`plan Flow project admits current documents: ${directory}`, () => {
    const documents = files
      .sort()
      .map((file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')))

    assert.doesNotThrow(() => admitProject(documents))
  })
}

const repository = path.resolve(root, '../..')
const spatialAndSdkFlows = [
  'docs/ai/framework/plans/preset-3d-foundation/preset-3d-foundation.flow.json',
  'docs/ai/sdk/plans/canvas/canvas.flow.json',
  'docs/ai/sdk/plans/whiteboard/whiteboard.flow.json'
]

const readContract = (file) =>
  JSON.parse(fs.readFileSync(path.join(repository, file), 'utf8')).definition

test('spatial and SDK Flow inputs resolve in the checkout and match their architecture boundaries', () => {
  const integration = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repository,
    encoding: 'utf8'
  }).trim()
  const result = assessCurrentFlows(
    repository,
    {
      identity: { integration },
      relationshipMap: {
        executionPlan: {
          cadence: 'change',
          mode: 'incremental',
          changedPaths: spatialAndSdkFlows
        }
      }
    },
    integration
  )

  for (const file of spatialAndSdkFlows) {
    assert.ok(
      result.checked.some((flow) => flow.file === file),
      file
    )
    const { architecture, nodes } = readContract(file)

    for (const step of architecture?.steps ?? []) {
      const node = nodes.find((n) => n.id === step.id)

      assert.deepEqual(
        step.implementationBoundary,
        node.implementationRefs,
        step.id
      )
    }
  }

  assert.deepEqual(
    result.blockers.filter((issue) => issue.includes(' - missing input ')),
    []
  )
})

test('current spatial owners separate Office presentation from editable Sim state and shared input', () => {
  const { nodes } = readContract(spatialAndSdkFlows[0])

  const refs = (id) => nodes.find((n) => n.id === id).implementationRefs

  for (const id of ['canonical', 'edit']) {
    assert.ok(!refs(id).some((ref) => ref.startsWith('apps/asyra-office/')), id)
    assert.ok(
      refs(id).includes(
        'apps/asyra-sim/src/storage/__tests__/visual-feature.test.ts'
      ),
      id
    )
  }

  assert.ok(refs('office').includes('apps/asyra-office/src/scene/runtime.ts'))
  assert.ok(
    refs('camera').includes('apps/asyra-office/src/scene/controller.ts')
  )
  assert.ok(
    refs('domain').includes(
      'apps/asyra-fieldscope/src/render-app/site-geometry.ts'
    )
  )
  assert.ok(
    refs('domain').includes('apps/asyra-fieldscope/src/domain/crop-models.ts')
  )
  assert.ok(
    refs('interaction').includes(
      'packages/feature-system/src/core/session-manager.ts'
    )
  )
  assert.ok(
    refs('interaction').includes('packages/input-system/src/input-system.ts')
  )
  for (const file of ['binary', 'decode', 'scene', 'schema']) {
    assert.ok(
      refs('assets').includes(`packages/preset/src/spatial/assets/${file}.ts`)
    )
  }
})

test('Office scene verification leaves the shared activity scheduler required without claiming a live feed', () => {
  const { nodes, architecture } = readContract(spatialAndSdkFlows[0])

  const dependsOnActivity = (id) =>
    nodes
      .find((n) => n.id === id)
      .dependsOn.some((ref) => ref.nodeId === 'activity')

  assert.ok(!dependsOnActivity('office'))
  assert.ok(dependsOnActivity('activate'))
  assert.ok(nodes.find((n) => n.id === 'activity').required)
  requireHandoff(
    architecture,
    'artifact:activity-notification',
    'activity',
    'activate'
  )
})

test('current SDK plans follow both workspace build commands and the shared editor packager', () => {
  for (const [file, id, product] of [
    [spatialAndSdkFlows[1], 'embed', 'design'],
    [spatialAndSdkFlows[2], 'package', 'whiteboard']
  ]) {
    const { scripts } = JSON.parse(
      fs.readFileSync(
        path.join(repository, 'sdk', product, 'package.json'),
        'utf8'
      )
    )
    const { implementationRefs } = readContract(file).nodes.find(
      (n) => n.id === id
    )
    const entry = scripts['build:' + product].match(/^node (\S+)$/)

    assert.ok(entry, product)
    assert.ok(
      implementationRefs.includes(`sdk/${product}/${entry[1]}`),
      product
    )
    assert.ok(
      implementationRefs.includes('scripts/sdk-editor-package.mjs'),
      product
    )
  }
})

const ownershipFlow = () =>
  JSON.parse(
    fs.readFileSync(
      path.join(
        root,
        'framework/plans/ai-agent-runtime-ownership-transfer/ownership-transfer.flow.json'
      ),
      'utf8'
    )
  )

const requireHandoff = (architecture, artifactId, owner, consumer) => {
  const artifact = architecture.artifacts.find(({ id }) => id === artifactId)

  assert.ok(artifact, `Missing handoff: ${artifactId}`)
  assert.equal(artifact.ownerStepId, owner)
  assert.ok(artifact.consumerStepIds.includes(consumer))
  assert.ok(
    architecture.routes.some(
      (route) =>
        route.from === owner &&
        route.to === consumer &&
        route.producedArtifacts.includes(artifactId)
    ),
    `Missing route: ${owner} -> ${consumer} for ${artifactId}`
  )
}

test('ownership flow returns complete results to composition without storage or model delivery', () => {
  const { architecture } = ownershipFlow().definition

  requireHandoff(architecture, 'artifact:internal-result', 'result', 'host')
  for (const id of ['artifact:raw', 'artifact:internal-result']) {
    const artifact = architecture.artifacts.find((item) => item.id === id)

    assert.ok(!artifact.consumerStepIds.includes('provider'))
  }

  assert.ok(
    !architecture.artifacts
      .find(({ id }) => id === 'artifact:delivery')
      .consumerStepIds.includes('host')
  )
})

test('ownership flow leaves final transaction settlement with the App adapter', () => {
  const { architecture } = ownershipFlow().definition

  requireHandoff(
    architecture,
    'artifact:transaction-settlement',
    'execute',
    'close'
  )
  const execute = architecture.steps.find(({ id }) => id === 'execute')

  assert.ok(
    execute.implementationBoundary.includes(
      'apps/asyra-design/src/ai/transaction.ts'
    )
  )
  for (const id of ['rollback-policy', 'preserve-progress-policy']) {
    const acceptance = architecture.acceptanceContracts.find(
      (item) => item.id === id
    )

    assert.ok(acceptance, `Missing transaction policy acceptance: ${id}`)
    assert.ok(acceptance.stepIds.includes('execute'))
    assert.ok(acceptance.stepIds.includes('close'))
  }
})

test('ownership flow delegates authored syntax after admission and returns existing recipe inputs', () => {
  const { architecture } = ownershipFlow().definition

  requireHandoff(architecture, 'artifact:authored-request', 'host', 'translate')
  requireHandoff(
    architecture,
    'artifact:normalized-request',
    'translate',
    'host'
  )
  const translate = architecture.steps.find(({ id }) => id === 'translate')

  assert.ok(
    translate.implementationBoundary.includes(
      'apps/asyra-design/server/local-design-sequence.ts'
    )
  )
  assert.ok(
    translate.implementationBoundary.every((file) =>
      file.startsWith('apps/asyra-design/')
    )
  )
  assert.ok(
    !architecture.routes.some(
      (route) => route.from === 'translate' && route.to === 'execute'
    )
  )
})

test('ownership integration requires one connected non-Design journey and automated evidence', () => {
  const { architecture, criteria } = ownershipFlow().definition
  const journey = architecture.acceptanceContracts.find(
    ({ id }) => id === 'non-design-journey'
  )

  assert.ok(journey)
  for (const id of [
    'compose',
    'catalog',
    'knowledge',
    'host',
    'execute',
    'result',
    'retain',
    'provider',
    'close'
  ]) {
    assert.ok(journey.stepIds.includes(id), `Journey omits ${id}`)
  }

  for (const [artifact, from, to] of [
    ['artifact:call', 'provider', 'host'],
    ['artifact:dispatch', 'host', 'execute'],
    ['artifact:raw', 'execute', 'result'],
    ['artifact:internal-result', 'result', 'host'],
    ['artifact:delivery', 'result', 'provider'],
    ['artifact:lookup', 'host', 'retain'],
    ['artifact:stored', 'retain', 'host']
  ]) {
    requireHandoff(architecture, artifact, from, to)
  }

  const proof = criteria.find(({ id }) => id === 'non-design-journey')

  assert.equal(proof?.kind, 'automated')
  assert.ok(proof.selector.producer)
  assert.ok(proof.selector.identity)
})

test('changes to architecture-only owners and integration inputs reach current flow verification', () => {
  const integration = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repository,
    encoding: 'utf8'
  }).trim()
  const cases = new Map([
    [
      'modeling',
      'apps/asyra-bim/src/domain/__tests__/component-creation.test.ts'
    ],
    [
      'whiteboard-sdk',
      'apps/asyra-whiteboard/src/init/__tests__/environment.test.ts'
    ],
    [
      'design-knowledge-evaluation',
      'apps/asyra-design/knowledge/design.architectural-illustration.md'
    ],
    ['release-update-guidance', 'scripts/framework-release-artifacts.js'],
    ['conversation', 'apps/asyra-design/e2e/recorded-document-reload.spec.ts'],
    [
      'ai-agent-runtime-ownership-transfer',
      'apps/asyra-design/test-data/conversation-verification/runtime.vitest.config.mjs'
    ]
  ])
  const result = assessCurrentFlows(
    repository,
    {
      identity: { integration },
      relationshipMap: {
        executionPlan: {
          cadence: 'change',
          mode: 'incremental',
          changedPaths: [...cases.values()]
        }
      }
    },
    integration
  )

  assert.deepEqual(
    [...cases.keys()].filter(
      (id) => !result.checked.some((item) => item.id === id)
    ),
    []
  )
})

test('current flow inputs exist and complete Sim evidence remains mandatory', () => {
  const integration = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repository,
    encoding: 'utf8'
  }).trim()
  const result = assessCurrentFlows(
    repository,
    {
      identity: { integration },
      relationshipMap: {
        executionPlan: { cadence: 'weekly', mode: 'full', changedPaths: [] }
      }
    },
    integration
  )

  assert.deepEqual(
    result.blockers.filter((b) => b.includes(' - missing input ')),
    []
  )
  const sim = readContract(
    'docs/ai/apps/asyra-sim/plans/process-cases/process-cases.flow.json'
  )

  assert.ok(
    sim.criteria.some(
      (c) =>
        c.id === 'integrated-evidence' &&
        c.kind === 'automated' &&
        c.title.includes('same build')
    )
  )
  assert.ok(
    sim.criteria.some(
      (c) => c.id === 'product-acceptance' && c.kind === 'manual'
    )
  )
})

test('knowledge evaluation links to the transaction owner in the shared workspace', () => {
  const { architecture } = readContract(
    'apps/asyra-design/test-data/knowledge-evaluation/flow/design-knowledge-evaluation.flow.json'
  )

  assert.equal(
    architecture.links.find((link) => link.id === 'transaction-inspector').href,
    '../workspace/workspace.html#inspector=transaction-atomicity'
  )
})

test('architecture specification changes select the direct owners even outside node references', () => {
  const integration = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repository,
    encoding: 'utf8'
  }).trim()
  const changedPaths = [
    'docs/ai/framework/packages/render.md',
    'docs/ai/framework/packages/input-system.md'
  ]
  const result = assessCurrentFlows(
    repository,
    {
      identity: { integration },
      relationshipMap: {
        executionPlan: { cadence: 'change', mode: 'incremental', changedPaths }
      }
    },
    integration
  )

  for (const id of ['modeling', 'whiteboard-sdk']) {
    assert.ok(
      result.checked.some((item) => item.id === id),
      id
    )
  }
})

test('FieldScope farm and camera changes invalidate their own stages and shared spatial evidence', () => {
  const {
    checkoutInputs
  } = require('../../tools/flow-inspector/flow-files/source-inputs.cjs')
  const {
    nodeBinding
  } = require('../../tools/flow-inspector/flow-files/api.cjs')
  const app = 'apps/asyra-fieldscope'
  const cache = new Map()

  const bindings = (changed) => {
    const inventory = checkoutInputs(repository, {
      cache,
      comparison: {
        base: 'HEAD',
        changed: new Set(changed ? [app + '/' + changed] : []),

        read: (name) =>
          fs.readFileSync(path.join(repository, name), 'utf8') +
          '\n// changed input'
      }
    })

    const read = (file) => {
      const doc = JSON.parse(
        fs.readFileSync(path.join(repository, file), 'utf8')
      )
      const project = admitProject(
        [doc],
        inventory.inputs(path.dirname(file), [doc])
      )

      return (id) => nodeBinding(project, doc.flowId, id)
    }

    const local = read(app + '/flows/public-greenhouse.flow.json')
    const shared = read(spatialAndSdkFlows[0])

    return {
      planting: local('planting'),
      workbench: local('workbench'),
      domain: shared('domain'),
      fieldscope: shared('fieldscope'),
      integration: shared('integration')
    }
  }

  const original = bindings()

  for (const file of [
    'src/domain/farm-configuration.ts',
    'src/domain/crop-layout.ts',
    'src/render-app/cultivation-projection.ts'
  ]) {
    const changed = bindings(file)

    for (const stage of Object.keys(original)) {
      assert.notEqual(changed[stage], original[stage], file + ' - ' + stage)
    }
  }

  for (const file of [
    'src/render-app/camera-navigation.ts',
    'src/runtime/input-shortcuts.ts',
    'src/ui/workbench.tsx'
  ]) {
    const changed = bindings(file)

    for (const stage of ['planting', 'domain']) {
      assert.equal(changed[stage], original[stage], file + ' - ' + stage)
    }

    for (const stage of ['workbench', 'fieldscope', 'integration']) {
      assert.notEqual(changed[stage], original[stage], file + ' - ' + stage)
    }
  }
})

test('Design knowledge binds every owner integration to a distinct executable case', () => {
  const {
    capture,
    resolveProject
  } = require('../../tools/flow-inspector/flow-files/api.cjs')
  const directory = path.resolve(root, '../..')
  const project = resolveProject(
    'knowledge-flow-inspector.config.json',
    directory
  )
  const selected = capture(project, { criterionId: 'integration' }).cases
  const file = path.join(
    project.directory,
    'design-knowledge-evaluation.flow.json'
  )
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'))

  assert.equal(doc.definition.nodes.length, 14)
  assert.deepEqual(
    selected.map((item) => item.nodeId).sort(),
    doc.definition.nodes.map((node) => node.id).sort()
  )
  assert.equal(new Set(selected.map((c) => c.identity)).size, selected.length)
  for (const { selector } of selected) {
    assert.ok(['node', 'vitest'].includes(selector.producer))
    assert.ok(selector.title.trim())
    for (const ref of [selector.file, selector.config]) {
      assert.ok(fs.statSync(path.join(directory, ref)).isFile(), ref)
    }
  }
})

test('BIM modeling declares current implementation owners including the drag session', () => {
  const file = path.join(
    root,
    'apps/asyra-bim/plans/building-and-bridge-modeling/modeling.flow.json'
  )
  const { definition } = JSON.parse(fs.readFileSync(file, 'utf8'))
  const refs = definition.nodes.flatMap((n) => n.implementationRefs)

  assert.ok(refs.includes('apps/asyra-bim/src/features/canvas-gesture.ts'))
  for (const ref of [
    ...refs,
    ...definition.architecture.steps.flatMap(
      (step) => step.implementationBoundary
    )
  ]) {
    assert.ok(
      fs.existsSync(path.resolve(root, '../..', ref.split('#')[0])),
      ref
    )
  }
})

test('Design knowledge rejects missing and failed owner executions and stale source bindings', () => {
  const {
    resolveProject,
    openProject,
    evaluateProject
  } = require('../../tools/flow-inspector/flow-files/api.cjs')
  const project = resolveProject(
    'knowledge-flow-inspector.config.json',
    path.resolve(root, '../..')
  )
  const store = openProject(project.directory)

  // Inject failures in memory against the current inputs. A stored observation
  // can already be stale before this test changes the source revision.
  const { documents, inputs, evaluation } = store.snapshot()

  for (const { id, criteria } of evaluation.flows[0].nodes) {
    const integration = criteria.find((c) => c.id === 'integration')

    assert.ok(integration, id)
    for (const fault of ['missing', 'failed', 'source']) {
      const [doc] = structuredClone(documents)

      doc.current.observations = doc.current.observations.filter(
        (o) => o.nodeId !== id || o.criterionId !== 'integration'
      )
      if (fault !== 'missing') {
        doc.current.observations.push({
          nodeId: id,
          criterionId: 'integration',
          kind: 'automated',
          status: fault === 'source' ? 'passed' : 'failed',
          binding: integration.binding,
          actor: 'test',
          executionId: 'simulated-' + fault,
          caseId: id,
          summary: 'Simulated owner result',
          at: '2026-12-13T00:00:00Z'
        })
      }

      if (fault === 'source') {
        doc.current.sources.find((o) => o.nodeId === id).revision += '-edited'
      }

      const flow = evaluateProject(admitProject([doc], inputs)).flows[0]
      const criterion = flow.nodes
        .find((node) => node.id === id)
        .criteria.find((c) => c.id === 'integration')

      assert.equal(criterion.satisfied, false, id)
      assert.equal(criterion.status, fault === 'source' ? 'stale' : fault, id)
      assert.notEqual(flow.status, 'done')
    }
  }
})

test('BIM modeling verifier fingerprints only existing Framework inputs', () => {
  const directory = path.resolve(root, '../..')
  const verifier = fs.readFileSync(
    path.join(directory, 'apps/asyra-bim/scripts/verify-app.mjs'),
    'utf8'
  )
  const sources = Array.from(
    verifier.matchAll(/'(packages\/[^']+\.ts)'/g),
    (match) => match[1]
  )

  assert.ok(sources.length)
  assert.deepEqual(
    sources.filter((file) => !fs.existsSync(path.join(directory, file))),
    []
  )
})

test('BIM modeling fails the responsible owner for absent or failed current browser evidence', async () => {
  const { scopes, inspectCases } =
    await import('../../apps/asyra-bim/scripts/modeling-cases.mjs')
  const probes = {
    commands: 'interruption preserves current geometry',
    renderer: 'requested render resolution reaches the live canvas',
    visual: 'thin diagonal retains integrated coverage across subpixel phases',
    depth: 'the initial camera preserves surface occlusion'
  }

  assert.ok(scopes.visual.includes('taipei landmark visual precision'))
  assert.ok(scopes.visual.includes('bridge landmark visual precision'))
  for (const owner of ['storage', 'projection', 'demos']) {
    assert.ok(scopes[owner].includes('camera work budget'))
    assert.ok(!scopes[owner].includes('landmark visual precision'))
  }

  for (const [owner, title] of Object.entries(probes)) {
    const specs = scopes[owner].map((pattern) => ({
      title: pattern,
      ok: true,
      tests: [{ status: 'expected', results: [{ status: 'passed' }] }]
    }))
    const target = specs.find((spec) => spec.title.includes(title))

    assert.ok(target, owner)
    assert.equal(inspectCases(owner, specs).passed, true)
    assert.equal(
      inspectCases(
        owner,
        specs.filter((spec) => spec !== target)
      ).passed,
      false
    )
    target.tests[0].results[0].status = 'failed'
    assert.equal(inspectCases(owner, specs).passed, false)
    target.tests[0].results[0].status = 'skipped'
    assert.equal(inspectCases(owner, specs).passed, false)
  }
})

test('BIM modeling rejects missing landmark views and incomplete phase sweeps', async () => {
  const { scopes, inspectCases } =
    await import('../../apps/asyra-bim/scripts/modeling-cases.mjs')
  const visual = scopes.visual.filter(
    (pattern) =>
      !pattern.includes('landmark visual precision') &&
      !pattern.includes('subpixel phases')
  )
  const required = [
    'taipei landmark visual precision',
    'bridge landmark visual precision',
    ...[45, 0, 5, 30, 40, 50, 60, 85, 90, 135, 175, 5.05, 39.95, 174.95].map(
      (angle) =>
        'thin diagonal retains integrated coverage across subpixel phases' +
        (angle === 45 ? '' : ' - ' + angle + ' degrees')
    )
  ]
  const specs = [...visual, ...required].map((title) => ({
    title,
    ok: true,
    tests: [{ status: 'expected', results: [{ status: 'passed' }] }]
  }))

  assert.equal(inspectCases('visual', specs).passed, true)
  for (const title of required) {
    assert.equal(
      inspectCases(
        'visual',
        specs.filter((spec) => spec.title !== title)
      ).passed,
      false,
      title
    )
  }
})

test('BIM modeling requires the 3D handoff and exact resolution cases independently of Pixi', async () => {
  const { frameworkChecks, inspectFramework } =
    await import('../../apps/asyra-bim/scripts/modeling-cases.mjs')

  assert.deepEqual(
    frameworkChecks.map((c) => c.name),
    ['core', 'render', 'spatial']
  )
  const check = frameworkChecks.find((c) => c.name === 'render')

  assert.deepEqual(check.files, [
    'src/__tests__/render-engine-adapter.test.ts',
    'src/__tests__/renderer-facade.test.ts',
    'src/__tests__/scene-render-layer.test.ts'
  ])
  const results = check.files.map((file) => ({
    name: path.resolve(repository, check.directory, file),
    status: 'passed',
    assertionResults: [{ title: 'engine owner', status: 'passed' }]
  }))
  const valid = [undefined, 1, 2, 1.5].map(
    (value) =>
      'forwards ' +
      value +
      ' from the public adapter to the engine without choosing a default'
  )
  const invalid = [0, -1, NaN, Infinity].map(
    (value) =>
      'rejects invalid resolution ' + value + ' before touching the provider'
  )

  for (const title of [...valid, ...invalid]) {
    results[0].assertionResults.push({ title, status: 'passed' })
  }

  const verify = () =>
    inspectFramework(
      check,
      {
        success: true,
        numTotalTests: results.flatMap((s) => s.assertionResults).length,
        testResults: results
      },
      0,
      repository
    ).passed

  assert.ok(verify())
  const selected = results[0].assertionResults[1]

  selected.status = 'skipped'
  assert.equal(verify(), false)
  selected.status = 'passed'
  selected.title = 'another unrelated case'
  assert.equal(verify(), false)
  selected.title = valid[0]
  results.pop()
  assert.equal(verify(), false)
})
