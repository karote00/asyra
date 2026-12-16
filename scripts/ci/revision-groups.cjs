/* eslint-disable @typescript-eslint/no-require-imports -- Shared with install-free workflow steps. */
const { isDeepStrictEqual: same } = require('node:util')
const { digestSelection } = require('./validation-parity.cjs')
const {
  validDirectSelection,
  validFileSelection
} = require('./direct-tests.cjs')
const { validSupervisedSelection } = require('./supervised-policy.cjs')
const { browserSource } = require('./source-test-policy.cjs')
const { validOutcome } = require('./check-reuse.cjs')
const { validFiles, hostedTests } = require('./ci-script-selection.cjs')
const {
  registeredScriptTests,
  repositoryScriptGroups: groups
} = require('../ci-relationships.json')

// A revision is a second comparison (last successful head to this head).
// A change to resolution, configuration, or the planner itself needs a new
// baseline. Never project an incomplete or unrelated set of paths.
function projectable(paths) {
  return (
    paths.length > 0 &&
    paths.every(
      (file) =>
        registeredScriptTests.includes(file) ||
        /^docs\/(?:ai|public)\/[\w./-]+\.md$/.test(file) ||
        (/^(?:apps|packages|tools|sdk|create-app)\/(?:[\w-]+\/)+[\w.-]+\.[cm]?[jt]sx?$/.test(
          file
        ) &&
          !browserSource(file) &&
          !/(?:^|\/)(?:[^/]*\.config|.*\.e2e|.*\.setup|.*\.d)\.[cm]?[jt]sx?$/.test(
            file
          ))
    )
  )
}

function projection(scope, delta) {
  const { checkHistory: h, identity, relationshipMap: map } = scope
  const plan = delta?.executionPlan

  if (
    !plan ||
    plan.cadence !== 'change' ||
    plan.localOnly ||
    plan.unknownRelations.length ||
    map.executionPlan.cadence !== 'change' ||
    map.executionPlan.localOnly ||
    !h.environment ||
    !h.identity ||
    identity.repository === 'local' ||
    identity.repository !== h.identity.repository ||
    identity.base !== h.identity.base ||
    identity.run === h.identity.run ||
    identity.head === h.identity.head ||
    !projectable(h.changes) ||
    !same(plan.changedPaths, [...h.changes].sort())
  ) {
    return
  }

  return delta
}

function priorContract(scope, name) {
  const { checkHistory: h, relationshipMap: map } = scope
  const before = h.contracts?.[name] ?? map.executionPlan.checks[name]

  if (
    before &&
    before.mode !== 'not-selected' &&
    digestSelection(before) === h.selection?.[name]
  ) {
    return before
  }
}

function modifiedTests(history, files) {
  if (!validFiles(files) || !validFiles(history?.modified)) {
    return false
  }

  const modified = new Set(history.modified)
  const deleted = new Set(history.deleted ?? [])

  return files.every(
    (file) =>
      /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file) &&
      !browserSource(file) &&
      modified.has(file) &&
      !deleted.has(file)
  )
}

// A file name is insufficient. Only a same-mode modification with a current
// syntax, deadline and executable graph review can inherit inventory results.
function repositoryDelta(scope, before, selection, change) {
  const { checkHistory: h, testReview: review } = scope
  const required = new Set(change.tests ?? [])

  const tests = h.changes.filter((file) =>
    /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)
  )

  if (
    tests.length &&
    (!modifiedTests(h, tests) ||
      !review ||
      !same(review.identity, scope.identity) ||
      review.environment !== h.environment ||
      (review.from && !same(review.from, h.identity)) ||
      review.relationshipMapDigest !== scope.relationshipMapDigest ||
      !validFiles(review.files) ||
      tests.some(
        (file) =>
          !review.files.includes(file) ||
          (hostedTests.includes(file) && !required.has(file))
      ))
  ) {
    return
  }

  if (tests.length !== h.changes.length) {
    // Non-test changes can alter resolution, configuration or ownership.
    for (const group of [
      groups.routingAcceptance,
      groups.functionalTiming,
      groups.cadenceInventory,
      groups.ownerVerification
    ]) {
      for (const test of group.tests) {
        required.add(test)
      }
    }
  }

  if (h.changes.some((file) => !file.includes('/__tests__/'))) {
    for (const test of groups.retiredHostingInputs.tests) {
      required.add(test)
    }
  }

  return selection.tests.filter(
    (test) => required.has(test) || !before.tests.includes(test)
  )
}

function projectedCheck(scope, name, delta) {
  const { checkHistory: h, relationshipMap: map } = scope
  const selection = map.executionPlan.checks[name]
  const before = priorContract(scope, name)
  const previous = h.checks?.[name]
  const change = delta.executionPlan.checks[name]

  if (
    !before ||
    previous?.status !== 'passed' ||
    previous.environment !== h.environment ||
    !validOutcome(name, before, previous) ||
    change.mode === 'full'
  ) {
    return
  }

  let files

  if (name === 'repositoryScripts') {
    if (selection.mode !== 'files' || before.mode !== 'files') {
      return
    }

    files = repositoryDelta(scope, before, selection, change)
    if (!files || files.length === selection.tests.length) {
      return
    }

    if (!files.length) {
      return { kind: 'reuse', from: h.identity }
    }
  } else if (name === 'lint' || name === 'naming') {
    if (selection.mode === 'full') {
      if (before.mode !== 'full') {
        return
      }

      files = change.inputs
    } else {
      if (selection.mode !== 'files' || before.mode !== 'files') {
        return
      }

      files = selection.inputs.filter(
        (f) =>
          change.inputs.includes(f) ||
          h.changes.includes(f) ||
          !before.inputs.includes(f)
      )
      if (files.length === selection.inputs.length) {
        return
      }
    }
  } else {
    return
  }

  if (!files.length) {
    return same(before, selection)
      ? { kind: 'reuse', from: h.identity }
      : undefined
  }

  return { kind: 'incremental', files, from: h.identity }
}

function projectedGuard(scope, name, delta) {
  const { checkHistory: h, relationshipMap: map } = scope
  const selection = map.executionPlan.checks[name]
  const before = priorContract(scope, name)
  const receipt = h.guards?.[name]
  const change = delta.executionPlan.checks[name]

  if (
    !before ||
    selection.mode === 'not-selected' ||
    receipt?.status !== 'success' ||
    receipt.environment !== h.environment ||
    change.mode === 'full'
  ) {
    return
  }

  if (name === 'turboValidation') {
    return same(before, selection) ? { reuse: true } : undefined
  }

  if (name !== 'dependencyValidation') {
    return
  }

  const covered = (dir) =>
    before.mode === 'full' || before.directories?.includes(dir)

  if (selection.mode === 'full' && before.mode !== 'full') {
    return
  }

  // Repository contracts do not select a product. If a scan is already
  // required for their workspace, its previous coverage includes their imports.
  const sourceInputs = new Set(change.inputs)
  const owners = new Set(change.directories)

  for (const file of h.changes) {
    if (!registeredScriptTests.includes(file) || browserSource(file)) {
      continue
    }

    const owner = map.workspaceGraph.find((w) =>
      file.startsWith(w.directory + '/')
    )

    if (owner) {
      owners.add(owner.directory)
      sourceInputs.add(file)
    }
  }

  const directories =
    selection.mode === 'full' ? [...owners] : selection.directories
  const affected = directories
    .filter((dir) => !covered(dir) || owners.has(dir))
    .sort()

  if (!affected.length) {
    return { reuse: true }
  }

  // A previously unselected owner needs one complete scan. Keep its work
  // separate from exact file updates in already covered directories.
  const files = []
  const fullDirectories = []

  for (const dir of affected) {
    const sources = [...sourceInputs].filter((file) =>
      file.startsWith(dir + '/')
    )

    if (
      !covered(dir) ||
      !sources.length ||
      sources.some(
        (file) =>
          !/\.[cm]?[jt]sx?$/.test(file) ||
          h.deleted?.includes(file) ||
          browserSource(file)
      )
    ) {
      fullDirectories.push(dir)
    } else {
      files.push(...sources)
    }
  }

  if (
    !files.length &&
    selection.mode !== 'full' &&
    affected.length === directories.length
  ) {
    return
  }

  return {
    work: {
      from: h.identity,
      directories: affected,
      ...(files.length
        ? {
            files: files.sort(),
            ...(fullDirectories.length ? { fullDirectories } : {})
          }
        : {})
    }
  }
}

function projectGroup(row, previous, changed, from, plan) {
  if (
    !changed ||
    row.testTask !== 'test:ci' ||
    previous.testTask !== row.testTask ||
    changed.directory !== row.directory ||
    changed.testTask !== row.testTask ||
    changed.e2eSelection.mode !== 'not-selected' ||
    previous.e2eSelection.mode !== 'not-selected'
  ) {
    return
  }

  const current = row.testSelection,
    old = previous.testSelection,
    selection = changed.testSelection

  if (
    !['files', 'related'].includes(selection.mode) ||
    !selection.inputs.length ||
    !validDirectSelection(changed, plan) ||
    !validSupervisedSelection(changed, plan) ||
    (selection.mode === 'files' &&
      !validFileSelection(row.directory, selection)) ||
    (selection.mode === 'related' &&
      (selection.runner?.command !== 'vitest' ||
        !selection.inputs.every(
          (file) =>
            file.startsWith(row.directory + '/') &&
            plan.changedPaths.includes(file)
        ))) ||
    old.mode === 'not-selected' ||
    current.mode === 'not-selected'
  ) {
    return
  }

  // Stable plans inherit all groups outside the new impact. When the PR's
  // selection expanded, require every added obligation to have a producer.
  if (!same(old, current) && old.mode !== 'full') {
    if (current.mode === 'full') {
      return
    }

    const covered = new Set(
      [old, selection].flatMap((s) => [
        ...(s.runner?.command === current.runner?.command ? s.inputs : []),
        ...(s.additional ?? []),
        ...(s.runner?.files ?? []),
        ...(s.runner?.command === 'direct' ? s.inputs : [])
      ])
    )

    if (
      [
        ...current.inputs,
        ...(current.additional ?? []),
        ...(current.runner?.files ?? [])
      ].some((file) => !covered.has(file)) ||
      (current.runner?.types && !old.runner?.types && !selection.runner?.types)
    ) {
      return
    }
  }

  return { from, selection }
}

function physicalWorkspace(entry, group) {
  return group ? { ...entry, testSelection: group.selection } : entry
}

module.exports = {
  modifiedTests,
  projectable,
  projection,
  projectedCheck,
  projectedGuard,
  projectGroup,
  physicalWorkspace
}
