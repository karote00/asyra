import { digest } from '../../ci/planning/identity.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { createHash } from 'node:crypto'

export const operation = (id, inputs, extras = {}) => ({
  id,
  inputs,
  events: ['pr', 'main', 'local', 'weekly'],
  owner: 'sample',
  runner: 'contract',
  args: [id],
  ...extras
})

export const ref = (text) => createHash('sha1').update(text).digest('hex')

export const tree = (contents) => ({
  entries: new Map(
    Object.entries(contents).map(([name, value]) => [
      name,
      typeof value === 'string'
        ? { oid: ref(value), mode: '100644', size: Buffer.byteLength(value) }
        : value
    ])
  ),

  read(file) {
    if (!(file in contents)) {
      throw new Error('absent input')
    }

    return contents[file]
  }
})

export const identity = (n = 1) => ({
  repo: 'sample/project',
  request: 42,
  domain: 'hosted',
  event: 'pr',
  head: ref('head' + n),
  tree: ref('tree' + n),
  base: ref('main'),
  attempt: 1,
  run: n,
  policy: ref('policy'),
  platform: 'linux-x64-node24',
  producer: 'trusted',
  fork: false
})

export const fixture = {
  'sim.test.mjs': 'one',
  'design.test.mjs': 'first',
  'app.ts': 'code',
  'bridge.ts': 'glue',
  'data/sample.json': '{}',
  '.gitignore': 'ignored'
}

export function graph({ entries }) {
  const files = [...entries.keys()]
  const defs = [
    operation('sim', ['sim.test.mjs']),
    operation('compile', ['app.ts'], {
      runner: 'build',
      outputs: ['dist'],
      events: [],
      tools: ['typescript']
    }),
    operation('design', ['design.test.mjs', 'bridge.ts', 'data/*.json'], {
      needs: ['compile'],
      tools: ['vitest']
    }),
    operation('delivery', ['bridge.ts'], {
      needs: ['compile'],
      tools: ['vitest']
    }),
    operation('lint', ['app.ts'], {
      runner: 'eslint',
      args: ['app.ts'],
      tools: ['eslint']
    }),
    operation('naming', ['app.ts'], { runner: 'naming', args: ['app.ts'] }),
    operation('dependency', ['app.ts'], {
      runner: 'dependency',
      args: ['app.ts'],
      tools: ['typescript']
    })
  ]

  return operationGraph({ files, declarations: defs })
}

export function example(changes = {}, overrides = {}) {
  return {
    identity: identity(),

    collect: () => ({
      base: tree(fixture),
      current: tree({ ...fixture, ...changes })
    }),

    tools: (row) =>
      row.tools.map((name) => ({ kind: 'tools', key: digest(name) })),

    compile: graph,
    ...overrides
  }
}
