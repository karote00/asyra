import path from 'node:path'
import { browserConsumers, browserTests } from './pull-request-policy.cjs'
const task =
  /(?:^|[\s;&|])(?:yarn(?: --cwd (\S+))?(?: workspace (\S+))?( run)?|npm( run)) ([\w@:./-]+)/g

export function risks(command) {
  const flags = []

  if (/\|\|\s*(?:true|echo|exit\s+0)\b/.test(command)) {
    flags.push('masked failure')
  }

  if (/--passWithNoTests(?!=false)(?:=true)?(?:\s|$)/.test(command)) {
    flags.push('empty suite allowed')
  }

  if (
    /--test-name-pattern/.test(command) &&
    !command.includes('/ci/node-test-reporter.mjs')
  ) {
    flags.push('unchecked filter')
  }

  if (/\bturbo run test(?::[\w-]+)?\b/.test(command)) {
    flags.push('workspace fan-out')
  }

  return flags
}

// Keep unresolved explicit references visible. A plain Yarn binary name
// without a corresponding script can be an installed command.
function commandGraph(packages) {
  const names = new Map(
    packages
      .filter((p) => p.workspace !== false)
      .map((p) => [p.name, p.directory])
  )
  const rows = packages.flatMap(({ directory, scripts }) =>
    Object.entries(scripts ?? {}).map(([name, command]) => ({
      id: directory + '#' + name,
      directory,
      command,
      calls: [],
      risks: risks(command)
    }))
  )
  const byId = new Map(rows.map((row) => [row.id, row]))
  const active = new Set(['.', ...names.values()])
  const globalTasks = new Map()

  for (const { directory, id } of rows) {
    const name = id.slice(directory.length + 1)

    if (active.has(directory) && name.includes(':')) {
      globalTasks.set(name, globalTasks.has(name) ? null : id)
    }
  }

  for (const row of rows) {
    for (const [, cwd, workspace, run, npm, name] of row.command.matchAll(
      task
    )) {
      if (workspace && name === 'exec' && names.has(workspace)) {
        continue
      }

      const local = cwd ? path.join(row.directory, cwd) : row.directory
      const directory = workspace ? names.get(workspace) : local
      const id = (directory ?? workspace) + '#' + name

      if (byId.has(id)) {
        row.calls.push(id)
      } else if (
        !npm &&
        !workspace &&
        active.has(directory) &&
        globalTasks.get(name)
      ) {
        row.calls.push(globalTasks.get(name))
      } else if (run || npm || workspace || name.includes(':')) {
        row.calls.push(id)
        row.risks.push('missing task')
      }
    }
  }

  return { rows, byId }
}

const browserCommand = (row) =>
  /#test:e2e(?:$|:)/.test(row.id) || /\bplaywright\s+test\b/.test(row.command)

export function commandInventory(packages) {
  const { rows, byId } = commandGraph(packages)

  const collect = (row, seen, sourceOnly) => {
    if (seen.has(row)) {
      return ['cycle']
    }

    const next = new Set(seen).add(row)
    const flags = [...row.risks]

    if (/^(?:true|:|exit 0|echo(?:\s+[^;&|]*)?)$/.test(row.command.trim())) {
      flags.push('empty command')
    }

    if (sourceOnly && browserCommand(row)) {
      flags.push('browser suite')
    }

    return [
      ...flags,
      ...row.calls.flatMap((id) =>
        byId.has(id) ? collect(byId.get(id), next, sourceOnly) : []
      )
    ]
  }

  return rows.map((row) => ({
    ...row,
    risks: [
      ...new Set(
        collect(
          row,
          new Set(),
          /#(?:test:ci|test:scripts:(?:ci|daily))$/.test(row.id)
        )
      )
    ]
  }))
}

// Inspect only reachable package scripts. This runs in scope before the
// project install, so it cannot depend on TypeScript or the YAML parser.
export function forbiddenBrowserCommands(manifests, matrix, root) {
  if (!matrix.length) {
    return []
  }

  const { byId } = commandGraph([
    { ...root, directory: '.' },
    ...[...manifests.values()].map((w) => ({
      directory: w.directory,
      name: w.name,
      scripts: w.manifest?.scripts
    }))
  ])
  const visited = new Set()
  const blocked = []

  const visit = (id) => {
    const row = byId.get(id)

    if (!row || visited.has(id)) {
      return
    }

    visited.add(id)
    if (
      browserCommand(row) ||
      (browserConsumers.has(row.directory) && id.endsWith('#test:ci')) ||
      [...browserTests].some((file) => row.command.includes(file)) ||
      /(?:run-e2e(?:-ci)?\.(?:sh|mjs)|run-scheduled-browser\.mjs|production-artifact-verification\.mjs|production-artifacts\.browser\.test\.mjs|fixtures\/[^/]+\/__tests__\/consumer\.test\.mjs)/.test(
        row.command
      )
    ) {
      blocked.push('Forbidden PR browser command - ' + id)
    }

    row.calls.forEach(visit)
  }

  for (const w of matrix) {
    const task = (name) => visit(w.directory + '#' + name)

    task(w.buildTask)
    if (w.lintSelection.mode !== 'not-selected') {
      task(w.lintTask)
    }

    if (w.testSelection.mode !== 'not-selected') {
      task(w.testSelection.runner?.command ?? w.testTask)
    }
  }

  return blocked
}
