import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { directRunner, validFileSelection } from './direct-tests.cjs'
import { reporterOptions } from './node-test-reporter.mjs'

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
  const normal = new Set(manifest.scripts['test:local']?.split(/\s+/))
  const additional = inputs.filter(
    (file) => selection.mode !== 'full' || !normal.has(file)
  )

  return additional.length ? { ...selection, additional } : selection
}

export function runDirectTests(
  root,
  directory,
  inputs,
  execute = execFileSync
) {
  const cwd = path.join(root, directory)

  if (
    !validFileSelection(directory, { inputs, runner: { command: 'direct' } }) ||
    inputs.some((file) => !fs.statSync(path.join(cwd, file)).isFile())
  ) {
    throw new Error('Invalid direct tests')
  }

  for (const [runner, files] of Object.entries(
    Object.groupBy(inputs, (file) => directRunner(directory, file))
  )) {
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
          '--no-file-parallelism',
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
            r.assertionResults.some((a) => a.status === 'passed')
        )
      )
    ) {
      throw new Error(
        'Missing or incomplete Vitest file results - ' + files.join(', ')
      )
    }
  }
}
