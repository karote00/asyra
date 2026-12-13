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
