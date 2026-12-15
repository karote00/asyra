import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { selectedBrowserFiles } from '../playwright-selection.ts'

const { browser } = JSON.parse(
  readFileSync(
    new URL('../../../scripts/ci/test-cadence.json', import.meta.url),
    'utf8'
  )
)

const policy = browser['apps/asyra-bim']

export function browserBatches(inputs) {
  const files = selectedBrowserFiles(inputs)

  return files.map((file) => [file])
}

export function browserInvocations(inputs) {
  const file = policy.landmarkFile

  if (inputs[0] === '--landmark') {
    if (inputs.length !== 2 || !policy.landmarks.includes(inputs[1])) {
      throw new Error('Unknown BIM landmark')
    }

    return [{ files: [file], model: inputs[1] }]
  }

  return browserBatches(inputs).flatMap((files) =>
    files.length === 1 && files[0] === file
      ? policy.landmarks.map((model) => ({ files, model }))
      : [{ files }]
  )
}

export function requireModelResult(model, report) {
  const specs = report.suites.flatMap((suite) => suite.specs)

  if (
    specs.length !== 1 ||
    !specs[0].title.startsWith(model + ' full App keeps instance identity') ||
    specs[0].tests.length !== 1 ||
    specs[0].tests[0].results.length !== 1 ||
    specs[0].tests[0].results[0].status !== 'passed'
  ) {
    throw new Error('Missing or ambiguous instance result - ' + model)
  }
}
