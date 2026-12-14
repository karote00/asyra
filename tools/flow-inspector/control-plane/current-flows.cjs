/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const {
  deliveryOutcome,
  createReview,
  digestReview
} = require('./flow-review.cjs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { openProject, gateSummary } = require('../flow-files/api.cjs')
const { reusedEvidence } = require('../flow-files/policy.cjs')
const { checkoutInputs, matches } = require('../flow-files/source-inputs.cjs')
const { safePath } = require('./snapshot.cjs')
const {
  initialHandoff,
  assignedHandoff,
  assignedDecision,
  dependentDecision,
  compareProject
} = require('./flow-handoff.cjs')

// Old results can disqualify a replay. They can never supply acceptance.
function checkEvidence(flow, previous, blockers) {
  const prior = new Map(
    previous?.current.observations.map((o) => [
      o.nodeId + '/' + o.criterionId,
      o
    ])
  )

  for (const node of [...flow.nodes, flow.integration]) {
    if (node.status === 'excluded') {
      continue
    }

    for (const criterion of node.criteria) {
      const key = node.id + '/' + criterion.id
      const label = flow.id + '/' + key
      const old = prior.get(key)

      if (!criterion.satisfied) {
        if (flow.status !== 'done') {
          blockers.push(label + ' - ' + criterion.status)
        }

        if (criterion.status !== 'stale') {
          continue
        }
      }

      // A matching path selects the flow. Only the current input binding can
      // distinguish a changed definition from a note on the same flow file.
      if (
        old &&
        reusedEvidence(old, criterion.observation, criterion.binding)
      ) {
        blockers.push(
          label + ' - reused evidence after input or outcome change'
        )
      }
    }
  }
}

function unsubmitted(current) {
  return (
    !current.observations.length &&
    !current.progress.length &&
    !current.warnings.length &&
    !current.sources.length
  )
}

function checkProject(snapshot, project, directory, inputs, previous, result) {
  const gate = gateSummary(snapshot)
  const selected = new Map()

  for (const doc of snapshot.documents) {
    const file = path.join(directory, snapshot.files[doc.flowId])
    const touched = new Set()
    let scheduled = inputs.full || inputs.inWorkspace(file)

    for (const node of [...doc.definition.nodes, { id: 'integration' }]) {
      const { refs } = snapshot.inputs[doc.flowId + '/' + node.id]

      // Scheduling a regression does not itself invalidate a recorded observation.
      scheduled ||= refs.some(inputs.inWorkspace)
      if (
        refs.some((pattern) =>
          inputs.changed.some((file) => matches(file, pattern))
        )
      ) {
        touched.add(node.id)
      }
    }

    if (
      scheduled ||
      inputs.changed.includes(file) ||
      touched.size ||
      inputs.changed.includes(project.config)
    ) {
      selected.set(doc.flowId, touched)
    }
  }

  // Include consumers in this directory even if their own JSON did not change.
  for (const id of selected.keys()) {
    for (const doc of snapshot.documents) {
      if (
        !selected.has(doc.flowId) &&
        doc.definition.nodes.some((n) =>
          n.dependsOn.some((ref) => ref.flowId === id)
        )
      ) {
        selected.set(doc.flowId, new Set())
      }
    }
  }

  const handoff = inputs.handoff
  const before =
    handoff && selected.size
      ? compareProject(
          handoff,
          directory,
          snapshot.documents.map((doc) =>
            previous(path.join(directory, snapshot.files[doc.flowId]))
          )
        )
      : null

  for (const [id, touched] of selected) {
    const file = path.join(directory, snapshot.files[id])
    const doc = snapshot.documents.find((d) => d.flowId === id)
    const flow = snapshot.evaluation.flows.find((f) => f.id === id)
    const prior = previous(file)
    const status = gate.flows.find((f) => f.id === id).status

    // A design with no submitted observations has no acceptance to carry forward.
    if (
      unsubmitted(doc.current) &&
      (!prior || unsubmitted(prior.current)) &&
      (!touched.size ||
        [...doc.definition.nodes, doc.definition].every((n) =>
          n.criteria.every((c) => c.kind === 'manual')
        ))
    ) {
      result.planned.push(file)
      continue
    }

    if (status !== 'done') {
      result.blockers.push(file + ' - ' + status)
    }

    const start = result.blockers.length

    for (const node of [...doc.definition.nodes, { id: 'integration' }]) {
      if (node.applicable === false) {
        continue
      }

      for (const ref of snapshot.inputs[id + '/' + node.id].missing) {
        result.blockers.push(id + '/' + node.id + ' - missing input ' + ref)
      }
    }

    const referencesPresent = result.blockers.length === start

    checkEvidence(flow, prior, result.blockers)
    if (handoff && prior && referencesPresent && status === 'stale') {
      const assignment = assignedDecision({
        snapshot,
        doc,
        project,
        file,
        changes: inputs.changed,
        handoff,
        prior,
        flow,
        previous: before.get(id)
      })

      if (assignment) {
        result.deferred.push({ file, ...assignment })
      }
    }

    if (
      handoff &&
      !handoff.initial &&
      prior &&
      referencesPresent &&
      status === 'blocked' &&
      !touched.size &&
      !inputs.changed.includes(file) &&
      !inputs.changed.includes(project.config)
    ) {
      const dependent = dependentDecision({
        doc,
        prior,
        previous: before.get(id),
        flow,
        selected,
        snapshot,
        directory
      })

      if (dependent) {
        result.deferred.push({ file, ...dependent })
      }
    }

    result.checked.push({
      file,
      id,
      status:
        status === 'done' && result.blockers.length > start ? 'stale' : status
    })
  }
}

function assessCurrentFlows(root, scope, base, onWork) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024
    })

  const { executionPlan, workspaceMatrix } = scope.relationshipMap
  const { changedPaths: changes, cadence, mode } = executionPlan

  if (
    !['incremental', 'full'].includes(mode) ||
    !Array.isArray(changes) ||
    changes.some(
      (file) =>
        typeof file !== 'string' ||
        !file ||
        path.isAbsolute(file) ||
        file.split('/').includes('..')
    ) ||
    !/^[a-f0-9]{40}$/.test(base) ||
    scope.identity.integration !== git('rev-parse', 'HEAD').trim()
  ) {
    throw new Error('Invalid flow CI scope or checkout')
  }

  const cache = new Map()
  const checkout = checkoutInputs(root, { trackedOnly: true, onWork, cache })
  const handoff =
    initialHandoff(root, executionPlan, git, base, cache, onWork) ??
    assignedHandoff(root, executionPlan, git, base, cache, onWork)
  const priorDocuments = new Map()

  const previous = (file) => {
    if (scope.identity.integration === base && !changes.length) {
      return null
    }

    if (priorDocuments.has(file)) {
      return priorDocuments.get(file)
    }

    if (!git('ls-tree', '-z', '--name-only', base, '--', file)) {
      return null
    }

    const document = JSON.parse(git('cat-file', 'blob', base + ':' + file))

    priorDocuments.set(file, document)

    return document
  }

  const result = { checked: [], planned: [], deferred: [], blockers: [] }
  const owners =
    cadence === 'daily' ? workspaceMatrix.map(({ directory }) => directory) : []
  const inputs = {
    handoff,
    changed: changes,
    full: mode === 'full',

    inWorkspace: (file) =>
      owners.some(
        (directory) => file === directory || file.startsWith(directory + '/')
      )
  }

  for (const [directory, project] of checkout.projects) {
    const snapshot = openProject(
      directory === '.' ? root : safePath(root, directory),
      { onWork, checkoutRoot: root, checkout }
    ).snapshot()

    if (
      project.projectId &&
      project.projectId !== snapshot.evaluation.projectId
    ) {
      throw new Error(directory + ': Wrong project identity')
    }

    checkProject(snapshot, project, directory, inputs, previous, result)
  }

  return result
}

if (require.main === module) {
  const scope = JSON.parse(fs.readFileSync('ci-scope-evidence.json', 'utf8'))
  const result = assessCurrentFlows(
    process.cwd(),
    scope,
    process.env.CI_SCOPE_DIFF_BASE
  )

  console.log(JSON.stringify(result, null, 2))
  if (process.argv[2] === '--collect') {
    // Keep the test producers runnable. The required aggregate enforces this outcome.
    const outcome = deliveryOutcome(result, scope.relationshipMap.executionPlan)

    if (scope.version === 2) {
      const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {
        encoding: 'utf8'
      }).trim()
      const review = createReview(
        scope,
        process.env.CI_SCOPE_DIFF_BASE,
        tree,
        result
      )

      fs.writeFileSync(
        'ci-scope-evidence.json',
        JSON.stringify({ ...scope, flowReview: review }) + '\n'
      )
      fs.appendFileSync(
        process.env.GITHUB_OUTPUT,
        'review_digest=' + digestReview(review) + '\n'
      )
    }

    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'result=' + outcome + '\n')
  } else if (result.blockers.length) {
    process.exitCode = 1
  }
}

module.exports = { assessCurrentFlows }
