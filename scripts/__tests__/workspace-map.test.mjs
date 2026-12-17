import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readJSON = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8'))

test('workspace map and generated commands stay synchronized with the current workspace graph', async () => {
  const { workspaceFiles } = await import('../workspace-index.mjs')

  for (const [file, expected] of workspaceFiles(repositoryRoot)) {
    assert.equal(
      fs.readFileSync(path.join(repositoryRoot, file), 'utf8') === expected,
      true,
      file + ' needs yarn workspaces:sync'
    )
  }
})

const graphData = () =>
  JSON.parse(
    fs
      .readFileSync(
        path.join(repositoryRoot, 'docs/workspace-map.html'),
        'utf8'
      )
      .split('application/json">')[1]
      .split('</script>')[0]
  )

test('diagram ports preserve each declared relationship and each qualified build edge', async () => {
  const { layout } = await import('../workspace-map/overview.js')
  const nodes = graphData()
  const names = new Set(
    nodes.filter((n) => n.group !== 'templates').map((n) => n.id)
  )

  for (const node of nodes) {
    const data = readJSON(node.dir + '/package.json')
    const declared = [
      'dependencies',
      'devDependencies',
      'peerDependencies',
      'optionalDependencies'
    ].flatMap((kind) =>
      Object.keys(data[kind] ?? {})
        .filter((id) => names.has(id))
        .map((id) => [id, kind])
    )

    assert.deepEqual(
      node.edges.filter(([, kind]) => !['template', 'source'].includes(kind)),
      declared
    )
    if (node.group === 'create-app') {
      assert.deepEqual(node.edges, [[node.dir + '/template', 'template']])
    }

    if (node.group === 'templates') {
      const release = readJSON(
        'release-configs/' + node.dir.split('/')[1] + '.json'
      )

      assert.deepEqual(node.edges.at(-1), [
        readJSON(release.src + '/package.json').name,
        'source'
      ])
    }
  }

  for (const build of [false, true]) {
    const { rows, edges } = layout(nodes, build)
    const expected = nodes.filter((n) => !build || n.task)

    assert.deepEqual(
      rows
        .filter((r) => !r.ref)
        .map((r) => r.n.id)
        .sort(),
      expected.map((n) => n.id).sort()
    )
    for (const node of expected) {
      const targets = build
        ? readJSON('turbo.json').tasks[node.task].dependsOn.map(
            (name) => name.split('#')[0]
          )
        : [...new Set(node.edges.map(([name]) => name))]

      assert.deepEqual(
        edges.filter((e) => e.from === node.id).map((e) => e.to),
        targets
      )
    }

    for (const edge of edges) {
      assert.equal(edge.a.n.id, edge.from)
      assert.equal(edge.b.n.id, edge.to)
      assert.doesNotMatch(edge.d, /NaN|undefined/)
    }
  }
})

test('product profiles cover every app and follow the actual preset entrypoints', async () => {
  const nodes = graphData()
  const sources = readJSON('scripts/workspace-map/preset-entries.json')
  const owners = new Set(
    nodes
      .filter(
        (n) =>
          n.group === 'apps' &&
          n.edges.some(([name]) => name === '@asyra/preset')
      )
      .map((n) => n.dir)
  )

  assert.deepEqual(
    new Set(sources.map((file) => file.split('/').slice(0, 2).join('/'))),
    owners
  )
  assert.equal(sources.length, owners.size)
  const ts = await import('typescript')
  const resolver = fs.readFileSync(
    path.join(repositoryRoot, 'packages/preset/src/composition/resolve.ts'),
    'utf8'
  )

  assert.match(resolver, /value \?\? PresetProfiles\['2D'\]/)
  for (const app of nodes.filter((n) => n.group === 'apps')) {
    const entry = sources.find((file) => file.startsWith(app.dir + '/'))

    if (!app.edges.some(([name]) => name === '@asyra/preset')) {
      assert.equal(app.profile, 'Web')
      assert.equal(entry, undefined)
      continue
    }

    assert.ok(entry, app.id)
    const source = ts.createSourceFile(
      entry,
      fs.readFileSync(path.join(repositoryRoot, entry), 'utf8'),
      ts.ScriptTarget.Latest,
      true
    )
    const calls = []

    const visit = (node) => {
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(source) === 'applyPreset'
      ) {
        calls.push(node)
      }

      ts.forEachChild(node, visit)
    }

    visit(source)
    assert.equal(calls.length, 1, app.id)
    const options = calls[0].arguments[1]

    assert.ok(ts.isObjectLiteralExpression(options))
    assert.ok(!options.properties.some((prop) => ts.isSpreadAssignment(prop)))
    const prop = options.properties.find(
      (item) => item.name?.getText(source) === 'profile'
    )
    const expression = prop?.initializer.getText(source)
    const profiles = {
      "PresetProfiles['2D']": '2D',
      "PresetProfiles['3D']": '3D',
      'PresetProfiles.CUSTOM': 'Custom'
    }

    assert.equal(expression ? profiles[expression] : '2D', app.profile, app.id)
  }
})
