/* eslint-disable @typescript-eslint/no-require-imports -- Shared with the CommonJS receipt validator. */
const { workspaces, browserChecks, repository } = require('./test-cadence.json')
const { repositoryScriptGroups } = require('../ci-relationships.json')
/* eslint-enable @typescript-eslint/no-require-imports */

const excluded = new Set([
  ...Object.values(workspaces.manual).flat(),
  ...browserChecks.repositoryTests,
  ...browserChecks.localTests,
  ...Object.values(repository.workspaceGroups).flatMap(
    (group) => repositoryScriptGroups[group].tests
  )
])

function directRunner(directory, file) {
  if (
    !workspaces.direct[directory] ||
    typeof file !== 'string' ||
    !/^(?:[\w.-]+\/)+[\w.-]+\.test\.(?:mjs|tsx?)$/.test(file) ||
    file.split('/').some((s) => ['.', '..', 'e2e'].includes(s)) ||
    excluded.has(directory + '/' + file)
  ) {
    return
  }

  return Object.keys(workspaces.direct[directory]).find(
    (key) =>
      (key === 'node') === file.endsWith('.mjs') &&
      workspaces.direct[directory][key].some((dir) =>
        file.startsWith(dir + '/')
      )
  )
}

function validDirectFiles(directory, inputs) {
  return (
    Array.isArray(inputs) &&
    inputs.length > 0 &&
    new Set(inputs).size === inputs.length &&
    inputs.every((file) => Boolean(directRunner(directory, file)))
  )
}

function validFileSelection(directory, selection) {
  const { runner, inputs } = selection

  if (runner?.command === 'direct') {
    return validDirectFiles(directory, inputs)
  }

  return (
    Array.isArray(inputs) &&
    inputs.length > 0 &&
    ((runner?.command === 'test:affected' && !runner.argumentStyle) ||
      (runner?.command === 'test:ci' &&
        runner.argumentStyle === 'positional')) &&
    inputs.every(
      (file) =>
        /^src\/.*\.test\.[jt]sx?$/.test(file) && !file.split('/').includes('..')
    )
  )
}

function validDirectSelection(entry, plan) {
  const { directory, testSelection: selection } = entry
  const direct = selection?.runner?.command === 'direct'
  const files = direct ? selection.inputs : selection?.additional

  if (!direct && files === undefined) {
    return true
  }

  return (
    plan?.cadence === 'change' &&
    (direct
      ? selection.mode === 'files' && selection.additional === undefined
      : ['full', 'files', 'related'].includes(selection.mode)) &&
    validDirectFiles(directory, files) &&
    files.every((file) => plan.changedPaths.includes(directory + '/' + file))
  )
}

module.exports = { directRunner, validDirectSelection, validFileSelection }
