import fs from 'node:fs'
import assert from 'node:assert/strict'
import ts from 'typescript'
import {
  nodeRegistrations,
  nodeRequirements
} from '../operations/node-cases.mjs'
import { requiredReaders } from '../../__tests__/operations/expectations.mjs'

// Local acceptance only. No operation selector or worker imports this registry.
// One module can supply evidence for several requirements without running again.
const requirements = [
  ['Completeness', 'catalog index suites projects build cutover acceptance'],
  ['Necessity', 'routing group projects admission file-checks'],
  [
    'Required coverage',
    'audit-delivery audit-policy audit-registry history node-runner vitest-cases vitest-inputs compiler-inventory acceptance'
  ],
  [
    'Isolation',
    'boundary suites entrypoints browser-schedule bim sim-platform vitest-runner node-runner worktree-isolation runtime-tools local-source'
  ],
  ['Recursion', 'graph fixtures node-probes launcher entrypoints operations'],
  ['Composition', 'planning operations dispatch'],
  [
    'Freshness',
    'planning membership modules resources history-reuse file-checks audit-delivery'
  ],
  [
    'Failure handling',
    'local-inputs local-runner local-source browser-candidate browser-delivery delivery events admission audit-policy node-runner history-reuse record-sync'
  ],
  [
    'Work counts',
    'dispatch group bootstrap sequence scheduling preparation transport measurement'
  ],
  [
    'Cross-push reuse',
    'independent-files installation group compiler-delivery history-reuse hosted-history policy-history planner-origins vitest-delivery'
  ],
  [
    'Reverse coverage',
    'graph index access documentation build membership vitest-inputs'
  ],
  [
    'Actual effects',
    'analysis-delivery node-contracts node-packages node-probes node-tools compiler compiler-inventory compiler-delivery bundler editor-delivery launcher record-sync release-fixtures supervisor-fixtures collaboration-processes release-processes tool-processes design-processes sim-platform site-build vitest-delivery vitest-runner'
  ],
  ['Exclusion integrity', 'file-batch file-checks syntax-review history'],
  [
    'Resource necessity',
    'resources installation group bootstrap bundler hosted hosted-assets'
  ],
  [
    'Revision sequences',
    'sequence events trees bootstrap integration material-origins browser-integration transition'
  ],
  [
    'Independent verification',
    'delivery routing cutover acceptance node-runner vitest-cases file-batch operations'
  ]
]

export function reviewFiles(files) {
  assert.equal(requirements.length, 16)
  const owners = new Map()

  for (const [i, [, input]] of requirements.entries()) {
    const stems = input.split(' ')

    assert.equal(stems.length, new Set(stems).size)
    for (const stem of stems) {
      const file = 'scripts/__tests__/operations/' + stem + '.cases.mjs'

      if (!owners.has(file)) {
        owners.set(file, [])
      }

      owners.get(file).push(i + 1)
    }
  }

  assert.deepEqual(
    [...files].sort(),
    [...owners.keys()].sort(),
    'Unassigned, duplicated or missing evidence file'
  )

  return owners
}

export function filesForGates(
  files,
  read = (file) => fs.readFileSync(file, 'utf8')
) {
  const plan = new Map()

  for (const [file, gates] of reviewFiles(files)) {
    const syntax = ts.createSourceFile(
      file,
      read(file),
      ts.ScriptTarget.Latest,
      true
    )

    assert.equal(syntax.parseDiagnostics.length, 0, file)
    const domains = file.endsWith('/routing.cases.mjs')
      ? [requiredReaders.map(([name]) => name)]
      : []
    const cases = nodeRequirements(file, nodeRegistrations(syntax), domains)

    assert.ok(cases.length, 'Empty proof - ' + file)
    plan.set(file, { gates, cases })
  }

  return plan
}

export function evidenceFiles(files) {
  return files.filter(
    (file) =>
      file.startsWith('scripts/__tests__/operations/') &&
      file.endsWith('.cases.mjs')
  )
}
