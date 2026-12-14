const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const data = require('../asyra-office-flow-inspector.data.cjs')
const {
  openProject,
  admitProject,
  evaluateProject
} = require('../../flow-files/api.cjs')
const root = path.resolve(__dirname, '../../../..')

test('Office appears under its application owner in the generated workspace', () => {
  const bundle = path.join(
    __dirname,
    '../../workspace/workspace-bundle.data.js'
  )
  const sandbox = {}

  vm.runInNewContext(fs.readFileSync(bundle, 'utf8'), sandbox)
  const { entries } = sandbox.FLOW_INSPECTOR_WORKSPACE_BUNDLE
  const entry = entries.find((item) => item.id === data.target.id)

  assert.equal(entry.group, 'Apps')
  assert.equal(entry.subgroup, 'Asyra Office')
  assert.deepEqual(JSON.parse(JSON.stringify(entry.data)), data)
})

test('Office lists executable owners and keeps unbuilt capabilities in the proposal', () => {
  const steps = new Map(data.steps.map((step) => [step.id, step]))
  const missing = data.steps.flatMap((step) =>
    step.implementationBoundary.filter(
      (ref) => !fs.existsSync(path.join(root, ref))
    )
  )

  assert.deepEqual(missing, [])
  for (const id of [
    'membership',
    'life',
    'validate-layout',
    'commit-layout',
    'retain-layout',
    'reward'
  ]) {
    assert.equal(steps.has(id), false, id)
  }

  const owns = (id, file) =>
    assert.ok(
      steps
        .get(id)
        ?.implementationBoundary.some(
          (ref) => ref === file || (ref.endsWith('/') && file.startsWith(ref))
        ),
      file
    )

  owns('admit-source', 'apps/asyra-office/server/connection.ts')
  owns('project-agent', 'apps/asyra-office/server/journal.ts')
  owns('project-agent', 'apps/asyra-office/src/work/operations.ts')
  owns('operator', 'apps/asyra-office/src/ui/Operations.tsx')
  owns('compose-office', 'apps/asyra-office/server/scene-plugin.ts')
  assert.deepEqual(
    data.artifacts.find((a) => a.id === 'artifact:work').consumerStepIds,
    ['operator']
  )
  assert.deepEqual(
    data.routes
      .filter((route) => route.to === 'compose-office')
      .map((route) => route.from),
    ['construct-asset']
  )
  assert.deepEqual(
    data.routes
      .filter((route) => route.to === 'operator')
      .map((route) => route.from),
    ['project-agent']
  )
})

test('Office technical evidence follows the actual app and verification inputs', () => {
  const snapshot = openProject(
    path.join(__dirname, '../office-rebuild')
  ).snapshot()
  const flow = snapshot.documents.find((doc) => doc.flowId === 'rebuild')
  const required = {
    wall: [
      'src/assets/wall.ts',
      'src/preview/runtime.ts',
      'src/spatial/host.ts',
      'e2e/office.spec.ts'
    ],
    scene: [
      'src/scene/__tests__/structure-circulation.test.ts',
      'server/scene-plugin.ts',
      'src/spatial/host.ts',
      'src/scene/navigation.ts',
      'e2e/scene.spec.ts',
      'e2e/camera.spec.ts'
    ],
    'source-control': [
      'server/connection.ts',
      'scripts/verify-control.mjs',
      'scripts/control-lab.mjs'
    ],
    'work-review': [
      'server/host.ts',
      'src/work/__tests__/host.test.ts',
      'src/work/operations.ts'
    ],
    operator: [
      'src/ui/Operations.tsx',
      'src/ui/ReviewRun.tsx',
      'e2e/operations.spec.ts'
    ]
  }

  for (const [id, files] of Object.entries(required)) {
    const node = flow.definition.nodes.find((item) => item.id === id)
    const { refs, missing } = snapshot.inputs['rebuild/' + id]

    assert.deepEqual(missing, [])
    assert.ok(node.required && node.applicable, id)
    assert.ok(
      node.criteria.some((c) => c.id === 'technical' && c.kind === 'automated'),
      id
    )
    for (const file of files) {
      const name = 'apps/asyra-office/' + file

      assert.ok(
        refs.some((ref) => name === ref || name.startsWith(ref + '/')),
        name
      )
    }
  }

  for (const [id, upstream] of [
    ['work-review', 'source-control'],
    ['operator', 'work-review']
  ]) {
    assert.deepEqual(flow.definition.nodes.find((n) => n.id === id).dependsOn, [
      { flowId: 'rebuild', nodeId: upstream }
    ])
  }

  const manual = (entry) =>
    entry.criteria
      .filter((item) => item.kind === 'manual')
      .map((item) => item.id)

  assert.deepEqual(
    flow.definition.nodes.flatMap((node) =>
      manual(node).map((id) => node.id + '/' + id)
    ),
    ['wall/visual', 'scene/visual']
  )
  assert.deepEqual(manual(flow.definition), ['product'])
  const product = flow.definition.criteria.find((item) => item.id === 'product')

  assert.match(product.title, /furnished preview/i)
  assert.match(product.title, /local work queue/i)
})

test('Office invalidates only the affected branch and downstream checks', () => {
  const { documents, inputs, evaluation } = openProject(
    path.join(__dirname, '../office-rebuild')
  ).snapshot()
  const { nodes, integration } = evaluation.flows[0]

  const changed = (id) => {
    const next = structuredClone(inputs)

    next['rebuild/' + id].signature = 'changed-input'
    const flow = evaluateProject(admitProject(documents, next)).flows[0]
    const prior = new Map(
      [...nodes, integration].map((node) => [node.id, node.criteria[0].binding])
    )

    return [...flow.nodes, flow.integration]
      .filter((node) => node.criteria[0].binding !== prior.get(node.id))
      .map((node) => node.id)
      .sort()
  }

  assert.deepEqual(changed('scene'), ['integration', 'scene'])
  assert.deepEqual(changed('source-control'), [
    'integration',
    'operator',
    'source-control',
    'work-review'
  ])
  assert.deepEqual(changed('work-review'), [
    'integration',
    'operator',
    'work-review'
  ])
  assert.deepEqual(changed('operator'), ['integration', 'operator'])
})

test('Office static architecture retains one owner per artifact and complete handoffs', () => {
  assert.equal(data.schema.version, 2)
  const steps = new Map(data.steps.map((step) => [step.id, step]))
  const artifacts = new Map(
    data.artifacts.map((artifact) => [artifact.id, artifact])
  )

  assert.equal(steps.size, data.steps.length)
  for (const step of steps.values()) {
    for (const key of [
      'inputs',
      'outputs',
      'conditions',
      'bypasses',
      'allowedContributors',
      'forbiddenContributors',
      'implementationBoundary',
      'specRefs'
    ]) {
      assert.ok(step[key].length, step.id + ' ' + key)
    }

    assert.ok(steps.has(step.failureOwnerStepId))
    for (const id of [...step.inputs, ...step.outputs].filter((id) =>
      id.startsWith('artifact:')
    )) {
      assert.ok(artifacts.has(id), id)
    }

    for (const ref of step.specRefs) {
      assert.match(ref, /^#[a-z0-9-]+$/)
    }
  }

  for (const artifact of artifacts.values()) {
    assert.ok(steps.get(artifact.ownerStepId).outputs.includes(artifact.id))
    for (const consumer of artifact.consumerStepIds) {
      assert.ok(steps.get(consumer).inputs.includes(artifact.id))
      assert.ok(
        data.routes.some(
          (route) =>
            route.from === artifact.ownerStepId &&
            route.to === consumer &&
            route.producedArtifacts.includes(artifact.id)
        )
      )
    }
  }

  assert.ok(
    steps
      .get('render-spatial')
      .implementationBoundary.includes('packages/preset/src/spatial/')
  )
  for (const contract of data.acceptanceContracts) {
    assert.ok(Array.isArray(contract.assertions), contract.id)
    assert.ok(contract.assertions.length > 0, contract.id)
    assert.ok(
      contract.assertions.every(
        (assertion) => typeof assertion === 'string' && assertion.length > 0
      ),
      contract.id
    )
  }

  assert.ok(!JSON.stringify(data).includes('test-results'))
})
