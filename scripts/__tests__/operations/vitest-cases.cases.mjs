import test from 'node:test'
import assert from 'node:assert/strict'
import { fileLinks } from '../../ci/operations/syntax.mjs'
import { verifyRegistration } from '../../ci/execution/vitest-membership.mjs'

const file = 'sample.test.ts'

function registrations(source) {
  return fileLinks(file, "import {test,it,describe} from 'vitest'\n" + source)
    .vitestCases
}

test('verify literal, loop and dynamic membership separately from Vitest results', () => {
  const cases = registrations(
    "it('plain',()=>{})\nit.each([1,2])('row %d',()=>{})\nfor(const sample of inputs){\ntest(sample,()=>{})\n}"
  )

  assert.equal(cases.length, 3)
  const collected = ['plain', 'row 1', 'row 2', 'same', 'same'].map(
    (name, i) => ({ name, id: 'test-' + i, line: [2, 3, 3, 5, 5][i] })
  )
  const domains = [{ key: cases[2].domains[0].key, size: 2 }]
  const evidence = {
    domains,
    collected,
    started: collected.map((c) => c.id),
    finished: collected.map((c) => ({ ...c, status: 'passed' }))
  }

  verifyRegistration(cases, evidence)
  for (const change of [
    (r) => r.collected.pop(),
    (r) => r.domains.pop(),
    (r) => {
      r.domains[0].size = 0
    },
    (r) => {
      r.domains[0].size = 3
    },
    (r) => r.started.push('test-1'),
    (r) => r.finished.pop(),
    (r) => {
      r.finished[1].status = 'skipped'
    },
    (r) => {
      r.finished[2].name = 'substituted'
    },
    (r) => {
      r.collected[0].name = r.finished[0].name = 'substituted'
    },
    (r) => {
      r.collected[2].line = r.finished[2].line = 5
    },
    (r) => {
      r.collected[2].id = r.finished[2].id = r.started[2] = 'test-1'
    },
    (r) => {
      r.collected = []
      r.finished = []
      r.started = []
    }
  ]) {
    const bad = structuredClone(evidence)

    change(bad)
    assert.throws(() => verifyRegistration(cases, bad))
  }
})

test('unreviewed conditional, hidden and skipped registrations cannot reduce the expected set', () => {
  for (const code of [
    "it.skip('missing',()=>{})",
    "test.only('one',()=>{})",
    "if(ok) it('maybe',()=>{})",
    "register(()=>it('hidden',()=>{}))",
    "it.each([])('empty',()=>{})",
    "describe.skip('group',()=>it('x',()=>{}))"
  ]) {
    assert.throws(
      () =>
        verifyRegistration(registrations(code), {
          domains: [],
          collected: [],
          started: [],
          finished: []
        }),
      /Unverified Vitest registration/,
      code
    )
  }
})
