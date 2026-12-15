// Offline, read-only review. No project module, workflow step or command
// described in the report is evaluated by this inventory.
import { browserSource } from './source-test-policy.cjs'
import fs from 'node:fs'
import { commandInventory, risks } from './command-inventory.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import yaml from 'js-yaml'
import { reviewSourceTests } from './source-test-boundary.mjs'
import { repositoryFiles, testInventory } from './cadence-inventory.mjs'

const read = (file) => fs.readFileSync(file, 'utf8')

const manifest = (file) => JSON.parse(read(file))

const source = /\.[cm]?[jt]sx?$/
const config =
  /(?:^|\/)(?:[^/]*\.config(?:\.[^/]+)*|tsconfig[^/]*|turbo(?:\.base)?|playwright(?:\.[^/]+)*|\.yarnrc|\.prettierrc|\.eslintrc|ci-relationships|test-cadence)\.(?:[cm]?[jt]s|json|ya?ml)$/
const tool = /(?:^|\/)(?:tools|scripts|bin|\.github\/actions)\//

export { commandInventory }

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
  const conditional = new Set()
  const launches = []
  let declarations = 0
  let assertions = 0

  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      ts.isConditionalExpression(node.initializer)
    ) {
      const options = [
        node.initializer.whenTrue,
        node.initializer.whenFalse
      ].map((x) => x.getText(tree))

      if (options.includes('test') && options.includes('test.skip')) {
        const expression = node.name.getText(tree)

        conditional.add(expression)
        controls.push({
          line:
            tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
          expression
        })
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = node.expression
      const expression =
        ts.isPropertyAccessExpression(callee) || ts.isIdentifier(callee)
          ? callee.getText(tree)
          : ''

      const line = () =>
        tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1

      if (
        conditional.has(expression) ||
        /^(?:it|test|describe|suite)(?:\.|$)/.test(expression)
      ) {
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

export function validationDeclarations(
  files,
  tests = testInventory(files),
  includeBrowser = false
) {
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

    const analysis =
      source.test(file) && (includeBrowser || !browserSource(file))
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

export function validationInventory() {
  const files = repositoryFiles()
  const tests = testInventory(files)

  return {
    ...validationDeclarations(files, tests, true),
    sourceTests: reviewSourceTests(tests, { paths: files })
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(JSON.stringify(validationInventory(), null, 2))
}
