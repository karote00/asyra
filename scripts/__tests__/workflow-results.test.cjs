/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { collect } = require('../ci/workflow-results.cjs')
const {
  identity,
  makeScope,
  workspaceResult,
  report,
  envelopes,
  assess
} = require('./workflow-fixtures.cjs')

test('an incremental plan cannot satisfy a full cadence', () => {
  for (const cadence of ['weekly', 'release', 'full']) {
    assert.notEqual(
      assess(envelopes(), {}, makeScope({ cadence })).status,
      'passed',
      cadence
    )
  }
})

test('an unexpected failed lint receipt cannot be marked successful', () => {
  const scope = makeScope()
  const record = workspaceResult(scope.workspaceMatrix[0], scope)

  record.lintResult = { mode: 'full', status: 'failed' }
  assert.notEqual(
    assess(envelopes(), { workspaceResults: [record] }, scope).status,
    'passed'
  )
})

test('a successful workspace requires exactly the selected test receipt', () => {
  const scope = makeScope()
  const record = workspaceResult(scope.workspaceMatrix[0], scope)

  for (const extra of [
    { status: 'failed' },
    { status: 'zero-tests' },
    { inputs: ['other'] }
  ]) {
    const testResult = { ...record.testResult, ...extra }

    assert.notEqual(
      assess(
        envelopes(),
        {
          workspaceResults: [{ ...record, testResult }]
        },
        scope
      ).status,
      'passed',
      JSON.stringify(extra)
    )
  }
})

test('a passing observation cannot overrule a contradictory producer status', () => {
  const evidence = envelopes()

  evidence[0].cases[0].status = 'failed'
  assert.notEqual(assess(evidence).status, 'passed')
})

test('every reported browser case must pass even outside the critical case list', () => {
  for (const results of [
    [],
    ['failed'],
    ['interrupted'],
    ['skipped'],
    ['timedOut'],
    ['failed', 'passed']
  ]) {
    const r = report([1, 2])
    const specs = r.suites[0].suites[0].specs
    const extra = structuredClone(specs[0])

    extra.title = 'additional browser case'
    extra.tests[0].results = results.map((status) => ({ status }))
    specs.push(extra)
    const collected = collect(r, 'collaboration', identity)

    assert.notEqual(
      assess([envelopes()[0], collected]).status,
      'passed',
      JSON.stringify(results)
    )
  }
})

test('selected E2E suites require exact outcomes and unselected suites stay skipped', () => {
  const scope = makeScope({ e2eSuites: ['collaboration'] })
  const incomplete = assess(envelopes(), { e2eSuiteResults: {} }, scope)

  assert.notEqual(incomplete.status, 'passed')

  const results = {
    'render-contracts': 'skipped',
    functional: 'skipped',
    collaboration: 'success'
  }
  const complete = assess(envelopes(), { e2eSuiteResults: results }, scope)

  assert.equal(complete.status, 'passed')
  assert.equal(
    complete.cases.find(({ id }) => id === 'design.delete')?.status,
    'not-selected'
  )
  assert.notEqual(
    assess(
      envelopes(),
      { e2eSuiteResults: { ...results, collaboration: 'skipped' } },
      scope
    ).status,
    'passed'
  )
  assert.notEqual(
    assess(
      envelopes(),
      { e2eSuiteResults: { ...results, functional: 'success' } },
      scope
    ).status,
    'passed'
  )
})

test('successful collaboration forwarding cannot hide a failed functional sibling', () => {
  const result = assess(envelopes(), {
    e2e: 'failure',
    designForwarder: 'failure',
    collaborationForwarder: 'success',
    e2eSuiteResults: {
      'render-contracts': 'success',
      functional: 'failure',
      collaboration: 'success'
    }
  })

  assert.notEqual(result.status, 'passed')
  assert.ok(
    result.blockers.includes('e2e functional: selected suite did not succeed')
  )
  assert.ok(
    !result.blockers.some((blocker) =>
      blocker.startsWith('collaborationForwarder:')
    )
  )
})

test('a Delete assertion failure survives missing downstream observations and failed jobs', () => {
  const r = report([0])

  r.suites[0].suites[0].specs[0].tests[0].results[0].status = 'failed'
  const result = assess(
    [collect(r, 'design', identity), collect(null, 'collaboration', identity)],
    { validate: 'success', e2e: 'failure' }
  )

  assert.equal(result.status, 'failed')
  assert.equal(result.cases[0].status, 'failed')
  assert.equal(result.cases[1].status, 'unverified')
})
for (const status of ['skipped', 'interrupted', 'unknown']) {
  test(status + ' cannot pass', () => {
    const r = report([0])

    r.suites[0].suites[0].specs[0].tests[0].results[0].status = status
    assert.notEqual(
      assess([collect(r, 'design', identity), envelopes()[1]]).status,
      'passed'
    )
  })
}

test('failed retry followed by pass remains failed', () => {
  const r = report([0])

  r.suites[0].suites[0].specs[0].tests[0].results = [
    { status: 'failed' },
    { status: 'passed' }
  ]
  assert.equal(collect(r, 'design', identity).cases[0].status, 'failed')
})
for (const variant of [
  'missing',
  'duplicate',
  'wrong-project',
  'expected-failure',
  'errors'
]) {
  test(variant + ' report is unverified', () => {
    const r = report([0])
    const specs = r.suites[0].suites[0].specs

    if (variant === 'missing') {
      specs.length = 0
    }

    if (variant === 'duplicate') {
      specs.push(structuredClone(specs[0]))
    }

    if (variant === 'wrong-project') {
      specs[0].tests[0].projectName = 'firefox'
    }

    if (variant === 'expected-failure') {
      specs[0].tests[0].expectedStatus = 'failed'
    }

    if (variant === 'errors') {
      r.errors.push({ message: 'do not expose report text' })
    }

    assert.equal(collect(r, 'design', identity).cases[0].status, 'unverified')
  })
}

for (const key of Object.keys(identity)) {
  test('mismatched ' + key + ' cannot pass', () => {
    const e = envelopes()

    e[0].identity[key] += 'x'
    assert.equal(assess(e).status, 'unverified')
  })
}

test('malformed envelope, removed or duplicated cases cannot weaken inventory', () => {
  for (const records of [[], [null], [{ producer: 'design' }]]) {
    assert.notEqual(assess(records).status, 'passed')
  }

  const e = envelopes()

  e[0].cases = []
  assert.equal(assess(e).status, 'unverified')
  const d = envelopes()

  d.push(d[0])
  assert.equal(assess(d).status, 'unverified')
  const changed = envelopes()

  changed[0].cases[0].status = 'passed'
  changed[0].cases[0].observations[0].results = ['failed']
  assert.notEqual(assess(changed).status, 'passed')
})
test('dependency failure or cancellation blocks green even if selected cases passed', () => {
  for (const outcome of ['failure', 'cancelled', 'skipped', '']) {
    assert.notEqual(
      assess(envelopes(), { validate: outcome, e2e: 'success' }).status,
      'passed'
    )
  }
})
test('bounded output contains no raw report messages or stdout', () => {
  const r = report([0])

  r.secret = 'SENSITIVE_VALUE'
  r.errors = [{ message: 'SENSITIVE_VALUE' }]
  assert.ok(
    !JSON.stringify(collect(r, 'design', identity)).includes('SENSITIVE_VALUE')
  )
})
test('existing required E2E check names succeed for producers or declared skips', () => {
  const { spawnSync } = require('node:child_process')
  const root = path.resolve(__dirname, '../..')
  const main = fs.readFileSync(
    path.join(root, '.github/workflows/main.yml'),
    'utf8'
  )
  const e2e = fs.readFileSync(
    path.join(root, '.github/workflows/e2e.yml'),
    'utf8'
  )

  for (const [job, output] of [
    ['e2e-tests', 'design-result'],
    ['collaboration-e2e-tests', 'collaboration-result']
  ]) {
    assert.ok(
      e2e.includes(output + ':\n        value: ${{ jobs.' + job + '.result }}')
    )
    const block = main.match(
      new RegExp(
        '^  ' + job + ':\\n([\\s\\S]*?)(?=^  [a-z]|$(?![\\s\\S]))',
        'm'
      )
    )?.[1]

    assert.ok(block, 'missing existing required check: ' + job)
    assert.match(block, /needs: \[scope, design-e2e\]/)
    assert.match(
      block,
      /!cancelled\(\).*github.event.pull_request.draft == false/
    )
    assert.ok(
      block.includes(
        'E2E_PRODUCER_RESULT: ${{ needs.design-e2e.outputs.' + output + ' }}'
      )
    )
    const command = block.match(/run: \|\n([\s\S]*?)(?=\n\n|$)/)?.[1]

    assert.ok(command)
    for (const [selected, workflowResult, result, expected] of [
      ['true', 'success', 'success', true],
      ['true', 'failure', 'success', true],
      ['true', 'success', 'failure', false],
      ['true', 'failure', 'failure', false],
      ['true', 'failure', '', false],
      ['true', 'failure', 'skipped', false],
      ['true', 'failure', 'cancelled', false],
      ['true', 'cancelled', 'success', false],
      ['true', 'skipped', 'success', false],
      ['false', 'skipped', '', true],
      ['false', 'success', 'success', false]
    ]) {
      const script = command
        .split('\n')
        .map((line) => line.replace(/^ {10}/, ''))
        .join('\n')
      const run = spawnSync('bash', ['-c', script], {
        env: {
          PATH: process.env.PATH,
          E2E_PRODUCER_RESULT: result,
          E2E_SUITE_SELECTED: selected,
          DESIGN_E2E_WORKFLOW_RESULT: workflowResult
        }
      })

      assert.equal(
        run.status === 0,
        expected,
        job + ': ' + selected + '/' + workflowResult + '/' + result
      )
    }
  }
})

test('a focused functional plan requires exact evidence even without the delete sentinel', () => {
  const scope = makeScope({ functionalFiles: ['e2e/app.spec.ts'] })
  const current = report([0])

  current.suites[0].suites[0].specs[0].file = 'app.spec.ts'
  const evidence = collect(current, 'design', identity)
  const collaboration = envelopes()[1]

  assert.equal(assess([evidence, collaboration], {}, scope).status, 'passed')
  for (const records of [
    [collaboration],
    envelopes(),
    [evidence, evidence, collaboration],
    [{ ...evidence, reportValid: false }, collaboration],
    [
      { ...evidence, observedFiles: ['app.spec.ts', 'extra.spec.ts'] },
      collaboration
    ]
  ]) {
    assert.equal(assess(records, {}, scope).status, 'unverified')
  }
})

test('same-file Design substitutions fail the selected journey digest', () => {
  const file = 'e2e/app.spec.ts'
  const scope = makeScope({
    functionalFiles: [file],
    functionalCases: [
      { file, id: 'startup', title: 'Editor loads', project: 'chromium' }
    ]
  })
  const actual = report([0])

  actual.suites[0].title = 'app.spec.ts'
  const suite = actual.suites[0].suites[0]

  suite.title = 'Editor'
  const spec = suite.specs[0]

  spec.file = 'app.spec.ts'
  spec.title = 'loads'

  const result = () =>
    assess([collect(actual, 'design', identity), envelopes()[1]], {}, scope)

  assert.equal(result().status, 'passed')
  spec.title = 'different'
  assert.equal(result().status, 'unverified')
  spec.title = 'loads'
  suite.specs.push({ ...spec, title: 'extra' })
  assert.equal(result().status, 'unverified')
})
