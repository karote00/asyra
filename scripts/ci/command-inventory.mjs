import { browserSource } from './source-test-policy.cjs'
import fs from 'node:fs'
import { testCadence } from '../ci-cadence.mjs'
import path from 'node:path'
import { browserConsumers, browserTests } from './pull-request-policy.cjs'
const task =
  /(?:^|[\s;&|])(?:yarn(?: --cwd (\S+))?(?: workspace (\S+))?( run)?|npm( run)) ([\w@:./-]+)/g

// Preserve literal arguments, especially quoted filters and paths containing
// whitespace. Only shell strings have command separators.
export function shellCommands(text) {
  const commands = [[]]
  const tokens =
    text.match(/(?:[^\s"';&|]+|"[^"]*"|'[^']*')+|&&?|\|\|?|;/g) ?? []

  for (const token of tokens) {
    if (/^[;&|]/.test(token)) {
      commands.push([])
    } else {
      commands.at(-1).push(token.replace(/["']/g, ''))
    }
  }

  return commands.filter((args) => args.length)
}

// Node searches the current directory when no explicit test file is given.
// Options (including reporter paths) cannot stand in for a selected file.
export function unboundedNodeTests(words) {
  const index = words.indexOf('--test')

  if (
    index < 0 ||
    !words.slice(0, index).some((word) => /(?:^|\/)node(?:\.exe)?$/.test(word))
  ) {
    return false
  }

  const targets = []

  for (let i = index + 1; i < words.length; i++) {
    const word = words[i]

    if (
      /^(?:--test-(?:reporter|reporter-destination|name-pattern|skip-pattern|timeout|concurrency|shard|isolation)|--import|--require|--loader|-r)$/.test(
        word
      )
    ) {
      i++
      continue
    }

    if (!word.startsWith('-')) {
      targets.push(word)
    }
  }

  return (
    !targets.length ||
    targets.some(
      (word) => /[*?{}[\]]/.test(word) || !/\.[cm]?[jt]sx?$/.test(word)
    )
  )
}

export function risks(command) {
  const flags = []

  if (shellCommands(command).some(unboundedNodeTests)) {
    flags.push('implicit Node test discovery')
  }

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
        const hook = (prefix) => directory + '#' + prefix + name

        if (npm && byId.has(hook('pre'))) {
          row.calls.push(hook('pre'))
        }

        row.calls.push(id)
        if (npm && byId.has(hook('post'))) {
          row.calls.push(hook('post'))
        }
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

// Follow executable wrappers without importing project code. Treat arguments
// of lint and source tests as data. Scripts with explicit browser owners are
// checked even when a caller uses a workspace-relative path.
function forbiddenExecution(directory, command, seen = new Set()) {
  if (
    /\bvitest\b[^;&|]*--mode(?:\s+|=)['"]?native\b/.test(command) ||
    /\b(?:playwright\s+test|test:e2e\b|test:workspaces:|turbo\s+run\s+test\b)|(?:run-(?:collaboration-)?e2e(?:-ci)?\.(?:sh|mjs)|run-(?:scheduled-browser|browser-workspace|browser-discovery)\.mjs|production-artifact-verification\.mjs|production-artifacts\.browser\.test\.mjs|fixtures\/[^/]+\/__tests__\/consumer\.test\.mjs)|(?:local-validation\.mjs|validate:local)\b[^;&|]*--run/.test(
      command
    )
  ) {
    return true
  }

  const patterns = command
    .split(/\s+/)
    .filter((token) => token.includes('*') && token.includes('.test.'))
    .map((token) => token.replace(/^['"]|['"]$/g, ''))

  for (const file of [
    ...browserTests,
    ...testCadence.browserChecks.localTests,
    ...Object.values(testCadence.workspaces.manual).flat()
  ]) {
    if (
      command.includes(file) ||
      command.includes(path.relative(directory, file)) ||
      patterns.some((pattern) =>
        path.matchesGlob(path.relative(directory, file), pattern)
      )
    ) {
      return true
    }
  }

  for (const [, arg] of command.matchAll(
    /(?:^|[\s;&|])(?:node|sh|bash|python3?)\s+['"]?([\w./-]+\.(?:[mc]?js|sh|py))\b/g
  )) {
    const file = path.normalize(path.join(directory, arg))

    if (browserSource(file)) {
      return true
    }

    if (
      file.startsWith('../') ||
      file.includes('node_modules/') ||
      seen.has(file) ||
      !fs.existsSync(file)
    ) {
      continue
    }

    seen.add(file)
    const source = fs.readFileSync(file, 'utf8')

    if (
      /\.(?:sh|py)$/.test(file) &&
      forbiddenExecution(directory, source, seen)
    ) {
      return true
    }

    if (
      /\b(?:chromium|webkit|firefox)\.(?:launch|launchServer)\s*\(/.test(
        source
      ) ||
      /\b(?:spawn(?:Sync)?|exec(?:File)?(?:Sync)?|subprocess\.\w+)\s*\([^)]*(?:['"]playwright['"]\s*,\s*['"]test['"]|['"]test:e2e\b|playwright test|run-(?:collaboration-)?e2e\.)/.test(
        source
      )
    ) {
      return true
    }

    for (const [, specifier] of source.matchAll(
      /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\(\s*)['"](\.[\w./-]+\.[cm]?js)['"]/g
    )) {
      const nested = path.relative(
        directory,
        path.join(path.dirname(file), specifier)
      )

      if (forbiddenExecution(directory, 'node ' + nested, seen)) {
        return true
      }
    }
  }

  return false
}

// Inspect only reachable package scripts. This runs in scope before the
// project install, so it cannot depend on TypeScript or the YAML parser.
export function forbiddenBrowserCommands(manifests, matrix, root) {
  if (!matrix.length) {
    return []
  }

  const rows = commandInventory([
    { ...root, directory: '.' },
    ...[...manifests.values()].map((w) => ({
      directory: w.directory,
      name: w.name,
      scripts: w.manifest?.scripts
    }))
  ])
  const byId = new Map(rows.map((row) => [row.id, row]))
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
      (browserConsumers.has(row.directory) &&
        id.endsWith('#test:e2e:consumer')) ||
      row.risks.length ||
      forbiddenExecution(row.directory, row.command)
    ) {
      blocked.push(
        'Forbidden PR browser or unsafe command - ' +
          id +
          ' ' +
          row.risks.join(', ')
      )
    }

    row.calls.forEach(visit)
  }

  for (const id of sourceTaskIds(manifests, matrix)) {
    visit(id)
  }

  return blocked
}

export function sourceTaskIds(manifests, matrix) {
  const ids = new Set()

  const visit = (id) => ids.add(id)

  // Turbo builds prerequisites even when they have no test matrix row.
  const builds = new Set()

  const visitBuild = (name) => {
    const owner = manifests.get(name)

    if (!owner?.buildTask || builds.has(name)) {
      return
    }

    builds.add(name)
    visit(owner.directory + '#' + owner.buildTask)
    for (const dependency of owner.dependencies) {
      visitBuild(dependency)
    }
  }

  for (const w of matrix) {
    visitBuild(w.name)

    const task = (name) => visit(w.directory + '#' + name)

    if (w.lintSelection.mode !== 'not-selected') {
      task(w.lintTask)
    }

    if (w.testSelection.mode !== 'not-selected') {
      if (w.testSelection.runner?.command === 'suites') {
        // Include npm pre/post hooks and validate the composition as well.
        task(w.testTask)
        w.testSelection.inputs.forEach(task)
      } else {
        if (w.testSelection.runner?.types) {
          task('test:types')
        }

        task(w.testSelection.runner?.command ?? w.testTask)
      }
    }
  }

  return [...ids]
}
