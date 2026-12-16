import assert from 'node:assert/strict'
import test from 'node:test'
import { inputGraph } from '../../ci/operations/inputs.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'

function inventory(text, files = [], rule = {}) {
  const entry = 'src/entry.mjs'
  const names = [entry, ...files]
  const sources = inputGraph({
    files: names,
    roots: [entry],

    read(file) {
      assert.equal(file, entry)

      return "import fs,{existsSync as present} from 'node:fs';" + text
    },

    cwd: () => 'src',

    declarations: { [entry]: rule }
  })

  return operationGraph({
    files: names,
    sources,
    declarations: [
      {
        id: 'test',
        owner: 'src',
        runner: 'node',
        events: ['pr'],
        args: ['--test', entry],
        roots: [entry]
      }
    ]
  })
}

test('a presence check observes creation and removal without treating the content as an input', () => {
  const file = 'src/options.json'
  const query = "present('options.json')"
  const graph = inventory(query, [file])

  assert.deepEqual(graph.consumers(file), ['test'])
  assert.deepEqual(graph.operation('test').presence, [file])
  assert.deepEqual(graph.operation('test').inputs, ['src/entry.mjs'])
  assert.deepEqual(inventory(query).operation('test').absent, [file])
  const alsoRead = inventory(query + ";fs.readFileSync('options.json')", [file])

  assert.deepEqual(alsoRead.operation('test').presence, [])
  assert.ok(alsoRead.operation('test').inputs.includes(file))
})
test('directory selection watches immediate names, copies and stat watch content and unknown paths block', () => {
  const list = "fs.readdirSync('./data')"
  const a = inventory(list, [
    'src/data/file',
    'src/data/nested/a',
    'src/unrelated'
  ])
  const b = inventory(list, ['src/data/file', 'src/data/nested/b'])

  assert.deepEqual(a.operation('test').directories, [
    { path: 'src/data', members: ['file', 'nested/'] }
  ])
  assert.deepEqual(
    a.operation('test').directories,
    b.operation('test').directories
  )
  assert.deepEqual(a.consumers('src/unrelated'), [])
  for (const verb of [
    'statSync',
    'lstatSync',
    'copyFileSync',
    'createReadStream'
  ]) {
    const graph = inventory('fs.' + verb + "('data/file')", ['src/data/file'])

    assert.ok(graph.operation('test').inputs.includes('src/data/file'), verb)
  }

  for (const expr of [
    'fs.readdirSync(expr)',
    'present(expr)',
    'fs.promises.stat(expr)',
    'fs.copyFileSync(expr,dest)',
    "fs.readdirSync('e2e')",
    "present('../e2e/input.ts')"
  ]) {
    assert.throws(() => inventory(expr), undefined, expr)
  }
})
test('missing and multiply declared probes cannot turn a required input into a scratch file', () => {
  const entry = 'present(path.join(dir, file))'
  const expr = 'path.join(dir, file)'
  const probes = { presence: { [expr]: ['data/a'] } }

  assert.deepEqual(
    inventory(entry, ['data/a'], { probes }).operation('test').presence,
    ['data/a']
  )
  assert.throws(() =>
    inventory(entry, ['data/a'], {
      probes,
      runtime: { presence: { [expr]: 'scratch' } }
    })
  )
  assert.throws(() => inventory('', [], { probes }))
})

test('normalizing a repository path does not observe every child of the directory', () => {
  const graph = inventory("fs.realpathSync('..')", ['docs/changes.md'])

  assert.deepEqual(graph.operation('test').directories, [])
  assert.deepEqual(graph.operation('test').presence, [])
})
