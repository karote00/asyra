import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'
import { filesForGates, reviewFiles } from '../../ci/acceptance/gates.mjs'
import { checkResults } from '../../ci/acceptance/results.mjs'

const base = 'scripts/__tests__/operations/'

test('every local proof has an owner and is charged once across sixteen requirements', () => {
  const observed = readdirSync(base)
    .filter((n) => n.endsWith('.cases.mjs'))
    .map((n) => base + n)
    .sort()
  const plan = filesForGates(observed, (f) => readFileSync(f, 'utf8'))

  assert.deepEqual([...plan.keys()].sort(), observed)
  assert.equal(new Set([...plan.values()].flatMap((v) => v.gates)).size, 16)
  assert.ok(plan.get(base + 'routing.cases.mjs').gates.includes(16))
  for (const paths of [
    observed.slice(1),
    [...observed, observed[0]],
    [...observed, base + 'other.cases.mjs']
  ]) {
    assert.throws(() => reviewFiles(paths))
  }

  assert.throws(() =>
    filesForGates(observed, (f) =>
      f === observed[0] ? 'export {}' : readFileSync(f, 'utf8')
    )
  )
})

const file = base + 'example.cases.mjs'
const entryFile = path.resolve(file)
const name = 'single rule'
const data = {
  file: entryFile,
  entryFile,
  line: 3,
  column: 1,
  name,
  testId: 1,
  nesting: 0
}
const counts = {
  tests: 1,
  passed: 1,
  skipped: 0,
  failed: 0,
  cancelled: 0,
  todo: 0,
  suites: 0
}
const plan = new Map([
  [
    file,
    { gates: [1], cases: [{ file, line: 3, column: 1, title: name, count: 1 }] }
  ]
])

function events() {
  return [
    { type: 'test:enqueue', data: { ...data, type: 'test' } },
    { type: 'test:pass', data: { ...data, details: { type: 'test' } } },
    {
      type: 'test:summary',
      data: { file: entryFile, entryFile, counts: { ...counts }, success: true }
    },
    { type: 'test:summary', data: { counts: { ...counts }, success: true } }
  ]
}

test('the local verifier rejects omissions, substitutions, duplicates and skipped cases despite a green summary', async () => {
  const accepted = await checkResults(plan, events())

  assert.equal(accepted.length, 1)
  assert.equal(accepted[0].file, file)
  for (const mutate of [
    (rows) => rows.shift(),
    (rows) => {
      const wrapper = {
        type: 'test:enqueue',
        data: { file: entryFile, name: file }
      }

      rows.unshift(wrapper, wrapper)
    },
    (rows) => rows.splice(1, 1),
    (rows) => rows.splice(2, 1),
    (rows) => rows.pop(),
    (rows) => rows.push(rows.at(-1)),
    (rows) => rows.splice(1, 0, rows[1]),
    (rows) => (rows[1].data.skip = true),
    (rows) => (rows[1].data.todo = true),
    (rows) => (rows[1].type = 'test:fail'),
    (rows) => (rows[1].data.name = 'different'),
    (rows) => (rows[1].data.entryFile = path.resolve('unplanned.mjs')),
    (rows) => (rows[0].data.file = path.resolve('other.mjs')),
    (rows) => (rows[2].data.counts.tests = 2),
    (rows) => (rows[3].data.counts.failed = 1),
    (rows) => rows.slice(0, 2).forEach((r) => (r.data.line = 2))
  ]) {
    const sample = events()

    mutate(sample)
    await assert.rejects(checkResults(plan, sample))
  }
})

test('routing acceptance has a single local entry without implicit package lifecycle work', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))

  assert.equal(
    scripts['validate:routing'],
    'node scripts/ci/acceptance/local.mjs'
  )
  for (const phase of ['pre', 'post']) {
    assert.equal(scripts[phase + 'validate:routing'], undefined)
  }
})
