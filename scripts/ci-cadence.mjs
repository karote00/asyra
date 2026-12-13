import fs from 'node:fs'
import path from 'node:path'
import { URL } from 'node:url'

const design = 'apps/asyra-design/'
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

export function isSpatialChange(files, root) {
  const sources = files.filter((file) => !file.endsWith('.md'))

  return (
    sources.length > 0 &&
    sources.every(
      (file) =>
        file.startsWith('packages/preset/src/spatial/') &&
        file.endsWith('.ts') &&
        !file.includes('/__tests__/') &&
        fs.existsSync(path.join(root, file))
    )
  )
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

// Video capture needs an explicit hardware session. Its automated companion
// checks both pointer actions, each tool, the camera, geometry and Undo.
const recordingProofs = new Map([
  [bim + '/e2e/drag-preview.spec.ts', bim + '/e2e/drag-comparison.spec.ts'],
  [
    bim + '/e2e/creation-recording.spec.ts',
    bim + '/e2e/default-creation.spec.ts'
  ]
])

// Fixed frame targets need the trusted physical adapter. Ordinary CI owns
// renderer work counts and both model editing proofs for those same changes.
const hardwareProofs = [
  'coverage-candidate',
  'landmark-admission',
  'landmark-navigation',
  'multi-drag-performance',
  'renderer-handoff',
  'source-boundaries',
  'storage-envelope',
  'storage-face',
  'storage-footprint',
  'storage-query',
  'storage-region',
  'storage-subdivision',
  'visibility-hierarchy'
]

const bimSpec = (name) => bim + '/e2e/' + name + '.spec.ts'

const hardwareFiles = new Set(hardwareProofs.map(bimSpec))

export function bimHardwareSelection(changes, cadence) {
  return {
    bimHardware: ['daily', 'weekly', 'release'].includes(cadence)
      ? [...hardwareProofs]
      : [],
    bimHardwareChanges: hardwareProofs.filter((name) =>
      changes.includes(bimSpec(name))
    )
  }
}

function browserProofFiles(root, files) {
  if (files.some((file) => hardwareFiles.has(file))) {
    files = [
      ...files.filter((file) => !hardwareFiles.has(file)),
      ...cadencePolicy.bimSmoke.map(bimSpec),
      ...(files.includes(bimSpec('multi-drag-performance'))
        ? [bimSpec('position-handoff-work')]
        : []),
      bimSpec('renderer-detail-work'),
      bimSpec(cadencePolicy.bimInstance)
    ]
  }

  return verifiedFiles(
    root,
    files.map((file) => recordingProofs.get(file) ?? file)
  )
}

export function workspaceBrowserSelection(
  directory,
  inputs,
  selection,
  cadence,
  root
) {
  if (
    selection.mode === 'not-selected' ||
    !['daily', 'change'].includes(cadence)
  ) {
    return selection
  }

  const policy = cadencePolicy
  let files

  if (directory === bim) {
    if (selection.mode === 'related') {
      if (
        !selection.inputs.some(
          (file) => recordingProofs.has(file) || hardwareFiles.has(file)
        )
      ) {
        return selection
      }

      return {
        ...selection,
        inputs: browserProofFiles(root, selection.inputs),
        reason: 'Changed browser specs and automated functional proofs'
      }
    }

    const names = [...policy.bimSmoke]

    if (cadence === 'daily') {
      names.push(...policy.bimDaily, policy.bimInstance)
    }

    for (const input of inputs) {
      if (
        input.endsWith('.md') ||
        (input.startsWith(bim + '/e2e/') && input.endsWith('.spec.ts'))
      ) {
        continue
      }

      const mapped =
        input.startsWith(bim + '/src/ui/') &&
        policy.bimUi[path.parse(input).name]

      if (mapped) {
        names.push(...mapped)
      } else {
        names.push(...policy.bimDaily, ...policy.bimLarge, policy.bimInstance)
      }
    }

    files = names.map((name) => bim + '/e2e/' + name + '.spec.ts')
    files.push(
      ...inputs.filter(
        (file) =>
          file.startsWith(bim + '/e2e/') &&
          file.endsWith('.spec.ts') &&
          fs.existsSync(path.join(root, file))
      )
    )
  } else if (
    isSpatialChange(inputs, root) &&
    policy.spatialConsumers[directory]
  ) {
    files = policy.spatialConsumers[directory].map(
      (file) => directory + '/' + file
    )
    if (selection.mode === 'related') {
      files.push(
        ...selection.inputs.filter(
          (file) => !file.startsWith(directory + '/e2e/')
        )
      )
    }
  } else {
    return selection
  }

  return {
    mode: 'related',
    inputs: browserProofFiles(root, files),
    reason: 'affected browser contracts - ' + cadence,
    runner: { command: 'playwright' }
  }
}

// Persisted landmark documents have their own producer. Never count them in
// the ordinary workspace receipt or let an empty filter run all browser files.
export function partitionLandmarkProofs(matrix) {
  const owner = matrix.find((entry) => entry.directory === bim)
  const selection = owner?.e2eSelection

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

// Keep small changes on the workspace job. Split only the additional
// browser files so the existing smoke and dedicated model producers stay disjoint.
export function partitionBimBrowser(matrix) {
  const owner = matrix.find((entry) => entry.directory === bim)
  const selection = owner?.e2eSelection
  const empty = { files: [], shards: [] }

  if (!selection || selection.mode === 'not-selected') {
    return empty
  }

  const file = (name) => bim + '/e2e/' + name + '.spec.ts'

  const smoke = new Set(cadencePolicy.bimSmoke.map(file))
  const inputs =
    selection.mode === 'related'
      ? selection.inputs
      : [
          ...smoke,
          ...[...cadencePolicy.bimDaily, ...cadencePolicy.bimLarge].map(file)
        ]
  const files = inputs.filter((input) => !smoke.has(input))

  if (files.length <= 4) {
    return empty
  }

  const remaining = inputs.filter((input) => smoke.has(input))

  owner.e2eSelection = remaining.length
    ? {
        mode: 'related',
        inputs: remaining,
        reason: 'BIM workspace smoke',
        runner: { command: 'playwright' }
      }
    : {
        mode: 'not-selected',
        inputs: [],
        reason: 'dedicated BIM browser verification'
      }

  return {
    files,
    shards: Array.from(
      // The maintained PR inventory needs 15 dedicated model workers and
      // at most 12 isolated editor invocations per remaining worker. The
      // workflow limits concurrent jobs separately from this partition.
      { length: Math.min(30, files.length) },
      (_, i) => i + 1
    )
  }
}

export function bimArtifact(apps, files, cadence) {
  if (!apps.includes('asyra-bim')) {
    return 'not-selected'
  }

  const inputs = files.filter((file) => !file.endsWith('.md'))

  return cadence === 'change' &&
    inputs.length &&
    inputs.every((file) => /^apps\/asyra-bim\/(?:src\/ui\/|e2e\/)/.test(file))
    ? 'smoke'
    : 'landmarks'
}

// An empty filter means the entire selected suite. Narrow only with an explicit
// producer for every changed input. The collaboration suite runs independently.
export function designFunctionalFiles(files, root, suites, cadence) {
  if (!suites.includes('functional') || cadence !== 'change') {
    return []
  }

  const manifest = path.join(
    root,
    design,
    'playwright-functional-flow-contracts.json'
  )

  if (!fs.existsSync(manifest)) {
    return []
  }

  const flows = JSON.parse(fs.readFileSync(manifest, 'utf8')).flows
  const cases = flows.flatMap((flow) => flow.cases)
  const selected = cadencePolicy.designSmoke.map(
    (name) => design + 'e2e/' + name + '.spec.ts'
  )

  for (const file of files) {
    if (file.endsWith('.md')) {
      continue
    }

    if (!fs.existsSync(path.join(root, file))) {
      return []
    }

    if (
      suites.includes('collaboration') &&
      file.startsWith(design + 'src/collaboration/')
    ) {
      continue
    }

    if (file.startsWith(design + 'e2e/') && file.endsWith('.spec.ts')) {
      if (cases.some((item) => item.testFile === file)) {
        selected.push(file)
      } else {
        return []
      }

      continue
    }

    const hits = cases.filter((item) => item.implementationPaths.includes(file))

    if (!hits.length) {
      return []
    }

    selected.push(...hits.map((item) => item.testFile))
  }

  return verifiedFiles(root, selected).map((file) => file.slice(design.length))
}

export function functionalFilters(raw = '[]') {
  const files = JSON.parse(raw)

  if (
    !Array.isArray(files) ||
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

export function verifyBrowserFiles(files, report) {
  if (!files.length) {
    return
  }

  const seen = new Set()

  function visit(suite) {
    for (const spec of suite.specs ?? []) {
      if (
        spec.tests.some((test) =>
          test.results.some((result) => result.status === 'passed')
        )
      ) {
        seen.add(path.basename(spec.file))
      }
    }

    for (const child of suite.suites ?? []) {
      visit(child)
    }
  }

  visit(report)
  for (const file of files) {
    if (!seen.has(path.basename(file))) {
      throw new Error('No executed proof for ' + file)
    }
  }
}
