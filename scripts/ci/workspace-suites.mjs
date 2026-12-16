import fs from 'node:fs'
import path from 'node:path'
import { testCadence } from '../ci-cadence.mjs'
import { selectTestImpact } from '../test-impact.mjs'
import { directRunner } from './direct-tests.cjs'

const suites = testCadence.workspaces.suites

function routesFor(suite, file) {
  return Object.entries(suite.routes)
    .filter(([pattern]) =>
      pattern.endsWith('/') ? file.startsWith(pattern) : file === pattern
    )
    .flatMap(([, tasks]) => tasks)
}

export function requiresSuiteParser(paths) {
  return Object.entries(suites).some(
    ([dir, suite]) =>
      suite.graph &&
      paths.some(
        (file) =>
          file.startsWith(dir + '/') &&
          /\.[cm]?[jt]sx?$/.test(file) &&
          routesFor(suite, file.slice(dir.length + 1)).includes(suite.graph)
      )
  )
}

// The manifest owns command text and selectors. Only the registered leaves of
// the ordinary command are eligible for independent execution.
export function suiteFiles(scripts, tasks) {
  return tasks.flatMap((task) =>
    scripts[task]
      .split(/\s+/)
      .filter((file) => /\.test\.[cm]?[jt]sx?$/.test(file))
  )
}

export function verifySuites(directory, scripts, root = process.cwd()) {
  const suite = suites[directory]
  const tasks = suite.tasks
  const calls = scripts['test:ci']
    .split(' && ')
    .map((call) => call.replace(/^(?:npm run|yarn) /, ''))
  const files = suiteFiles(scripts, tasks)

  if (
    !tasks.length ||
    new Set(tasks).size !== tasks.length ||
    JSON.stringify(calls) !==
      JSON.stringify(
        tasks.filter((task) => !suite.scheduled?.includes(task))
      ) ||
    tasks.some(
      (task) => !scripts[task] || !/^(?:test|typecheck):[a-z-]+$/.test(task)
    ) ||
    new Set(files).size !== files.length ||
    files.some(
      (file) =>
        file
          .split('/')
          .some((segment) => ['', '.', '..', 'e2e'].includes(segment)) ||
        !fs
          .statSync(path.join(root, directory, file), { throwIfNoEntry: false })
          ?.isFile()
    ) ||
    [
      ...Object.values(suite.routes ?? {}).flat(),
      ...(suite.scheduled ?? [])
    ].some((task) => !tasks.includes(task)) ||
    (suite.graph &&
      (!tasks.includes(suite.graph) ||
        !scripts[suite.graph].startsWith('vitest run --environment jsdom ') ||
        !suiteFiles(scripts, [suite.graph]).length))
  ) {
    throw new Error('Invalid workspace test suites - ' + directory)
  }
}

export function selectSuites(
  root,
  workspace,
  paths,
  selection,
  shared,
  before
) {
  const {
    directory,
    manifest: { scripts }
  } = workspace
  const suite = suites[directory]

  if (!suite || selection.mode === 'not-selected') {
    return selection
  }

  verifySuites(directory, scripts, root)
  const relative = paths.map((file) =>
    file.startsWith(directory + '/') ? file.slice(directory.length + 1) : ''
  )
  const runner = { command: 'suites' }

  const select = (inputs) => ({
    mode: 'files',
    reason: 'registered-workspace-suites',
    inputs,
    runner
  })

  const changed = before
    ? suite.tasks.filter((task) => before[task] !== scripts[task])
    : []
  const onlyLeaves =
    changed.length &&
    before['test:ci'] === scripts['test:ci'] &&
    before['test:local'] === scripts['test:local']

  if (
    !shared &&
    onlyLeaves &&
    relative.every((file) => file === 'package.json')
  ) {
    return select(changed)
  }

  if (suite.types) {
    if (shared || !paths.length) {
      return selection
    }

    if (
      relative.every(
        (file) => suite.types.includes(file) && !file.includes('.test.')
      )
    ) {
      return select(['test:types'])
    }

    if (
      selection.mode === 'related' &&
      !relative.every(
        (file) => file.includes('.test.') && !suite.types.includes(file)
      )
    ) {
      return { ...selection, runner: { ...selection.runner, types: true } }
    }

    return selection
  }

  const required = new Set(changed)
  let broad = shared || !paths.length

  for (const file of relative) {
    if (
      (directRunner(directory, file) &&
        fs.existsSync(path.join(root, directory, file))) ||
      (file === 'package.json' && onlyLeaves)
    ) {
      continue
    }

    const routes = routesFor(suite, file)

    if (!routes.length) {
      broad = true
    }

    for (const task of routes) {
      required.add(task)
    }
  }

  const tasks = suite.tasks.filter(
    (task) => required.has(task) || (broad && !suite.scheduled.includes(task))
  )

  if (!tasks.length) {
    // Direct edits are narrowed by selectDirectTests. Its fallback stays
    // inside change validation even when a file disappeared.
    return select(suite.tasks.filter((task) => !suite.scheduled.includes(task)))
  }

  if (!broad && !changed.includes(suite.graph) && tasks.includes(suite.graph)) {
    const files = suiteFiles(scripts, [suite.graph])
    const sources = paths.filter((file, index) => {
      const local = relative[index]

      if (directRunner(directory, local)) {
        return files.includes(local)
      }

      return routesFor(suite, local).includes(suite.graph)
    })

    if (sources.length) {
      const impact = selectTestImpact(root, directory, sources, false, {
        workspaceInputs: true,
        targets: files.map((file) => ({ file, inputs: [file] }))
      })

      if (impact.ordinary.length && impact.ordinary.length < files.length) {
        runner.files = impact.ordinary
      }
    }
  }

  return select(tasks)
}
