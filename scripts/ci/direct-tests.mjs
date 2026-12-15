import fs from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { directRunner, validFileSelection } from './direct-tests.cjs'
import { testCadence } from '../ci-cadence.mjs'
import { suiteFiles } from './workspace-suites.mjs'
import { reporterOptions } from './node-test-reporter.mjs'

const nodeEntry = 'node ../../scripts/ci/direct-tests.mjs'

export function ordinaryNodeFiles(root, directory) {
  const roots = testCadence.workspaces.direct[directory]?.node

  if (!roots?.length) {
    throw new Error('Missing Node test roots')
  }

  const files = roots
    .flatMap((dir) =>
      fs.globSync(dir + '/*.test.mjs', { cwd: path.join(root, directory) })
    )
    .filter((file) => directRunner(directory, file) === 'node')
    .sort()

  if (!files.length) {
    throw new Error('Missing ordinary Node tests')
  }

  return files
}

export function selectDirectTests(root, workspace, paths, selection, shared) {
  const { directory, manifest } = workspace
  const prefix = directory + '/'
  const inputs = [
    ...new Set(
      paths
        .filter(
          (file) =>
            file.startsWith(prefix) &&
            directRunner(directory, file.slice(prefix.length)) &&
            fs.existsSync(path.join(root, file))
        )
        .map((file) => file.slice(prefix.length))
    )
  ].sort()

  if (!inputs.length) {
    return selection
  }

  if (
    (!shared &&
      paths.every(
        (file) =>
          inputs.includes(file.slice(prefix.length)) && file.startsWith(prefix)
      )) ||
    selection.mode === 'not-selected'
  ) {
    return {
      mode: 'files',
      inputs,
      reason: 'edited-source-tests',
      runner: { command: 'direct' }
    }
  }

  // The ordinary runner must still prove product changes. Never execute files
  // already covered by its explicit list twice.
  let normal = []

  if (selection.runner?.command === 'suites') {
    normal = suiteFiles(manifest.scripts, selection.inputs)
  } else if (selection.mode === 'full') {
    const command = manifest.scripts['test:ci']

    normal =
      command === nodeEntry
        ? ordinaryNodeFiles(root, directory)
        : (command?.split(/\s+/) ?? [])
  }

  const additional = inputs.filter(
    (file) =>
      !normal.some(
        (pattern) =>
          pattern === file ||
          (pattern.includes('*') && path.matchesGlob(file, pattern))
      )
  )

  return additional.length ? { ...selection, additional } : selection
}

export function runDirectTests(
  root,
  directory,
  inputs,
  execute = execFileSync,
  graphFiles
) {
  const cwd = path.join(root, directory)

  if (
    !validFileSelection(directory, { inputs, runner: { command: 'direct' } }) ||
    inputs.some((file) => !fs.statSync(path.join(cwd, file)).isFile())
  ) {
    throw new Error('Invalid direct tests')
  }

  const graph = testCadence.workspaces.suites[directory]?.graph
  let domFiles = graphFiles

  if (graph && !domFiles && inputs.some((file) => !file.endsWith('.mjs'))) {
    const { scripts } = JSON.parse(
      fs.readFileSync(path.join(cwd, 'package.json'), 'utf8')
    )

    domFiles = new Set(suiteFiles(scripts, [graph]))
  }

  const counts = []
  const groups = Object.groupBy(inputs, (file) =>
    domFiles?.has(file) ? 'vitestDom' : directRunner(directory, file)
  )

  for (const [runner, files] of Object.entries(groups)) {
    if (runner === 'node') {
      execute(
        process.execPath,
        ['--test', ...reporterOptions('../..'), ...files],
        { cwd, stdio: 'inherit' }
      )
      continue
    }

    const environment = runner === 'vitestDom' ? 'jsdom' : 'node'
    const folder = path.resolve(root, '.ci-workspace-results')

    fs.mkdirSync(folder, { recursive: true })
    const temp = fs.mkdtempSync(path.join(folder, 'vitest-'))
    const output = path.join(temp, 'results.json')
    let report

    try {
      execute(
        process.execPath,
        [
          path.resolve(root, 'node_modules/vitest/vitest.mjs'),
          'run',
          '--environment',
          environment,
          ...(runner === 'vitestDom'
            ? ['--pool=threads', '--maxWorkers=2', '--minWorkers=1']
            : ['--no-file-parallelism']),
          '--passWithNoTests=false',
          '--reporter=json',
          '--outputFile=' + output,
          ...files
        ],
        { cwd, stdio: 'inherit' }
      )
      report = JSON.parse(fs.readFileSync(output, 'utf8'))
    } finally {
      fs.rmSync(temp, { force: true, recursive: true })
    }

    const actual = report.testResults

    if (
      !report.success ||
      actual.length !== files.length ||
      !files.every((file) =>
        actual.some(
          (r) =>
            r.name === path.join(cwd, file) &&
            r.status === 'passed' &&
            r.assertionResults.some((a) => a.status === 'passed') &&
            r.assertionResults.every((a) =>
              ['passed', 'skipped', 'pending', 'todo'].includes(a.status)
            )
        )
      )
    ) {
      throw new Error(
        'Missing or incomplete Vitest file results - ' + files.join(', ')
      )
    }

    for (const entry of actual) {
      const passed = entry.assertionResults.filter(
        (a) => a.status === 'passed'
      ).length

      counts.push({
        file: path.relative(cwd, entry.name),
        passed,
        skipped: entry.assertionResults.length - passed
      })
    }
  }

  return counts
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const directory = path.relative(root, process.cwd())
  const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts

  if (process.argv.length !== 2 || scripts['test:ci'] !== nodeEntry) {
    throw new Error('Unexpected Node test entry')
  }

  runDirectTests(root, directory, ordinaryNodeFiles(root, directory))
}
