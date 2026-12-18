// An approved cadence selects files. No cadence authorizes an empty filter.
/* eslint-disable @typescript-eslint/no-require-imports -- Shared with the CommonJS result collector. */
const { browser, isolatedBrowserProofs } = require('./test-cadence.json')
/* eslint-enable @typescript-eslint/no-require-imports */

const scheduled = new Set(['daily', 'weekly', 'release', 'full'])

function scheduledFiles(directory, cadence) {
  const entry = browser[directory]

  if (entry?.runner !== 'workspace') {
    return null
  }

  if (cadence === 'local') {
    return null
  }

  if (cadence === 'change') {
    return entry.change === 'affected' ? null : []
  }

  if (!scheduled.has(cadence)) {
    throw new Error('Missing browser cadence')
  }

  const isolated =
    isolatedBrowserProofs[directory]?.groups.flatMap((g) => g.proofPatterns) ??
    []
  const files = [
    ...entry.daily,
    ...isolated,
    ...(cadence === 'daily' ? [] : entry.weekly)
  ]

  if (!files.length || new Set(files).size !== files.length) {
    throw new Error('Empty or duplicate browser selection for ' + directory)
  }

  return files.map((file) => directory + '/' + file).sort()
}

function validSelection(mode, files, cadence, directory) {
  if (
    !Array.isArray(files) ||
    (!['change', 'local'].includes(cadence) && !scheduled.has(cadence))
  ) {
    return false
  }

  const expected = scheduledFiles(directory, cadence)

  if (expected && JSON.stringify(files) !== JSON.stringify(expected)) {
    return false
  }

  if (mode === 'not-selected') {
    return files.length === 0
  }

  if (
    mode !== 'related' ||
    !files.length ||
    new Set(files).size !== files.length ||
    !files.every(
      (file) =>
        typeof file === 'string' &&
        /^(?:[\w-]+\/)*[\w.-]+\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file)
    )
  ) {
    return false
  }

  if (directory !== undefined && browser[directory]?.runner !== 'workspace') {
    return false
  }

  if (['change', 'local'].includes(cadence) && directory !== undefined) {
    const allowed = new Set(scheduledFiles(directory, 'weekly'))

    return files.every((file) => allowed.has(file))
  }

  return true
}

function relativeFile(file, directory) {
  const input =
    directory && file.startsWith(directory + '/')
      ? file.slice(directory.length + 1)
      : file

  if (directory === 'apps/asyra-sim') {
    return input
  }

  const prefix =
    directory === 'apps/asyra-framework-site' ? '__tests__/e2e/' : 'e2e/'

  return input.startsWith(prefix) ? input.slice(prefix.length) : input
}

function validObservation(entry, result) {
  if (entry.e2eSelection.mode !== 'related') {
    return entry.e2eSelection.mode === 'not-selected' && result === undefined
  }

  const expected = entry.e2eSelection.inputs
    .map((file) => relativeFile(file, entry.directory))
    .sort()

  return (
    result?.mode === 'related' &&
    result.status === undefined &&
    JSON.stringify(result.inputs) ===
      JSON.stringify(entry.e2eSelection.inputs) &&
    JSON.stringify(result.observed) === JSON.stringify(expected) &&
    /^[a-f0-9]{64}$/.test(result.reportDigest ?? '') &&
    result.testCount > 0 &&
    result.passedCount === result.testCount &&
    result.failedCount === 0 &&
    Number.isInteger(result.caseCount) &&
    result.caseCount >= expected.length &&
    result.caseCount === result.testCount &&
    /^[a-f0-9]{64}$/.test(result.caseDigest ?? '')
  )
}

// Workspace scripts are callable outside the workflow. Never hand Playwright
// an empty filter or let a CLI option bypass the planned file list.
function scheduledBrowserArgs(
  directory,
  inputs,
  local = false,
  cadence,
  report
) {
  const fullScene =
    !local && cadence !== undefined && browser[directory]?.fullSceneFiles
  const admitted = fullScene
    ? scheduled.has(cadence) &&
      inputs.length === 1 &&
      scheduledFiles(directory, cadence).includes(inputs[0])
    : (local ? ['local'] : ['change', 'daily', 'weekly']).some((kind) =>
        validSelection('related', inputs, kind, directory)
      )

  if (
    !scheduledFiles(directory, 'weekly') ||
    !inputs.every((file) => file.startsWith(directory + '/')) ||
    !admitted
  ) {
    throw new Error(
      'Expected an exact scheduled browser selection for ' + directory
    )
  }

  const files = inputs.map((file) => file.slice(directory.length + 1))

  return [
    'test',
    '--config',
    'playwright.config.ts',
    '--reporter=line,json',
    // Playwright clears its output directory before a run. Scene checks must
    // never clear a different worktree's screenshots or failure traces.
    ...(browser[directory].fullSceneFiles && report
      ? ['--output', report + '.artifacts']
      : []),
    // Full software-rendered scenes use the same outer guard as the BIM
    // scene workers. Development and local review keep their own guards.
    ...(fullScene ? ['--global-timeout', String(30 * 60 * 1000)] : []),
    ...files
  ]
}

module.exports = {
  scheduledBrowserArgs,
  scheduledFiles,
  validSelection,
  relativeFile,
  validObservation
}
