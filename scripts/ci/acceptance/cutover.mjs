import { readFileSync, lstatSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { operationIndex } from '../operations/catalog.mjs'
import { supportedNode } from '../execution/node-probes.mjs'

// Only the independent acceptance command owns these negative examples.
// Nothing in the planner, dispatch or verifier depends on this list.
const retired = [
  'ci-scope.mjs',
  'ci-input-impact.mjs',
  'test-impact.mjs',
  'test-impact-workspaces.mjs',
  'ci-relationships.json',
  'run-repository-tests.mjs',
  'run-ci-checks.mjs',
  'run-workspace-checks.mjs',
  'validation-checks.mjs',
  'revision-groups.cjs',
  'revision-impact.cjs',
  'target-sync.mjs',
  'workspace-reuse.cjs',
  'check-reuse.cjs',
  'checkout-validation.mjs',
  'check-receipts.cjs',
  'scope-results.cjs',
  'workflow-results.cjs',
  'routing-contract.cjs',
  'ci-script-selection.cjs',
  'source-test-guard.cjs',
  'source-test-boundary.mjs',
  'plan-inventory.mjs',
  'shared-validation',
  'test:scripts'
]

function active(file) {
  if (
    [
      'scripts/ci/acceptance/cutover.mjs',
      'scripts/__tests__/operations/cutover.cases.mjs'
    ].includes(file)
  ) {
    return false
  }

  if (
    /(?:^|\/)\.env(?:\.|$)|(?:^|\/)(?:archives?|completed|decisions|evidence)\//.test(
      file
    )
  ) {
    return false
  }

  return (
    /(?:^|\/)(?:package\.json|AGENTS\.md|README\.md)$/.test(file) ||
    /^(?:scripts\/git-hooks|\.githooks|\.github|\.codex|docs\/ai\/workflows)\//.test(
      file
    ) ||
    /(?:^|\/)bin\/[^/.]+$/.test(file) ||
    /\.(?:[cm]?[jt]sx?|sh|bash|py|toml|yaml|yml)$/.test(file) ||
    /^(?:scripts|\.agents)\/.+\.json$/.test(file)
  )
}

export function retiredRoutes({ files, read }) {
  const findings = []

  for (const file of files) {
    if (!active(file)) {
      continue
    }

    if (file.startsWith('scripts/') && retired.includes(path.basename(file))) {
      findings.push({ file, reason: 'retired implementation' })
      continue
    }

    const text = read(file)

    for (const reference of retired) {
      const pos =
        reference === 'test:scripts'
          ? text.search(/(?<![\w:-])test:scripts(?![\w/-])/u)
          : text.indexOf(reference)

      if (pos !== -1) {
        findings.push({
          file,
          reason: 'retired reference',
          reference,
          line: text.slice(0, pos).split('\n').length
        })
      }
    }
  }

  return findings
}

export function inspectTests(tests) {
  const failures = []

  for (const [file, owner] of tests.owners) {
    if (!owner.events.includes('pr')) {
      continue
    }

    try {
      const op = tests.declaration(file)
      const calls = op.roots.flatMap((root) => tests.sources.commands(root))

      if (op.runner === 'node' && !supportedNode({ ...op, calls })) {
        failures.push({
          file,
          reason: 'unsupported process',
          sources: [...new Set(calls.map((c) => c.file))]
        })
      } else if (!['node', 'tsc', 'supervised', 'vitest'].includes(op.runner)) {
        failures.push({ file, reason: 'unsupported test runner' })
      }
    } catch (error) {
      failures.push({
        file,
        reason: 'unresolved contract',
        detail: error.message.slice(0, 300)
      })
    }
  }

  return failures
}

export function requireReady(findings) {
  if (findings.length) {
    throw new Error('Cutover blocked by ' + findings.length + ' findings')
  }
}

// Always use the real inventory. A synthetic graph or a candidate with
// omitted legacy tests can exercise a component but cannot authorize delivery.
export function checkout() {
  const files = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024
    }
  )
    .split('\0')
    .filter(Boolean)
  const contents = new Map()

  function read(file) {
    if (!contents.has(file)) {
      if (
        !lstatSync(file).isFile() ||
        realpathSync(file) !== path.resolve(file)
      ) {
        throw new Error('Expected a regular project file - ' + file)
      }

      contents.set(file, readFileSync(file, 'utf8'))
    }

    return contents.get(file)
  }

  return { files, read }
}

export function verifyCutover(snapshot = checkout()) {
  const { files } = snapshot
  const findings = retiredRoutes(snapshot)
  const index = operationIndex(snapshot)

  findings.push(...inspectTests(index.tests))
  if (findings.length) {
    for (const finding of findings) {
      console.error(JSON.stringify(finding))
    }

    requireReady(findings)
  }

  const graph = index.graph()
  const ids = new Set(graph.ids())

  for (const [file, row] of index.tests.owners) {
    if (row.events.includes('pr') && !ids.has('test:' + file)) {
      throw new Error('Missing PR operation - ' + file)
    }
  }

  return { files: files.length, operations: ids.size }
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(verifyCutover()))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
