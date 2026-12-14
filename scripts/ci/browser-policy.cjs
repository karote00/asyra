// Full browser coverage is an explicit cadence decision. No amount of missing
// input metadata authorizes a producer to run an unfiltered change.
const fullCadences = new Set(['daily', 'weekly', 'release', 'full'])

function validSelection(mode, files, cadence) {
  if (!Array.isArray(files)) {
    return false
  }

  if (mode === 'full') {
    return fullCadences.has(cadence) && !files.length
  }

  if (mode === 'not-selected') {
    return !files.length
  }

  return (
    mode === 'related' &&
    files.length > 0 &&
    new Set(files).size === files.length &&
    files.every(
      (file) =>
        typeof file === 'string' &&
        /^(?:[\w-]+\/)*[\w.-]+\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file)
    )
  )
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
    return true
  }

  const expected = entry.e2eSelection.inputs
    .map((file) => relativeFile(file, entry.directory))
    .sort()

  return (
    JSON.stringify(result?.observed) === JSON.stringify(expected) &&
    Number.isInteger(result.caseCount) &&
    result.caseCount >= expected.length &&
    result.caseCount === result.testCount &&
    /^[a-f0-9]{64}$/.test(result.caseDigest ?? '')
  )
}

module.exports = { validSelection, relativeFile, validObservation }
