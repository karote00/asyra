import { manifestReaders } from '../../ci/operations/build-readers.mjs'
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

test('build configuration and transitive plugin reads keep complete manifests while bundled program reads stay runtime-only', () => {
  const plugin = 'tool/plugin.ts'
  const runtime = 'unit/server.ts'
  const config = 'unit/vite.build.config.ts'
  const manifest = 'unit/package.json'

  const inspect = (metadata = {}, extra = []) =>
    manifestReaders({
      sources: new Set([runtime, config, plugin, ...extra]),
      inputs: new Set([manifest]),
      imports: new Map([[config, [plugin]]]),
      tool: 'vite',
      bindings: {},
      dir: 'unit',

      parse: (file) => ({
        reads: [],
        relative: [],
        computedReads: [],
        ...(file === plugin && metadata),
        ...(file === runtime && { computedReads: ['location'] })
      })
    })

  assert.deepEqual(inspect(), [])
  assert.deepEqual(inspect({ reads: [manifest] }), [manifest])
  assert.deepEqual(inspect({ relative: ['package.json'] }), [manifest])
  assert.deepEqual(inspect({ modules: ['@scope/library/package.json'] }), [
    manifest
  ])
  assert.deepEqual(inspect({ computedReads: new Set(['unknown']) }), [manifest])
  assert.deepEqual(inspect({}, [manifest]), [manifest])
})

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
    { build: 'vite build --config viteXconfigYts' },
    { build: 'vite build || true' },
    { build: 'vite build; echo ready' },
    { build: 'tsc --noEmit && vite build && vite build' }
  ]) {
    assert.throws(() => run(changes))
  }
})
test('each build owner either emits a product or verifies its directly exported sources', async () => {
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

  for (const { dir, buildTask, manifest } of workspaces) {
    if (!buildTask) {
      continue
    }

    if (manifest.scripts[buildTask] === 'tsc --noEmit') {
      const owner = declarations.filter((d) => d.owner === dir)

      assert.equal(owner.length, 1, dir)
      assert.equal(owner[0].runner, 'tsc')
      assert.deepEqual(owner[0].outputs, [])
      for (const exported of Object.values(manifest.exports)) {
        assert.ok(
          owner[0].inputs.includes(dir + '/' + exported.slice(2)),
          exported
        )
      }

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
  assert.deepEqual(
    declarations
      .filter((r) => r.owner === 'apps/asyra-design' && r.runner === 'tsc')
      .map((r) => r.args)
      .sort(),
    ['ai-server', 'collaboration-server', 'flow-proof', 'typecheck'].map(
      (suffix) => ['-p', 'tsconfig.' + suffix + '.json']
    )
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

test('type checks own distinct roots and preserve explicit compiler projects and type providers', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const rows = buildDeclarations({ files, read })

  for (const build of rows.filter((o) => o.runner === 'build' && o.project)) {
    const check = rows.find(
      (o) => o.project === build.project && o.runner === 'tsc'
    )

    if (!check) {
      continue
    }

    assert.deepEqual(
      check.members.filter((file) => build.members.includes(file)),
      [],
      build.id
    )
    assert.ok(check.members.length)
  }

  const types = rows.find(
    (op) => op.id === 'typecheck:packages/utils/tsconfig.json'
  )

  assert.ok(
    types.members.includes(
      'packages/utils/src/__tests__/session-cancel-policies.test.ts'
    )
  )
  assert.ok(types.inputs.includes('packages/utils/tsconfig.test-types.json'))
  const config = rows.find(
    (o) => o.project === 'apps/asyra-design/tsconfig.typecheck.json'
  )

  assert.ok(config.tools.includes('vite'))
  assert.throws(
    () =>
      buildDeclarations({
        files,

        read: (f) =>
          f === 'packages/utils/tsconfig.test-types.json'
            ? JSON.stringify({
                extends: './tsconfig.json',
                compilerOptions: { noEmit: true, strict: false }
              })
            : read(f)
      }),
    /type project/i
  )
})

test('declarations retain transitive providers across fresh and restored builds without adding unrelated siblings', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const graph = operationGraph({
    files,
    declarations: buildDeclarations({ files, read })
  })
  const preset = graph.operation('build:packages/preset')

  assert.ok(preset.needs.includes('build:packages/props-manager'))
  assert.ok(preset.mounts.includes('build:packages/props-manager'))
  assert.ok(preset.inputs.includes('packages/props-manager/package.json'))
  assert.ok(!preset.needs.includes('build:packages/factory'))
  assert.ok(preset.mounts.includes('build:packages/factory'))
  assert.ok(preset.inputs.includes('packages/factory/package.json'))
  assert.ok(!preset.mounts.includes('build:packages/ai-agent-runtime'))
  assert.deepEqual(preset.mounts, graph.order(preset.needs).sort())
  assert.ok(
    graph
      .operation('build:packages/ai-agent-runtime')
      .tools.includes('@types/node')
  )
  assert.ok(
    !graph
      .operation('build:packages/input-system')
      .tools.includes('@types/node')
  )
})

test('Design compiler consumes the VTracer declaration without loading the server implementation', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const graph = operationGraph({
    files,
    declarations: buildDeclarations({ files, read })
  })
  const id = 'typecheck:apps/asyra-design/tsconfig.ai-server.json'

  assert.ok(
    graph.consumers('apps/asyra-design/vtracer-tool-server.d.mts').includes(id)
  )
  assert.ok(
    !graph.consumers('apps/asyra-design/vtracer-tool-server.mjs').includes(id)
  )
})

test('library compilation excludes stories, keeps them under a dedicated check and supplies declarations to application type checks', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const list = buildDeclarations({ files, read })
  const graph = operationGraph({ files, declarations: list })
  const id = 'build:packages/design-system'
  const library = graph.operation(id)
  const story = 'packages/design-system/src/components/Button/Button.stories.ts'
  const unit =
    'packages/design-system/src/components/Input/__tests__/Input.test.tsx'
  const checks = list.find(
    (r) => r.owner === library.owner && r.runner === 'tsc'
  )

  for (const file of [story, unit]) {
    assert.ok(!library.inputs.includes(file), file)
    assert.ok(checks.members.includes(file), file)
  }

  assert.equal(checks.testRoots, true)
  assert.ok(!checks.members.includes('packages/design-system/src/index.tsx'))
  assert.ok(library.tools.includes('typescript'))
  assert.ok(library.declarations.includes('index.d.ts'))
  assert.ok(library.declarations.includes('components/Button/Button.d.ts'))
  assert.ok(
    !library.declarations.some(
      (f) => f.includes('stories') || f.includes('__tests__')
    )
  )
  for (const consumer of [
    'apps/asyra-bim/tsconfig.json',
    'apps/asyra-design/tsconfig.typecheck.json'
  ]) {
    assert.ok(graph.operation('typecheck:' + consumer).needs.includes(id))
  }
})

test('Vite production inputs exclude development middleware and retain the explicit Office scene compiler', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const graph = operationGraph({
    files,
    declarations: buildDeclarations({ files, read })
  })

  const manifest = 'apps/asyra-design/package.json'

  for (const id of [
    'build:apps/asyra-design',
    'build:apps/asyra-design/dist/collaboration-server',
    'build:sdk/design'
  ]) {
    assert.ok(graph.operation(id).moduleManifests.includes(manifest), id)
  }

  assert.ok(
    !graph
      .operation('build:sdk/design')
      .moduleManifests.includes('sdk/design/package.json')
  )
  for (const root of [
    'apps/asyra-design',
    'apps/asyra-whiteboard',
    'apps/asyra-office',
    'apps/asyra-bim',
    'apps/asyra-sim',
    'apps/asyra-fieldscope'
  ]) {
    const op = graph.operation('build:' + root)

    assert.deepEqual(
      op.args,
      ['build', '--config', 'vite.build.config.ts'],
      root
    )
    assert.ok(op.inputs.includes(root + '/vite.build.config.ts'))
    for (const target of [
      'vite.config.ts',
      'app-environment.mjs',
      'app-environment.ts',
      'vtracer-tool-server.mjs',
      'server/rooms.ts',
      'server/plugin.ts',
      'server/action-batch.ts'
    ]) {
      assert.ok(!op.inputs.includes(root + '/' + target), root + '/' + target)
    }

    if (root === 'apps/asyra-office') {
      for (const target of ['scene-plugin', 'prepare-scene']) {
        assert.ok(op.inputs.includes(root + '/server/' + target + '.ts'))
      }
    }
  }
})

test('a typed source workspace contributes only its exported modules to the consuming App', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const graph = operationGraph({
    files,
    declarations: buildDeclarations({ files, read })
  })
  const sdk = 'sdk/fieldscope'
  const app = 'apps/asyra-fieldscope'
  const type = 'typecheck:' + sdk + '/tsconfig.json'

  assert.ok(!graph.ids().includes('build:' + sdk))
  assert.ok(
    graph
      .operation(type)
      .members.includes(sdk + '/__tests__/farm-document.test.ts')
  )
  for (const id of ['build:' + app, 'typecheck:' + app + '/tsconfig.json']) {
    const inputs = graph.inputs(id)

    assert.ok(inputs.includes(sdk + '/package.json'))
    assert.ok(inputs.includes(sdk + '/src/domain/crop-models.ts'), id)
    assert.ok(!inputs.includes(sdk + '/__tests__/farm-document.test.ts'))
    assert.ok(!graph.order([id]).includes(type))
  }
})

test('server bundle ownership rejects missing workspaces, malformed and repeated entries', async () => {
  const { buildDeclarations } = await import('../../ci/operations/builds.mjs')
  const file = 'scripts/ci/test-cadence.json'

  for (const serverBundles of [
    { 'apps/absent': ['collaboration-server'] },
    { 'apps/asyra-design': [] },
    { 'apps/asyra-design': ['collaboration-server', 'collaboration-server'] },
    { 'apps/asyra-design': 'collaboration-server' }
  ]) {
    assert.throws(
      () =>
        buildDeclarations({
          files,

          read: (f) =>
            f === file
              ? JSON.stringify({ ...JSON.parse(read(f)), serverBundles })
              : read(f)
        }),
      /Invalid server bundle owner/
    )
  }
})
