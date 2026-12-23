import { readFileSync, lstatSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { sourceOperation } from '../operations/suites.mjs'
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
  'authored-files.mjs',
  'cadence-inventory.mjs',
  'checkout-tools.mjs',
  'command-inventory.mjs',
  'direct-tests.cjs',
  'direct-tests.mjs',
  'installation-inputs.cjs',
  'installed-tools.cjs',
  'metadata-proof.mjs',
  'project-inputs.cjs',
  'pull-request-policy.cjs',
  'run-suites.mjs',
  'scope-inputs.cjs',
  'shared-guards.mjs',
  'source-test-policy.cjs',
  'supervised-policy.cjs',
  'test-import-checks.mjs',
  'test-source-checks.cjs',
  'validation-history.cjs',
  'validation-inventory.mjs',
  'validation-parity.cjs',
  'workspace-builds.mjs',
  'workspace-commands.mjs',
  'workspace-entry.mjs',
  'workspace-installation.cjs',
  'workspace-resources.cjs',
  'workspace-suites.mjs',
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

function ownerOf(file, names, workspaces, read) {
  const root = /^(tools\/[^/]+)\//.exec(file)?.[1]

  if (!root || workspaces.some((p) => path.matchesGlob(root, p))) {
    return
  }

  const manifest = root + '/package.json'

  if (names.has(manifest) && JSON.parse(read(manifest)).scripts?.test) {
    return root
  }
}

function referencePosition(text, file, reference, independent, names) {
  if (reference === 'test:scripts') {
    return text.search(/(?<![\w:-])test:scripts(?![\w/-])/u)
  }

  for (
    let i = text.indexOf(reference);
    i >= 0;
    i = text.indexOf(reference, i + reference.length)
  ) {
    if (/[\w.-]/.test(text[i - 1] ?? '')) {
      continue
    }

    // A tool can have its own module with the same basename. Resolve the
    // actual import and require that the local module still exists.
    if (independent) {
      const from = text
        .slice(Math.max(0, i - 200), i)
        .match(/['"]([\w@./-]*\/)$/)?.[1]

      if (from) {
        const absolute = from.startsWith('@asyra/')
          ? path.join('tools', from.slice(7), reference)
          : path.join(path.dirname(file), from, reference)

        if (absolute.startsWith(independent + '/') && names.has(absolute)) {
          continue
        }
      }
    }

    return i
  }

  return -1
}

export function retiredRoutes({ files, read }) {
  const names = new Set(files)
  const workspaces = names.has('package.json')
    ? (JSON.parse(read('package.json')).workspaces ?? [])
    : []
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

    const owner = ownerOf(file, names, workspaces, read)
    // Preserve the standalone tool's historical diagram data. Commands
    // and imports are checked even when a data file contains executable code.
    const data = owner && /\.data\.[cm]?js$/.test(file)

    if (!owner) {
      const invoked =
        /(?:\bnode\s+|\byarn\s+|\bfrom\s*['"]|\b(?:import|require)\(\s*['"])[^'"\n]*(?:tools\/flow-inspector|@asyra\/flow-inspector)/.test(
          text
        )

      if (invoked) {
        findings.push({ file, reason: 'standalone tool in workflow' })
      }
    }

    for (const reference of retired) {
      const pos = referencePosition(text, file, reference, owner, names)

      if (
        data &&
        pos !== -1 &&
        !/(?:\bnode\s+scripts\/|\byarn\s+test:scripts|\b(?:import|require)\(\s*['"][^'"]*scripts\/|\b(?:execFile|spawn)(?:Sync)?\s*\()/.test(
          text
        )
      ) {
        continue
      }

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
    if (!sourceOperation(owner)) {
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
    if (sourceOperation(row) && !ids.has('test:' + file)) {
      throw new Error('Missing source operation - ' + file)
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
