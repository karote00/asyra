import assert from 'node:assert/strict'
import { projectInput } from './project-inputs.cjs'
import { validFiles } from './ci-script-selection.cjs'
import { runtime } from './check-reuse.cjs'
import { verifiedArtifacts } from './main-integration.mjs'

// A verified metadata update can retain the original selection, including
// post-merge obligations. Never substitute the empty dispatch for coverage.
export function metadataProof({
  previous,
  prior,
  identity,
  event,
  changes,
  tree,
  env
}) {
  const pr = event.pull_request
  const environment = runtime(env)

  if (
    !environment ||
    !/^[a-f0-9]{40}$/.test(tree) ||
    !validFiles(changes) ||
    changes.some(projectInput) ||
    !verifiedArtifacts(previous, prior) ||
    event.action !== 'synchronize' ||
    pr.draft ||
    pr.base.ref !== 'main' ||
    pr.head.repo.full_name !== identity.repository ||
    event.number !== prior.number ||
    event.before !== prior.head ||
    event.after !== identity.head ||
    pr.head.sha !== identity.head ||
    prior.head === identity.head ||
    prior.run === identity.run ||
    prior.base !== identity.base ||
    pr.base.sha !== identity.base ||
    prior.repository !== identity.repository ||
    (previous.inputEnvironment ?? previous.jobs?.workspaces?.environment) !==
      environment
  ) {
    return
  }

  const {
    version,
    identity: origin,
    status,
    selectionValid,
    blockers,
    validation
  } = previous

  const retained = previous.retained ?? {
    prior,
    previous: {
      version,
      identity: origin,
      status,
      selectionValid,
      blockers,
      validation,
      producerResults: previous.producerResults,
      jobs: {
        ...(previous.jobs?.testReview
          ? { testReview: previous.jobs.testReview }
          : {}),
        guards: previous.jobs?.guards,
        workspaces: previous.jobs?.workspaces,
        contracts: previous.jobs?.contracts,
        toolchain: previous.jobs?.toolchain,
        checkoutValidation: previous.jobs?.checkoutValidation,
        selectedCheckResults: previous.jobs?.selectedCheckResults
      }
    }
  }

  return {
    kind: 'metadata',
    prior,
    tree,
    delta: changes,
    previous: {
      version,
      identity: origin,
      status,
      selectionValid,
      blockers,
      validation,
      retained,
      inputEnvironment: environment
    }
  }
}

export function retainSelection(scope, result, event, env) {
  const proof = scope.synchronization

  assert.deepEqual(scope.executionPlan.changedPaths, [])
  assert.equal(scope.relationshipMap.workspaceMatrix.length, 0)
  assert.deepEqual(
    proof,
    metadataProof({
      previous: proof.previous,
      prior: proof.prior,
      tree: result.validation.tree,
      identity: scope.identity,
      event,
      changes: proof.delta,
      env
    })
  )
  const previous = proof.previous.validation

  assert.deepEqual(previous.environment, result.validation.environment)
  result.validation = {
    ...result.validation,
    selection: previous.selection,
    artifacts: previous.artifacts
  }
  result.reusedFrom = proof.prior
  result.inputEnvironment = proof.previous.inputEnvironment
  result.retained = proof.previous.retained

  return result
}
