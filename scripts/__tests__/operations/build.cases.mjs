import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import * as catalog from '../../workspace-catalog.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
)
  .split('\0')
  .filter(Boolean)

const read = (f) => fs.readFileSync(f, 'utf8')

test('workspace ownership follows this tree even for a newly registered owner', () => {
  const existing = catalog.workspaceCatalog('.')

  const load = (f) =>
    f === 'apps/new/package.json'
      ? JSON.stringify({ name: 'new', scripts: { build: 'tsc' } })
      : read(f)

  const snapshot = catalog.catalogForFiles(
    [...files, 'apps/new/package.json', 'apps/new/template/package.json'],
    load
  )

  assert.deepEqual(
    snapshot.filter((w) => w.name !== 'new'),
    existing
  )
  assert.deepEqual(
    snapshot.filter((w) => w.name === 'new').map((w) => w.dir),
    ['apps/new']
  )
  assert.throws(
    () =>
      catalog.catalogForFiles([...files, 'apps/new/package.json'], (f) =>
        f === 'apps/new/package.json'
          ? read('packages/core/package.json')
          : read(f)
      ),
    /duplicate/
  )
})
test('build commands expand to approved leaves and reject injected tasks, aliases and lifecycle scripts', async () => {
  const { buildSteps } = await import('../../ci/operations/builds.mjs')

  const run = (scripts) =>
    buildSteps({
      dir: 'apps/x',
      group: 'apps',
      buildTask: 'build:x',
      scripts: {
        'build:x': 'yarn build',
        build: 'tsc --noEmit && vite build',
        typecheck: 'tsc -p tsconfig.json --noEmit',
        ...scripts
      }
    })

  assert.deepEqual(
    run({}).map((s) => s.tool),
    ['tsc', 'vite']
  )
  for (const changes of [
    { prebuild: 'echo prepare' },
    { posttypecheck: 'yarn test' },
    { build: 'yarn build:x' },
    { build: 'vite build && yarn test' },
    { build: 'vite build --config other.ts' },
    { build: 'vite build || true' },
    { build: 'vite build; echo ready' },
    { build: 'tsc --noEmit && vite build && vite build' }
  ]) {
    assert.throws(() => run(changes))
  }
})
test('all build owners have one executable producer, separate from test and browser membership', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const workspaces = catalog.workspaceCatalog('.')
  const declarations = buildDeclarations({ files, read, workspaces })
  const graph = operationGraph({ files, declarations })

  assert.deepEqual(
    graph.operation('typecheck:apps/asyra-design/tsconfig.ai-server.json')
      .needs,
    [
      'build:packages/ai-agent-runtime',
      'build:packages/core',
      'build:packages/preset',
      'build:packages/utils'
    ]
  )
  assert.ok(
    graph
      .inputs('typecheck:apps/asyra-design/tsconfig.ai-server.json')
      .includes('apps/asyra-design/src/common-apis/element/types.ts')
  )
  const sim = graph.operation('build:apps/asyra-sim')

  assert.ok(!sim.needs.includes('build:sdk/sdk-components'))
  assert.ok(sim.needs.includes('build:sdk/simulation'))
  assert.ok(
    graph
      .operation('build:sdk/simulation')
      .needs.includes('build:sdk/sdk-components')
  )
  assert.equal(
    graph.order([sim.id]).filter((id) => id === 'build:sdk/sdk-components')
      .length,
    1
  )
  assert.ok(
    graph
      .inputs('build:apps/asyra-framework-site')
      .includes('scripts/docs/public-source-digest.mjs')
  )
  assert.ok(
    graph
      .inputs('build:sdk/design')
      .includes('apps/asyra-design/src/workspace.tsx')
  )
  assert.ok(
    !graph
      .inputs('build:sdk/design')
      .includes('apps/asyra-design/src/index.tsx')
  )

  for (const { dir, buildTask } of workspaces) {
    if (!buildTask) {
      continue
    }

    const op = graph.operation('build:' + dir)

    assert.ok(op.outputs.length, dir)
    assert.ok(!op.args.some((a) => /&&|\byarn\b/.test(a)), dir)
    assert.deepEqual(
      graph
        .inputs(op.id)
        .filter((f) =>
          /\.test\.|\.spec\.|\/e2e\/|playwright-|\/__tests__\//.test(f)
        ),
      [],
      dir
    )
  }

  assert.ok(
    graph
      .consumers('sdk/simulation/src/index.ts')
      .includes('build:sdk/simulation')
  )
  assert.deepEqual(
    graph.consumers(
      'apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs'
    ),
    []
  )
  assert.deepEqual(
    graph.consumers('apps/asyra-bim/e2e/batch-output.spec.ts'),
    []
  )
  assert.ok(
    graph
      .consumers('packages/core/src/index.ts')
      .includes('build:apps/asyra-design')
  )
  assert.ok(
    !graph
      .consumers('apps/asyra-design/src/index.tsx')
      .includes('build:apps/asyra-bim')
  )
  assert.ok(
    graph
      .operation('build:apps/asyra-quake')
      .inputs.includes('apps/asyra-quake/panel.html')
  )
  assert.equal(
    declarations.filter(
      (r) => r.owner === 'apps/asyra-sim' && r.runner === 'tsc'
    ).length,
    1
  )
  assert.equal(
    declarations.filter(
      (r) => r.owner === 'apps/asyra-design' && r.runner === 'tsc'
    ).length,
    3
  )
  assert.equal(
    declarations.filter((r) => r.owner === 'packages/design-system').length,
    2
  )
  assert.deepEqual(
    graph.consumers(
      'apps/asyra-design/server/__tests__/local-ai-provider.test.ts'
    ),
    ['typecheck:apps/asyra-design/tsconfig.flow-proof.json']
  )
})

test('SDK type queries require an actual write to the declaration directory', async () => {
  const { buildInputs } = await import('../../ci/operations/build-inputs.mjs')
  const workspaces = catalog.workspaceCatalog('.')
  const editor = workspaces.find((w) => w.dir === 'sdk/design')
  const producer = editor.dir + '/build-inputs/sdk-types.mjs'
  const source = read(producer)

  const select = (text) =>
    buildInputs(
      files,
      (f) => (f === producer ? text : read(f)),
      workspaces
    )(editor, 'node')

  assert.ok(select(source).inputs.has(producer))
  for (const fake of [
    source.replace(
      "path.join(outDir, 'element-types.d.ts')",
      "path.join(temp, 'element-types.d.ts')"
    ),
    source.replace('await writeFile(', 'await readFile(')
  ]) {
    assert.throws(
      () =>
        select(
          fake + "\n// writeFile(path.join(outDir, 'element-types.d.ts'), data)"
        ),
      /element-types/
    )
  }
})
