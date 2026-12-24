import { scheduledFiles } from './browser-policy.cjs'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  cadencePolicy,
  testCadence,
  bimBrowserSelection
} from '../ci-cadence.mjs'

import { designJourneySelection, design } from './design-journeys.mjs'
const bim = 'apps/asyra-bim'
const spec = /\.(?:spec|test)\.[cm]?[jt]sx?$/
const code = /\.[cm]?[jt]sx?$/
const routes = cadencePolicy.routes.map(({ pattern, ...contract }) => ({
  ...contract,
  matches: new RegExp('^(?:' + pattern + ')$')
}))

export function isTestData(file) {
  return cadencePolicy.testDataRoots.some((root) => file.startsWith(root))
}

// Files read by path (including images) have no import edge to their spec.
export function testDataProofs(file, owner) {
  return (
    routes.find((r) => r.matches.test(file) && r.proofs[owner])?.proofs[
      owner
    ] ?? []
  )
}

// A package entry addition cannot change the meaning of an existing import.
// Removals and edits to an existing entry still need consumer verification.
export function packageChange(before, after) {
  if (!before || !after) {
    return 'package-boundary'
  }

  const { exports: oldEntries, ...oldFields } = before
  const { exports: newEntries, ...newFields } = after

  if (
    !isDeepStrictEqual(oldFields, newFields) ||
    JSON.stringify(before.imports) !== JSON.stringify(after.imports) ||
    JSON.stringify(before.typesVersions) !== JSON.stringify(after.typesVersions)
  ) {
    return 'package-boundary'
  }

  if (JSON.stringify(oldEntries) === JSON.stringify(newEntries)) {
    return 'unchanged-manifest'
  }

  if (
    oldEntries &&
    newEntries &&
    Object.keys(oldEntries).every(
      (key) =>
        key.startsWith('.') &&
        !key.includes('*') &&
        JSON.stringify(oldEntries[key]) === JSON.stringify(newEntries[key])
    ) &&
    Object.keys(newEntries).every(
      (key) => /^\.\/[\w/-]+$/.test(key) || Object.hasOwn(oldEntries, key)
    )
  ) {
    return 'additive-exports'
  }

  return 'package-boundary'
}

// Dedicated scheduled owners have no feature routes. An edited spec needs
// its own proof. Runtime changes use the registered smoke for this owner.
export function selectLocalSmoke(matrix, bimBrowser, bimLandmarks, isRuntime) {
  for (const entry of matrix) {
    const { directory, inputPaths } = entry
    const policy = testCadence.browser[directory]

    if (policy?.change !== 'scheduled') {
      continue
    }

    const { runner, localSmoke, daily, weekly } = policy

    if (!daily.includes(localSmoke) || !entry.e2eTask) {
      throw new Error('Missing local browser owner - ' + directory)
    }

    const edited = [...daily, ...weekly]
      .map((f) => directory + '/' + f)
      .filter((f) => inputPaths.includes(f))

    if (
      runner === 'bim' &&
      inputPaths.includes(directory + '/' + policy.landmarkFile)
    ) {
      bimLandmarks.push(...policy.landmarks)
    }

    if (
      inputPaths.some(
        (f) =>
          isRuntime(f) ||
          f.includes('/playwright.') ||
          f.endsWith('/package.json')
      )
    ) {
      edited.push(directory + '/' + localSmoke)
    }

    const files = [...new Set(edited)].sort()

    if (!files.length) {
      continue
    }

    if (runner === 'bim') {
      bimBrowser.files = files
    } else {
      entry.e2eSelection = {
        mode: 'related',
        inputs: files,
        reason: 'local-smoke-or-edited',
        runner: { command: 'playwright' }
      }
    }
  }
}

export function browserPlanner({
  root,
  cadence,
  matchesPattern,
  unknownPaths,
  head,
  base,
  changedPaths,
  deletedPaths,
  isRuntime
}) {
  const selected = new Map()
  const suites = new Set()
  const decisions = []
  const scheduled = cadence !== 'change'

  const issue = (input, message) => {
    const reason = message + ': ' + input

    if (!unknownPaths.includes(reason)) {
      unknownPaths.push(reason)
    }
  }

  const catalog = designJourneySelection(root, issue, decisions)
  const { byFile, byId, designIndex } = catalog
  const manifestChanges = new Map()

  for (const [name, owner] of head) {
    const file = owner.directory + '/package.json'

    if (changedPaths.includes(file)) {
      manifestChanges.set(
        file,
        packageChange(base.get(name)?.manifest, owner.manifest)
      )
    }
  }

  function register(owner, reason, input, files, focus) {
    const set = selected.get(owner) ?? new Set()
    const valid = []

    for (const original of files) {
      const companion =
        owner === 'apps/asyra-fieldscope' &&
        cadencePolicy.desktopGpuCompanions[original]
      const file = companion || original

      if (companion) {
        decisions.push({
          owner,
          input: owner + '/' + original,
          reason: 'desktop-gpu',
          files: [owner + '/' + file]
        })
      }

      const proof = owner + '/' + file

      if (!fs.existsSync(path.join(root, proof))) {
        issue(proof, 'Missing browser proof for ' + input)
        continue
      }

      const schedule = testCadence.browser[owner]

      if (schedule?.runner === 'workspace' && schedule.manual.includes(file)) {
        decisions.push({
          owner,
          input,
          reason: 'explicit-environment',
          files: [proof]
        })
        continue
      }

      if (owner === design && !catalog.include(file, proof, input, focus)) {
        continue
      }

      valid.push(proof)
      set.add(proof)
    }

    selected.set(owner, set)
    decisions.push({ owner, input, reason, files: valid })

    return valid.length > 0
  }

  const registered = new Map()

  function inventory(owner) {
    if (registered.has(owner)) {
      return registered.get(owner)
    }

    const schedule = testCadence.browser[owner]
    const entries = new Set(
      schedule
        ? [
            ...schedule.daily,
            ...schedule.weekly,
            ...schedule.hardware,
            ...schedule.manual
          ]
        : []
    )

    for (const group of testCadence.isolatedBrowserProofs[owner]?.groups ??
      []) {
      for (const file of group.proofPatterns) {
        entries.add(file)
      }
    }

    if (owner === design) {
      designIndex()
      for (const files of byFile.values()) {
        for (const file of files) {
          entries.add(file)
        }
      }
    }

    registered.set(owner, entries)

    return entries
  }

  // Only configuration and shared browser setup consumed by a suite select it.
  function selectDesignSupport(input) {
    let selectedSupport = false

    for (const suite of testCadence.e2eSuites) {
      if (
        !suite.supportInputs.some(
          (pattern) => matchesPattern(input, pattern).matched
        )
      ) {
        continue
      }

      suites.add(suite.id)
      register(design, suite.id + '-support', input, suite.supportFiles ?? [])
      selectedSupport = true
    }

    return selectedSupport
  }

  function inspect(owner, input) {
    if (
      deletedPaths.has(input) &&
      !spec.test(input) &&
      input.includes('/e2e/')
    ) {
      decisions.push({ owner, input, reason: 'retired-support', files: [] })

      return
    }

    const own = input.startsWith(owner + '/')
    const relative = input.slice(owner.length + 1)

    if (
      own &&
      (relative.includes('e2e/') || relative.endsWith('.browser.spec.ts')) &&
      spec.test(input)
    ) {
      if (deletedPaths.has(input) && !inventory(owner).has(relative)) {
        decisions.push({ owner, input, reason: 'retired-proof', files: [] })

        return
      }

      if (!inventory(owner).has(relative)) {
        issue(input, 'Unregistered browser proof')

        return
      }

      if (owner === design) {
        const dedicated = testCadence.e2eSuites.find((s) =>
          s.inputs.includes(input)
        )

        if (dedicated) {
          suites.add(dedicated.id)
          decisions.push({ owner, input, reason: dedicated.id, files: [input] })

          return
        }

        if (
          !byFile.has(input) &&
          !testCadence.browser[design].manual.includes(relative)
        ) {
          issue(input, 'No automated Design functional contract')

          return
        }
      }

      register(owner, 'changed-browser-proof', input, [relative])

      return
    }

    if (owner === design && selectDesignSupport(input)) {
      return
    }

    if (
      input.endsWith('.md') ||
      input.endsWith('.mdx') ||
      (!isRuntime(input) &&
        !isTestData(input) &&
        !input.includes('/e2e/') &&
        !input.includes('/playwright.'))
    ) {
      return
    }

    if (manifestChanges.has(input)) {
      const reason = manifestChanges.get(input)

      if (reason === 'package-boundary') {
        const proofs = cadencePolicy.packageChecks[owner]

        if (!proofs) {
          return issue(input, 'Missing package boundary proof for ' + owner)
        }

        register(owner, reason, input, proofs)
      } else {
        register(owner, reason, input, [])
      }

      return
    }

    let matched = false
    let declaredUpstream = false

    if (owner === design) {
      designIndex()
      if (byFile.has(input)) {
        // A manual-only journey still needs the automated upstream proof.
        matched = register(
          owner,
          'functional-contract',
          input,
          [...byFile.get(input)],
          input
        )
      }
    }

    if (
      input.startsWith('packages/preset/src/spatial/') &&
      code.test(input) &&
      cadencePolicy.spatialConsumers[owner]
    ) {
      register(
        owner,
        'spatial-consumer',
        input,
        cadencePolicy.spatialConsumers[owner]
      )
      matched = true
    }

    for (const {
      matches,
      reason,
      proofs,
      designSuites,
      designSource,
      designCase
    } of routes) {
      if (!matches.test(input)) {
        continue
      }

      if (owner === design && designSuites) {
        for (const suite of designSuites) {
          suites.add(suite)
        }
      }

      if (Object.hasOwn(proofs, owner)) {
        if (owner === design && matched) {
          continue
        }

        if (owner === design && designCase) {
          if (
            !byId.has(designCase) ||
            !proofs[owner].includes(
              byId.get(designCase).testFile.slice(owner.length + 1)
            )
          ) {
            return issue(designCase, 'Missing Design journey')
          }

          register(owner, reason, input, proofs[owner], designCase)
        } else if (owner === design && designSource) {
          if (!byFile.has(designSource)) {
            return issue(designSource, 'Missing Design journey contract')
          }

          register(
            owner,
            reason,
            input,
            [...byFile.get(designSource)],
            designSource
          )
        } else {
          register(owner, reason, input, proofs[owner])
        }

        matched = true
      } else if (!own && input.startsWith('packages/')) {
        // This contract names its browser consumers. Other dependents keep
        // their build and source tests and the scheduled browser regression.
        declaredUpstream = true
      }
    }

    if (!matched && declaredUpstream) {
      return register(owner, 'no-browser-consumer', input, [])
    }

    if (!matched) {
      issue(input, 'Unresolved browser impact for ' + owner)
    }
  }

  function workspace(directory, inputs, task, shared, isolated) {
    const none = (reason) => ({ mode: 'not-selected', inputs: [], reason })

    const scheduledInputs = scheduledFiles(directory, cadence)

    if (scheduledInputs) {
      if (!task) {
        issue(directory, 'Scheduled browser task is missing')
      }

      if (!scheduledInputs.length) {
        return none('scheduled-browser-contract')
      }

      return {
        mode: 'related',
        inputs: scheduledInputs,
        reason: cadence,
        runner: { command: 'playwright' }
      }
    }

    if (directory !== design && !task) {
      return none('no-e2e-owner')
    }

    if (directory === bim) {
      return bimBrowserSelection(cadence, root)
    }

    if (scheduled && directory === design) {
      return none('dedicated-design-suites')
    }

    if (!Object.hasOwn(testCadence.browser, directory)) {
      issue(directory, 'Missing browser inventory')

      return none('unresolved')
    }

    if (shared) {
      register(
        directory,
        'toolchain-consumer',
        'shared-toolchain',
        cadencePolicy.packageChecks[directory] ?? []
      )
      if (directory === design) {
        for (const s of testCadence.e2eSuites) {
          suites.add(s.id)
        }
      }
    }

    for (const file of inputs) {
      inspect(directory, file)
    }

    if (directory === design) {
      return none('dedicated-design-suites')
    }

    if (isolated) {
      for (const file of isolated.inputs) {
        register(directory, isolated.reason, isolated.source, [
          file.slice(directory.length + 1)
        ])
      }
    }

    const files = [...(selected.get(directory) ?? [])].sort()

    if (!files.length) {
      return none('no-affected-browser-contract')
    }

    return {
      mode: 'related',
      inputs: files,
      reason: 'affected-browser-contracts',
      runner: { command: 'playwright' }
    }
  }

  function designPlan() {
    if (scheduled) {
      return {
        selected: testCadence.e2eSuites.map((s) => s.id).sort(),
        functionalMode: 'related',
        functionalFiles: catalog.scheduledFiles(),
        functionalCases: []
      }
    }

    const files = [...(selected.get(design) ?? [])]
      .map((file) => file.slice(design.length + 1))
      .sort()

    if (files.length) {
      suites.add('functional')
    }

    if (suites.has('functional') && !files.length) {
      issue(design, 'Empty functional selection')
    }

    return {
      selected: [...suites].sort(),
      functionalMode: files.length ? 'related' : 'not-selected',
      functionalFiles: files,
      functionalCases: catalog.selection()
    }
  }

  // Domain routes with their own worker proof need no general solver pass.
  // Apply this per input so a mixed edit still includes other affected proofs.
  const needsIsolatedProofs = (file) =>
    !routes.some((r) => r.isolatedProofs === false && r.matches.test(file))

  return {
    workspace,
    designPlan,
    decisions,
    manifestChanges,
    inventory,
    needsIsolatedProofs
  }
}
