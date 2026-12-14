import { validSelection } from './ci/browser-policy.cjs'
import { verifyBrowserFiles } from './ci/browser-evidence.mjs'
export { verifyBrowserFiles }
import fs from 'node:fs'
import path from 'node:path'
import { URL } from 'node:url'

const bim = 'apps/asyra-bim'
export const cadencePolicy = JSON.parse(
  fs.readFileSync(new URL('./ci-relationships.json', import.meta.url), 'utf8')
).browserCadence

export function validationCadence(options) {
  const cadence = options.cadence ?? 'change'

  if (!['change', 'daily', 'weekly', 'release', 'full'].includes(cadence)) {
    throw new Error('Unknown CI cadence ' + cadence)
  }

  return options.fullValidation ? 'full' : cadence
}

// A reusable workflow input must never widen a PR or push. The label
// expression is evaluated by the caller against the PR event, before checkout.
export function workflowCadence(env) {
  const event = env.GITHUB_EVENT_NAME
  const cadence = env.CI_CADENCE
  const fullValidation = env.CI_SCOPE_FULL_VALIDATION === 'true'

  if ((event === 'pull_request' || event === 'push') && cadence !== 'change') {
    throw new Error('A change event requires change cadence')
  }

  if (event && fullValidation && event !== 'pull_request') {
    throw new Error('Only pull requests can request full validation by label')
  }

  if ((event === 'workflow_dispatch' || event === 'schedule') && !cadence) {
    throw new Error('An explicit validation cadence is required')
  }

  return validationCadence({ cadence, fullValidation })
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

const bimSpec = (name) => bim + '/e2e/' + name + '.spec.ts'

export function bimHardwareSelection(changes, cadence) {
  const hardwareProofs = [
    ...cadencePolicy.bimHardware,
    ...cadencePolicy.bimHardwareTimings
  ].sort()

  return {
    bimHardware: ['daily', 'weekly', 'release'].includes(cadence)
      ? [...hardwareProofs]
      : [],
    bimHardwareChanges: hardwareProofs.filter((name) =>
      changes.includes(bimSpec(name))
    )
  }
}

// Validate even a spec-only PR without starting the scheduled browser cases.
export function verifyBrowserInventory(cadence, root = process.cwd()) {
  const assigned = [
    ...cadence.bimDaily,
    ...cadence.bimLarge,
    cadence.bimInstance,
    ...cadence.bimHardware,
    ...cadence.bimPreview,
    ...cadence.bimManual
  ]
  const files = fs
    .readdirSync(path.join(root, bim, 'e2e'), { recursive: true })
    .filter((file) => file.endsWith('.spec.ts'))
    .map((file) => file.slice(0, -'.spec.ts'.length))

  const unassigned = new Set(files)
  const invalid = assigned.filter((name) => !unassigned.delete(name))
  const unknown = [...unassigned]
  const timings = new Set(cadence.bimLarge)

  for (const name of cadence.bimHardwareTimings) {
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
  verifyBrowserInventory(cadencePolicy, root)
  if (cadence === 'change') {
    return {
      mode: 'not-selected',
      inputs: [],
      reason: 'Dedicated BIM schedule'
    }
  }

  if (cadence === 'daily') {
    return {
      mode: 'related',
      inputs: verifiedFiles(
        root,
        [...cadencePolicy.bimDaily, cadencePolicy.bimInstance].map(bimSpec)
      ),
      reason: cadence,
      runner: { command: 'playwright' }
    }
  }

  return { mode: 'full', inputs: [], reason: cadence }
}

function scheduledBimOwner(matrix, cadence) {
  const owner = matrix.find((entry) => entry.directory === bim)
  const selection = owner?.e2eSelection

  if (
    selection &&
    selection.mode !== 'not-selected' &&
    (!['daily', 'weekly', 'release', 'full'].includes(cadence) ||
      !validSelection(selection.mode, selection.inputs, cadence) ||
      (cadence === 'daily' && selection.mode !== 'related'))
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

  const file = bim + '/e2e/' + cadencePolicy.bimInstance + '.spec.ts'

  if (selection.mode === 'related') {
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
  }

  return cadencePolicy.bimLandmarks
}

// Move the scheduled inventory to its own jobs. An empty workspace filter
// would run the whole browser suite a second time.
export function partitionBimBrowser(matrix, cadence) {
  const { owner, selection } = scheduledBimOwner(matrix, cadence)
  const empty = { files: [], shards: [] }

  if (!selection || selection.mode === 'not-selected') {
    return empty
  }

  const files =
    selection.mode === 'related'
      ? selection.inputs
      : [...cadencePolicy.bimDaily, ...cadencePolicy.bimLarge].map(bimSpec)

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
    !['related', 'full'].includes(mode) ||
    (mode === 'related') !== files.length > 0 ||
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
