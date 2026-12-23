import { inputGraph } from '../../ci/operations/inputs.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  gitCandidate,
  gitBytes,
  applyLocalChanges
} from '../../ci/planning/trees.mjs'
import { identity, tree } from './plan-examples.mjs'
import { sim } from './expectations.mjs'
import { planSources } from '../../ci/planning/sources.mjs'
import { syntaxIndex } from '../../ci/planning/syntax-index.mjs'
import { fileLinks } from '../../ci/operations/syntax.mjs'

test('a cache hit closes source imports without re-opening either blob', () => {
  const texts = {
    'spec.mjs': "import './helper.mjs'",
    'helper.mjs': 'export const n=1'
  }
  const graph = inputGraph({
    files: Object.keys(texts),
    roots: ['spec.mjs'],

    read: (file) => assert.fail('unexpected read - ' + file),

    links: (file) => fileLinks(file, texts[file])
  })

  assert.deepEqual(graph.consumers('helper.mjs'), ['spec.mjs'])
})
test('parser records require an authentic digest, tool identity and exact file object', () => {
  const file = 'a.ts'
  const start = tree({ [file]: 'code' })
  const index = syntaxIndex({ identity: identity() })

  const parse = () => fileLinks(file, "import '../foo'")

  const live = index.forTree(start).syntax(file, parse)
  const cached = {
    ...index.save(),

    authenticate: () => true
  }

  for (const [item, patch, revision, count] of [
    [cached, {}, start, 0],
    [cached, {}, tree({ [file]: 'other' }), 1],
    [
      {
        ...cached,

        authenticate: () => false
      },
      {},
      start,
      1
    ],
    [{ ...cached, digest: 'forged' }, {}, start, 1],
    [cached, { platform: 'new' }, start, 1],
    [cached, { policy: 'new' }, start, 1],
    [cached, { fork: true }, start, 1],
    [cached, { request: 52 }, start, 1],
    [cached, { producer: 'other' }, start, 1]
  ]) {
    let calls = 0
    const fresh = syntaxIndex({
      identity: { ...identity(), ...patch },
      priorIndex: item
    })

    assert.deepEqual(
      fresh.forTree(revision).syntax(file, () => {
        calls++

        return parse()
      }),
      live
    )
    assert.equal(calls, count)
  }
})
test('a real cold Git tree and a warm index select the same Sim contract with no installed product or browser data', async (t) => {
  const git = (name) => gitBytes(['rev-parse', name]).toString().trim()

  const id = {
    ...identity(),
    head: git('HEAD'),
    tree: gitBytes(['write-tree']).toString().trim(),
    base: git('HEAD')
  }
  let previous
  const chosen = [
    ...['dependency', 'eslint', 'naming', 'test'].map(
      (label) => label + ':' + sim
    )
  ]
  const counts = []

  for (const suffix of ['first', 'second']) {
    const observed = []
    const parsed = []
    const { current: base } = gitCandidate({
      identity: id,

      observe: (record) => observed.push(record)
    })()

    const current = applyLocalChanges(base, [sim], () => ({
      mode: '100644',
      bytes: Buffer.from(base.read(sim) + '\n// ' + suffix + '\n')
    }))
    let saved
    const plan = await planSources({
      identity: id,

      collect: () => ({ base, current }),

      priorIndex: previous,

      saveIndex(value) {
        saved = value
      },

      observeSyntax(record) {
        assert.doesNotMatch(
          record.file,
          /\/e2e\/|\.browser\.spec\.|\.manual\.test\.|\.profile\.test\./
        )
        if (!record.reused) {
          parsed.push(record.file)
        }
      }
    })

    assert.deepEqual(plan.required, chosen)
    assert.deepEqual([...plan.execute].sort(), chosen)
    assert.deepEqual(plan.resources.map((r) => r.kind).sort(), [
      'checkout',
      'installation',
      'installation'
    ])
    const installations = plan.resources.filter(
      (r) => r.kind === 'installation'
    )

    assert.deepEqual(
      installations.map((r) => r.key).sort(),
      ['dependency', 'eslint']
        .flatMap((runner) => plan.operations[runner + ':' + sim].tools)
        .sort()
    )
    for (const runner of ['dependency', 'eslint']) {
      const operation = plan.operations[runner + ':' + sim]

      assert.equal(operation.tools.length, 1)
      const material = installations.find((r) => r.key === operation.tools[0])

      assert.ok(
        material.project.dependencies[
          runner === 'dependency' ? 'typescript' : 'eslint'
        ]
      )
    }

    const source = plan.resources.find((r) => r.kind === 'checkout')

    assert.ok(!source.paths.some((f) => /\/e2e\/|\.manual\.test\./.test(f)))
    if (previous) {
      assert.deepEqual(parsed, [sim])
      assert.deepEqual(
        observed.map((r) => r.oid),
        [base.entries.get(sim).oid]
      )
    } else {
      assert.equal(parsed.filter((f) => f === sim).length, 2)
    }

    if (previous) {
      const unchanged = base.entries.get(
        'packages/utils/src/__tests__/number.test.ts'
      ).oid

      assert.equal(
        observed.some((line) => line.oid === unchanged),
        false
      )
    }

    if (previous) {
      assert.ok(saved.content.comparison)
      let compiled = 0
      const incremental = await planSources({
        identity: { ...id, request: id.request + 1 },

        collect: () => ({ base: current, current: base }),

        priorIndex: {
          ...saved,
          sourceRequest: id.request,

          authenticate: (value) => value === saved.content
        },

        measure(name, run) {
          if (name === 'compile') {
            compiled++
          }

          return run()
        }
      })

      assert.equal(compiled, 1)
      // Give the independent cold oracle its own object cache and read counter.
      const fresh = gitCandidate({ identity: id })().current
      const before = applyLocalChanges(fresh, [sim], () => ({
        mode: '100644',
        bytes: current.bytes(sim)
      }))
      const reference = await planSources({
        identity: { ...id, request: id.request + 1 },

        collect: () => ({ base: before, current: fresh }),

        priorIndex: {
          ...saved,

          authenticate: () => false
        }
      })

      assert.deepEqual(incremental, reference)
      const reparsed = []
      const cross = await planSources({
        identity: { ...id, request: id.request + 1 },

        collect: () => ({ base, current }),

        priorIndex: {
          ...saved,
          sourceRequest: id.request,

          authenticate: (value) => value === saved.content
        },

        observeSyntax: (row) => {
          if (!row.reused) {
            reparsed.push(row.file)
          }
        }
      })

      assert.deepEqual(reparsed, [])
      assert.deepEqual(cross.required, plan.required)
      assert.deepEqual(cross.operations, plan.operations)
      assert.deepEqual(cross.groups, plan.groups)
      assert.deepEqual(cross.resources, plan.resources)
    }

    previous = {
      ...saved,

      authenticate: () => true
    }
    assert.equal(new Set(observed.map((i) => i.oid)).size, observed.length)
    counts.push({
      parses: parsed.length,
      objects: observed.length,
      bytes: observed.reduce((n, v) => n + v.bytes, 0)
    })
  }

  t.diagnostic(JSON.stringify(counts))
  assert.ok(counts[1].bytes < counts[0].bytes)
})
