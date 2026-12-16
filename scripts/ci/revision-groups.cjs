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
const {
  validFiles,
  hostedTests,
  fixtureGroup
} = require('./ci-script-selection.cjs')
const {
  registeredScriptTests,
  supervisedTestOwners
} = require('../ci-relationships.json')
const supervisors = new Map(
  Object.keys(supervisedTestOwners).map((directory) => [
    directory + '/scripts/supervise-tests.py',
    directory
  ])
)

function supervisorOwner(file) {
  return supervisors.get(file)
}

// A revision is a second comparison (last successful head to this head).
// A change to resolution, configuration, or the planner itself needs a new
// baseline. Never project an incomplete or unrelated set of paths.
function projectable(paths) {
  return (
    paths.length > 0 &&
    paths.every(
      (file) =>
        registeredScriptTests.includes(file) ||
        fixtureGroup(file) ||
        supervisorOwner(file) ||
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

function sameRevisionSeries(identity, prior) {
  return Boolean(
    prior?.base &&
    prior.head &&
    prior.run &&
    identity?.repository &&
    identity.base &&
    identity.head &&
    identity.run &&
    identity.repository !== 'local' &&
    identity.repository === prior.repository &&
    identity.base === prior.base &&
    identity.run !== prior.run &&
    identity.head !== prior.head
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
    !sameRevisionSeries(identity, h.identity) ||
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

function modifiedFiles(history, files) {
  if (!validFiles(files) || !validFiles(history?.modified)) {
    return false
  }

  const modified = new Set(history.modified)
  const deleted = new Set(history.deleted ?? [])

  return files.every((file) => modified.has(file) && !deleted.has(file))
}

const isTest = (file) =>
  Boolean(fixtureGroup(file)) || /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)

function modifiedTests(history, files) {
  return (
    modifiedFiles(history, files) &&
    files.every((file) => isTest(file) && !browserSource(file))
  )
}

function revisionInputs(files) {
  return files.filter(
    (file) =>
      !fixtureGroup(file) && (!isTest(file) || !file.includes('/__tests__/'))
  )
}

function reviewedChanges(scope, required) {
  const { checkHistory: h, testReview: review } = scope
  const tests = h.changes.filter(isTest)
  const inputs = revisionInputs(h.changes)

  return Boolean(
    modifiedFiles(h, h.changes) &&
    review &&
    same(review.identity, scope.identity) &&
    review.environment === h.environment &&
    (!review.from || same(review.from, h.identity)) &&
    review.relationshipMapDigest === scope.relationshipMapDigest &&
    (!inputs.length ||
      (validFiles(review.inputs) && same([...inputs].sort(), review.inputs))) &&
    (!tests.length ||
      (validFiles(review.files) &&
        tests.every(
          (file) =>
            review.files.includes(file) &&
            (!hostedTests.includes(file) || required.has(file)) &&
            !fixtureGroup(file)?.tests.some((via) => !required.has(via))
        )))
  )
}

// Structural changes need a new inventory. Same-mode edits can inherit it
// only after the relevant file checks and the executable graph were reviewed.
function repositoryDelta(scope, before, selection, change) {
  const required = new Set(change.tests ?? [])

  if (!reviewedChanges(scope, required)) {
    return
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

      if (!same({ ...before, inputs: selection.inputs }, selection)) {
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

      // A revert can remove obligations. Every retained file must already
      // have a result, and Git must account for every removed path.
      if (
        !files.length &&
        before.inputs.every(
          (file) => selection.inputs.includes(file) || h.changes.includes(file)
        ) &&
        previous.executedFiles.some((file) => selection.inputs.includes(file))
      ) {
        return { kind: 'reuse', from: h.identity }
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

// A reviewed test leaf can leave the PR when a later push restores the
// base content. Never send an empty selector to an underlying test runner.
function remainingTests(scope, row, previous, changed, plan) {
  const { checkHistory: history, relationshipMap: map } = scope
  const selection = changed.testSelection
  const current = row.testSelection
  const old = previous.testSelection
  const prefix = row.directory + '/'

  const absolute = (input) =>
    input.startsWith(prefix) ? input : prefix + input

  const reverted = selection.inputs.filter((input) => {
    const file = absolute(input)

    return (
      isTest(file) &&
      plan.changedPaths.includes(file) &&
      !map.executionPlan.changedPaths.includes(file)
    )
  })

  if (!reverted.length || current.mode === 'full') {
    return { from: history.identity, selection }
  }

  // Fall back to the current selection if any coupling (types, suites,
  // additional work, another source or a runner change) is unproven.
  if (
    !modifiedTests(history, history.changes) ||
    !reviewedChanges(
      scope,
      new Set(plan.checks.repositoryScripts.tests ?? [])
    ) ||
    current.additional ||
    current.runner?.types ||
    current.runner?.files ||
    !same(
      { ...previous, inputPaths: row.inputPaths, testSelection: current },
      row
    ) ||
    !same({ ...old, inputs: current.inputs }, current) ||
    !same({ ...selection, inputs: current.inputs }, current) ||
    ![previous, row, changed].every((entry) => {
      const files = entry.testSelection.inputs.map(absolute)

      return files.every(isTest) && same([...files].sort(), entry.inputPaths)
    }) ||
    reverted.some(
      (input) => !old.inputs.includes(input) || current.inputs.includes(input)
    ) ||
    old.inputs.some(
      (input) => !current.inputs.includes(input) && !reverted.includes(input)
    )
  ) {
    return
  }

  const inputs = selection.inputs.filter((input) => !reverted.includes(input))

  if (inputs.some((input) => !current.inputs.includes(input))) {
    return
  }

  return inputs.length
    ? { from: history.identity, selection: { ...selection, inputs } }
    : { reuse: true }
}

function projectGroup(scope, row, previous, changed, plan) {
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

  return remainingTests(scope, row, previous, changed, plan)
}

function physicalWorkspace(entry, group) {
  return group ? { ...entry, testSelection: group.selection } : entry
}

module.exports = {
  modifiedFiles,
  modifiedTests,
  revisionInputs,
  sameRevisionSeries,
  supervisorOwner,
  projectable,
  projection,
  projectedCheck,
  projectedGuard,
  projectGroup,
  physicalWorkspace
}
