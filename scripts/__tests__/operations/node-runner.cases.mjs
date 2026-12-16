import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileLinks } from '../../ci/operations/syntax.mjs'
import { nodeRequirements } from '../../ci/operations/node-cases.mjs'
import { runNode, verifyNode } from '../../ci/execution/node.mjs'
import { sim, workflow } from './expectations.mjs'

const manifest = 'apps/asyra-sim/package.json'

function operation(file, data = []) {
  const text = readFileSync(file, 'utf8')
  const cases = nodeRequirements(file, fileLinks(file, text).registrations)

  return {
    id: 'test:' + file,
    runner: 'node',
    args: ['--test', file],
    inputs: [file, ...data],
    cases
  }
}

test('a child-free Node worker sees one exact Sim case and reads all three files, with no other grant', () => {
  const op = operation(sim, [workflow, manifest])
  const observed = runNode(sim, op.inputs)
  const result = verifyNode(op, observed)

  assert.deepEqual(result.reads, [...op.inputs].sort())
  assert.equal(result.cases.length, 1)
  assert.equal(result.launches.length, 1)
  for (const file of [manifest, workflow]) {
    const attempt = runNode(
      sim,
      op.inputs.filter((f) => f !== file)
    )

    assert.ok(
      attempt.events.some(
        (e) => e.type === 'denied' && e.permission === 'FileSystemRead'
      )
    )
    assert.throws(() => verifyNode(op, attempt))
  }
})
test('a wrapped process never starts and a caught file denial cannot become a green result', () => {
  const file = 'scripts/__tests__/fixtures/denied-node-probe.mjs'
  const op = operation(file)
  const result = runNode(file, op.inputs)

  assert.equal(result.stdout, '')
  assert.equal(
    result.events.find((e) => e.type === 'summary')?.success,
    true,
    result.stderr
  )
  assert.deepEqual(
    result.events.filter((e) => e.type === 'denied').map((e) => e.permission),
    ['ChildProcess', 'FileSystemRead', 'FileSystemRead']
  )
  assert.throws(() => verifyNode(op, result), /launch/)
  assert.throws(() => runNode(file, [file, 'products/e2e/payments.spec.ts']))
})
test('missing observations, duplicate results, substituted IDs, unknown files and forged summaries fail', () => {
  const op = operation(sim, [workflow, manifest])
  const valid = runNode(sim, op.inputs)

  for (const probe of ['sibling', 'artifact']) {
    const file = 'scripts/__tests__/fixtures/' + probe + '-probe.mjs'

    assert.throws(() => runNode(file, [file]), /Invalid source grant/)
  }

  verifyNode(op, valid)
  for (const type of ['start', 'test:enqueue', 'test:pass', 'summary', 'end']) {
    const modified = structuredClone(valid)
    const at = modified.events.findIndex((e) => e.type === type)

    modified.events.splice(at, 1)
    assert.throws(() => verifyNode(op, modified), type)
    const twice = structuredClone(valid)

    twice.events.splice(at, 0, twice.events[at])
    assert.throws(() => verifyNode(op, twice), type)
  }

  for (const edit of [
    { name: 'replacement' },
    { file: 'other' },
    { skip: true },
    { todo: true },
    { column: 999 }
  ]) {
    const altered = structuredClone(valid)

    for (const event of altered.events.filter((e) =>
      e.type.startsWith('test:')
    )) {
      Object.assign(event, edit)
    }

    assert.throws(() => verifyNode(op, altered))
  }

  const forged = structuredClone(valid)

  forged.events.splice(1, 0, {
    type: 'access',
    kind: 'read',
    file: 'sibling.mjs'
  })
  assert.throws(() => verifyNode(op, forged))
})
test('dynamic registrations require the full literal cross product or reviewed external members', () => {
  const file = 'contract.mjs'

  function requireCases(body, sets) {
    const text = "import test from 'node:test'\n" + body

    return nodeRequirements(file, fileLinks(file, text).registrations, sets)
  }

  const list = requireCases(
    "for(const group of ['a','b'])for(const item of [1,2,3])test(group+item,()=>{})"
  )

  assert.equal(list[0].count, 6)
  const external = 'for(const id of external)test(id,()=>{})'

  assert.throws(() => requireCases(external))
  assert.throws(() => requireCases(external, [['a', 'a']]))
  assert.equal(requireCases(external, [['a', 'b']])[0].count, 2)
  assert.throws(() =>
    requireCases("if(process.env.OPT_IN)test('extra',()=>{})")
  )
})
