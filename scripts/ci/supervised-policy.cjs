// Supervised suites interpret empty input as all phases, including costly proofs.
// Keep opt-in experiments out of every automatic cadence, including weekly.
/* eslint-disable @typescript-eslint/no-require-imports -- Used by the CommonJS result collector. */
const { globSync } = require('node:fs')
const { supervised } = require('./test-cadence.json')

/* eslint-enable @typescript-eslint/no-require-imports */

function requiresSupervisedFiles(directory, cadence) {
  return (
    supervised[directory] &&
    (supervised[directory].manual.length > 0 ||
      ['daily', 'change'].includes(cadence))
  )
}

function supervisedFiles(directory, cadence, paths, files) {
  if (!requiresSupervisedFiles(directory, cadence)) {
    return files
  }

  const schedule = supervised[directory]
  const manual = new Set(schedule.manual)
  const deferred = new Set(
    ['change', 'daily'].includes(cadence) ? schedule.weekly : []
  )

  if (cadence === 'change') {
    for (const file of schedule.daily) {
      deferred.add(file)
    }
  }

  return files.filter(
    (file) =>
      !manual.has(file) &&
      (!deferred.has(file) ||
        (cadence === 'change' && paths.includes(directory + '/' + file)))
  )
}

function validSupervisedSelection(entry, plan) {
  if (!requiresSupervisedFiles(entry.directory, plan?.cadence)) {
    return true
  }

  const { mode, inputs } = entry.testSelection ?? {}

  if (entry.testSelection?.runner?.command === 'direct') {
    return (
      plan.cadence === 'change' &&
      plan.changedPaths.every(
        (file) =>
          !file.startsWith(entry.directory + '/') ||
          file.startsWith(entry.directory + '/scripts/__tests__/')
      )
    )
  }

  if (mode === 'not-selected') {
    return plan.cadence === 'change' && inputs?.length === 0
  }

  return (
    mode === 'files' &&
    Array.isArray(inputs) &&
    inputs.length > 0 &&
    new Set(inputs).size === inputs.length &&
    (['change', 'daily'].includes(plan.cadence) ||
      supervised[entry.directory].weekly.every((file) =>
        inputs.includes(file)
      )) &&
    supervisedFiles(
      entry.directory,
      plan.cadence,
      plan.changedPaths ?? [],
      inputs
    ).length === inputs.length
  )
}

// The worker has the complete checkout. The aggregate only receives scripts
// and compares the worker receipt with the admitted list.
function matchesScheduledFiles(entry, cadence) {
  if (
    cadence === 'change' ||
    !requiresSupervisedFiles(entry.directory, cadence)
  ) {
    return true
  }

  const files = globSync('src/**/__tests__/**/*.test.{ts,tsx,js,jsx}', {
    cwd: entry.directory
  }).sort()
  const expected = supervisedFiles(entry.directory, cadence, [], files)
  const actual = entry.testSelection?.inputs

  return (
    expected.length > 0 &&
    actual?.length === expected.length &&
    expected.every((file, i) => actual[i] === file)
  )
}

module.exports = {
  matchesScheduledFiles,
  requiresSupervisedFiles,
  supervisedFiles,
  validSupervisedSelection
}
