// Supervised suites interpret empty input as all phases, including costly proofs.
// Both planning and admission must require literal file selections on short runs.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Used by the CommonJS result collector.
const { supervised } = require('./test-cadence.json')

function requiresSupervisedFiles(directory, cadence) {
  return supervised[directory] && ['daily', 'change'].includes(cadence)
}

function supervisedFiles(directory, cadence, paths, files) {
  if (!requiresSupervisedFiles(directory, cadence)) {
    return files
  }

  const schedule = supervised[directory]
  const deferred = new Set(schedule.weekly)

  if (cadence === 'change') {
    for (const file of schedule.daily) {
      deferred.add(file)
    }
  }

  return files.filter(
    (file) =>
      !deferred.has(file) ||
      (cadence === 'change' && paths.includes(directory + '/' + file))
  )
}

function validSupervisedSelection(entry, plan) {
  if (!requiresSupervisedFiles(entry.directory, plan?.cadence)) {
    return true
  }

  const { mode, inputs } = entry.testSelection ?? {}

  if (mode === 'not-selected') {
    return inputs?.length === 0
  }

  return (
    mode === 'files' &&
    Array.isArray(inputs) &&
    inputs.length > 0 &&
    new Set(inputs).size === inputs.length &&
    supervisedFiles(
      entry.directory,
      plan.cadence,
      plan.changedPaths ?? [],
      inputs
    ).length === inputs.length
  )
}

module.exports = {
  requiresSupervisedFiles,
  supervisedFiles,
  validSupervisedSelection
}
