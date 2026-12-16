import assert from 'node:assert/strict'
import { testCadence, functionalFilters } from '../ci-cadence.mjs'
import { designJourneySelection, design } from './design-journeys.mjs'
import { designArgs, validateFiles } from './browser-evidence.mjs'

export function selectedDesign(raw) {
  const requested = JSON.parse(raw)
  const allowed = new Set(testCadence.e2eSuites.map(({ id }) => id))

  assert.ok(
    Array.isArray(requested) &&
      requested.length > 0 &&
      requested.every((id) => allowed.delete(id)),
    'Invalid Design suite selection'
  )

  return requested
}

export function scheduledDesign(suite, event, root = process.cwd()) {
  assert.ok(
    ['schedule', 'workflow_dispatch'].includes(event),
    'Design requires a scheduled or explicit run'
  )
  const descriptor = testCadence.e2eSuites.find((row) => row.id === suite)

  assert.ok(descriptor, 'Missing Design suite')
  if (suite !== 'functional') {
    const files = descriptor.specs.map((file) => 'e2e/' + file)

    validateFiles(files)
    assert.ok(
      files.every((file) => testCadence.browser[design].daily.includes(file))
    )

    return {
      mode: 'related',
      files,
      options: [],
      config:
        suite === 'collaboration'
          ? 'playwright.collaboration.config.ts'
          : 'playwright.config.ts'
    }
  }

  const catalog = designJourneySelection(
    root,
    (file, message) => {
      throw new Error(message + ' - ' + file)
    },
    []
  )
  const files = functionalFilters(
    JSON.stringify(catalog.scheduledFiles()),
    'related'
  )
  const other = new Set(testCadence.browser[design].daily)

  assert.ok(files.every((file) => !other.has(file)))

  return {
    mode: 'related',
    files,
    options: designArgs(files, []),
    journeys: [],
    config: 'playwright.config.ts'
  }
}
