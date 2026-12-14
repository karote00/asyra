// Offline, read-only review. No project module, workflow step or command
// described in the report is evaluated by this inventory.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import yaml from 'js-yaml'
import { repositoryFiles, testInventory } from './cadence-inventory.mjs'

const read = (file) => fs.readFileSync(file, 'utf8')

const manifest = (file) => JSON.parse(read(file))

const source = /\.[cm]?[jt]sx?$/
const config =
  /(?:^|\/)(?:[^/]*\.config(?:\.[^/]+)*|tsconfig[^/]*|turbo(?:\.base)?|playwright(?:\.[^/]+)*|\.yarnrc|\.prettierrc|\.eslintrc|ci-relationships|test-cadence)\.(?:[cm]?[jt]s|json|ya?ml)$/
const tool = /(?:^|\/)(?:tools|scripts|bin|\.github\/actions)\//
const task =
  /(?:^|[\s;&|])(?:yarn(?: --cwd (\S+))?(?: workspace (\S+))?( run)?|npm( run)) ([\w@:./-]+)/g

function risks(command) {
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
export function commandInventory(packages) {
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

  const collect = (row, seen, sourceOnly) => {
    if (seen.has(row)) {
      return ['cycle']
    }

    const next = new Set(seen).add(row)
    const flags = [...row.risks]

    if (/^(?:true|:|exit 0|echo(?:\s+[^;&|]*)?)$/.test(row.command.trim())) {
      flags.push('empty command')
    }

    if (
      sourceOnly &&
      (/#test:e2e(?:$|:)/.test(row.id) ||
        /\bplaywright\s+test\b/.test(row.command))
    ) {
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

// Preserve mixed files. Top-level parameterized cases still run even when
// a sibling suite is behind an environment gate.
function unconditionalSuites(tree) {
  const gated = new Set()
  const lines = []

  for (const statement of tree.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (
          declaration.initializer &&
          /\.(?:runIf|skipIf)\(/.test(declaration.initializer.getText(tree))
        ) {
          gated.add(declaration.name.getText(tree))
        }
      }
    }

    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isCallExpression(statement.expression)
    ) {
      continue
    }

    const callee = statement.expression.expression.getText(tree)
    const name = callee.split('.')[0]

    if (
      ['it', 'test', 'describe', 'suite'].includes(name) &&
      !gated.has(name) &&
      !/\.(?:runIf|skipIf|skip|todo)\b/.test(callee)
    ) {
      lines.push(
        tree.getLineAndCharacterOfPosition(statement.getStart(tree)).line + 1
      )
    }
  }

  return lines
}

export function inspectSource(file, text) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false)
  const controls = []
  const launches = []
  let declarations = 0
  let assertions = 0

  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const expression =
        ts.isPropertyAccessExpression(callee) || ts.isIdentifier(callee)
          ? callee.getText(tree)
          : ''

      const line = () =>
        tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1

      if (/^(?:it|test|describe|suite)(?:\.|$)/.test(expression)) {
        declarations++
      }

      if (/^(?:expect|assert)(?:\.|$)/.test(expression)) {
        assertions++
      }

      if (
        /^(?:it|test|describe|suite|nativeTest|t)\.(?:skip|skipIf|runIf|only|todo|fail|fails|fixme)$/.test(
          expression
        )
      ) {
        controls.push({ line: line(), expression })
      }

      if (
        /^(?:it|test|describe|suite)$/.test(expression) &&
        node.arguments[1] &&
        ts.isObjectLiteralExpression(node.arguments[1])
      ) {
        for (const field of node.arguments[1].properties) {
          const name = field.name?.getText(tree)

          if (['skip', 'only', 'todo'].includes(name)) {
            controls.push({ line: line(), expression: name })
          }
        }
      }

      if (/(?:^|\.)(?:exec|execFile|spawn|fork)(?:Sync)?$/.test(expression)) {
        launches.push({
          line: line(),
          expression,
          command: node.arguments[0]?.getText(tree).slice(0, 120)
        })
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(tree)

  return {
    declarations,
    unconditional: unconditionalSuites(tree),
    assertions,
    controls,
    launches,
    parseErrors: tree.parseDiagnostics.length
  }
}

function workflowInventory(file) {
  const workflow = yaml.load(read(file))
  const jobs = Object.entries(workflow.jobs).map(([name, job]) => ({
    name,
    needs: job.needs,
    condition: job.if,
    uses: job.uses,
    allowFailure: job['continue-on-error'],
    steps: (job.steps ?? []).map((step, index) => ({
      index: index + 1,
      name: step.name,
      uses: step.uses,
      condition: step.if,
      allowFailure: step['continue-on-error'],
      directory: step['working-directory'],
      risks: risks(step.run ?? ''),
      run: step.run
    }))
  }))

  return { file, triggers: workflow.on, jobs }
}

export function validationInventory() {
  const files = repositoryFiles()
  const root = manifest('package.json')
  const packages = files
    .filter((f) => path.basename(f) === 'package.json')
    .map((file) => {
      const directory = path.dirname(file)
      const { name, scripts } = manifest(file)

      return {
        directory,
        name,
        scripts,
        workspace: root.workspaces.some((pattern) =>
          path.matchesGlob(directory, pattern)
        )
      }
    })
  const commands = commandInventory(packages)
  const tests = testInventory(files)
  const byTest = new Map(tests.map((t) => [t.file, t]))
  const workflows = files
    .filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f))
    .map(workflowInventory)
  const sources = []

  for (const file of files) {
    const roles = []

    if (config.test(file)) {
      roles.push('configuration')
    }

    if (tool.test(file) && /\.(?:[cm]?[jt]sx?|sh|py|ya?ml)$/.test(file)) {
      roles.push('tool')
    }

    const test = byTest.get(file)

    if (test) {
      roles.push('test')
    }

    if (!roles.length) {
      continue
    }

    const analysis = source.test(file)
      ? inspectSource(file, read(file))
      : undefined

    sources.push({
      file,
      roles,
      ...test,
      inspection: analysis ? 'syntax' : 'path',
      analysis
    })
  }

  return {
    scope:
      'Static declarations and literal script calls. Dynamic commands, setup, assertions and runtime results require separate review.',
    packages: packages.map(({ directory, name, workspace, scripts }) => ({
      directory,
      name,
      workspace,
      commands: Object.keys(scripts ?? {}).length
    })),
    workflows,
    commands,
    sources
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(JSON.stringify(validationInventory(), null, 2))
}
