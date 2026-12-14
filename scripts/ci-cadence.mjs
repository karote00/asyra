import { validSelection } from './ci/browser-policy.cjs'
import { verifyBrowserFiles } from './ci/browser-evidence.mjs'
export { verifyBrowserFiles }
import fs from 'node:fs'
import path from 'node:path'
import { URL } from 'node:url'

const bim = 'apps/asyra-bim'
export const testCadence = JSON.parse(
  fs.readFileSync(new URL('./ci/test-cadence.json', import.meta.url), 'utf8')
)
export const manualWorkspaceTests = new Map(
  Object.entries(testCadence.workspaces.manual).flatMap(([variable, files]) =>
    files.map((file) => [file, variable])
  )
)

for (const [directory, group] of Object.entries(testCadence.supervised)) {
  for (const file of group.manual) {
    manualWorkspaceTests.set(directory + '/' + file, 'Opt-in experiment')
  }
}

const bimSchedule = testCadence.browser[bim]
export const cadencePolicy = JSON.parse(
  fs.readFileSync(new URL('./ci-relationships.json', import.meta.url), 'utf8')
).browserCadence

export function validationCadence(options) {
  const cadence = options.cadence ?? 'change'

  if (!['change', 'daily', 'weekly', 'release', 'full'].includes(cadence)) {
    throw new Error('Unknown CI cadence ' + cadence)
  }

  return cadence
}

// Local checks may run inside a workflow test. Keep the host event intact.
export function executionCadence(env) {
  if (env.CI_SCOPE_REPOSITORY === 'local') {
    if (!env.CI_CADENCE) {
      throw new Error('Missing local validation cadence')
    }

    return validationCadence({ cadence: env.CI_CADENCE })
  }

  return workflowCadence(env)
}

// Push events belong exclusively to the main integration planner.
export function workflowCadence(env) {
  const event = env.GITHUB_EVENT_NAME
  const cadence = env.CI_CADENCE

  if (event === 'push') {
    throw new Error('Push events cannot run PR or scheduled validation')
  }

  if (event === 'pull_request' && cadence !== 'change') {
    throw new Error('A change event requires change cadence')
  }

  if (event === 'schedule' && !['daily', 'weekly'].includes(cadence)) {
    throw new Error('Schedules require daily or weekly validation')
  }

  if (event === 'workflow_dispatch' && (!cadence || cadence === 'change')) {
    throw new Error('An explicit validation cadence is required')
  }

  return validationCadence({ cadence })
}

function verifiedFiles(root, files) {
  const selected = [...new Set(files)].sort()

  for (const file of selected) {
    if (!fs.existsSync(path.join(root, file))) {
      throw new Error('Missing browser proof ' + file)
    }
  }

  return selected
}

const bimSpec = (file) => bim + '/' + file

export function bimHardwareSelection(changes, cadence) {
  const hardwareProofs = [
    ...bimSchedule.hardware,
    ...bimSchedule.timingOnHardware
  ]
    .map((file) => path.basename(file, '.spec.ts'))
    .sort()

  return {
    bimHardware: ['daily', 'weekly', 'release'].includes(cadence)
      ? [...hardwareProofs]
      : [],
    bimHardwareChanges: hardwareProofs.filter((name) =>
      changes.includes(bimSpec('e2e/' + name + '.spec.ts'))
    )
  }
}

// Validate even a spec-only PR without starting the scheduled browser cases.
export function verifyBrowserInventory(cadence, root = process.cwd()) {
  const assigned = [
    ...cadence.daily,
    ...cadence.weekly,
    cadence.landmarkFile,
    ...cadence.hardware,
    ...cadence.preview,
    ...cadence.manual
  ]
  const files = fs
    .readdirSync(path.join(root, bim, 'e2e'), { recursive: true })
    .filter((file) => /\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file))
    .map((file) => 'e2e/' + file)

  const unassigned = new Set(files)
  const invalid = assigned.filter((name) => !unassigned.delete(name))
  const unknown = [...unassigned]
  const timings = new Set(cadence.weekly)

  for (const name of cadence.timingOnHardware) {
    if (!timings.delete(name)) {
      invalid.push(name)
    }
  }

  if (unknown.length || invalid.length) {
    throw new Error(
      'Unclassified, missing or duplicate BIM browser specs - ' +
        [...unknown, ...invalid].join(', ')
    )
  }
}

// BIM has a separate scheduled inventory and never runs in the change matrix.
export function bimBrowserSelection(cadence, root) {
  verifyBrowserInventory(bimSchedule, root)
  if (cadence === 'change') {
    return {
      mode: 'not-selected',
      inputs: [],
      reason: 'Dedicated BIM schedule'
    }
  }

  const files = [
    ...bimSchedule.daily,
    bimSchedule.landmarkFile,
    ...(cadence === 'daily' ? [] : bimSchedule.weekly)
  ]

  return {
    mode: 'related',
    inputs: verifiedFiles(root, files.map(bimSpec)),
    reason: cadence,
    runner: { command: 'playwright' }
  }
}

function scheduledBimOwner(matrix, cadence) {
  const owner = matrix.find((entry) => entry.directory === bim)
  const selection = owner?.e2eSelection

  if (
    selection &&
    selection.mode !== 'not-selected' &&
    (!['daily', 'weekly', 'release', 'full'].includes(cadence) ||
      !validSelection(selection.mode, selection.inputs, cadence))
  ) {
    throw new Error('BIM browser jobs require an explicit scheduled selection')
  }

  return { owner, selection }
}

// Persisted landmark documents have their own producer. Never count them in
// the ordinary workspace receipt or let an empty filter run all browser files.
export function partitionLandmarkProofs(matrix, cadence) {
  const { owner, selection } = scheduledBimOwner(matrix, cadence)

  if (!selection || selection.mode === 'not-selected') {
    return []
  }

  const file = bimSpec(bimSchedule.landmarkFile)

  if (!selection.inputs.includes(file)) {
    return []
  }

  const inputs = selection.inputs.filter((input) => input !== file)

  owner.e2eSelection = inputs.length
    ? { ...selection, inputs }
    : {
        mode: 'not-selected',
        inputs: [],
        reason: 'dedicated landmark verification'
      }

  return bimSchedule.landmarks
}

// Move the scheduled inventory to its own jobs. An empty workspace filter
// would run the whole browser suite a second time.
export function partitionBimBrowser(matrix, cadence) {
  const { owner, selection } = scheduledBimOwner(matrix, cadence)
  const empty = { files: [], shards: [] }

  if (!selection || selection.mode === 'not-selected') {
    return empty
  }

  const files = selection.inputs

  owner.e2eSelection = {
    mode: 'not-selected',
    inputs: [],
    reason: 'Dedicated BIM browser verification'
  }

  return {
    files,
    shards: Array.from(
      // Daily has no full-model cases. Larger runs reserve separate slots
      // for the model cases before spreading the ordinary work.
      { length: Math.min(cadence === 'daily' ? 12 : 40, files.length) },
      (_, i) => i + 1
    )
  }
}

export function bimArtifact(apps, cadence) {
  if (!apps.includes('asyra-bim')) {
    return 'not-selected'
  }

  return cadence === 'change' ? 'smoke' : 'landmarks'
}

export function functionalFilters(raw, mode = 'related') {
  const files = JSON.parse(raw)

  if (
    !Array.isArray(files) ||
    mode !== 'related' ||
    !files.length ||
    new Set(files).size !== files.length ||
    files.some(
      (file) =>
        typeof file !== 'string' || !/^e2e\/[a-z0-9_-]+\.spec\.ts$/i.test(file)
    )
  ) {
    throw new Error('Invalid Design functional selection')
  }

  return files
}

export function verifyFunctionalReport(raw, report) {
  verifyBrowserFiles(functionalFilters(raw), report)
}
