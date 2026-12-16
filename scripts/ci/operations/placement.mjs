const caseFile = /\.(?:test|spec)\.[cm]?[jt]sx?$/
const plans = 'docs/ai/framework/plans/'

// Only the checked-in path inventory participates. The runner does not walk
// the working copy or inspect the contents of a dedicated test.
export function validatePlacement(files, owners) {
  const names = new Set(files)
  const misplaced = []
  const redirects = []

  for (const file of names) {
    if (
      file.startsWith(plans) &&
      /^[^/]+\.md$/.test(file.slice(plans.length)) &&
      names.has(plans + 'completed/' + file.slice(plans.length))
    ) {
      redirects.push(file)
    }

    if (!caseFile.test(file) || file.split('/').includes('__tests__')) {
      continue
    }

    const row = owners.get(file)

    if (row?.runner === 'browser' && file.startsWith(row.owner + '/e2e/')) {
      continue
    }

    if (
      row?.runner === 'archive' &&
      file.startsWith(row.owner + '/template/e2e/')
    ) {
      continue
    }

    misplaced.push(file)
  }

  if (misplaced.length) {
    throw new Error(
      'Tests belong under __tests__ - ' + misplaced.sort().join(', ')
    )
  }

  if (redirects.length) {
    throw new Error(
      'Completed plan still active - ' + redirects.sort().join(', ')
    )
  }
}
