/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash } = require('node:crypto')
const { isDeepStrictEqual: same } = require('node:util')

function digestReview(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function deliveryOutcome(result, plan) {
  const pending = result.checked.filter((flow) => flow.status !== 'done')

  if (!pending.length) {
    return result.blockers.length ? 'failure' : 'success'
  }

  const deferred = new Map(result.deferred.map((item) => [item.file, item]))

  if (
    plan.mode !== 'incremental' ||
    plan.cadence !== 'change' ||
    !result.blockers.length ||
    pending.length !== result.deferred.length ||
    pending.length !== deferred.size
  ) {
    return 'failure'
  }

  // Only a chain rooted in checked runner inputs can prove an inherited
  // blocked dependency. A cycle, missing parent or assignment alone cannot.
  const proven = new Set()

  for (const flow of pending) {
    const proof = deferred.get(flow.file)

    if (
      flow.status !== (proof?.basis === 'dependent' ? 'blocked' : 'stale') ||
      proof?.id !== flow.id ||
      typeof proof.task !== 'string' ||
      !proof.task.trim()
    ) {
      return 'failure'
    }

    if (proof.basis === 'runner-only') {
      if (
        !Array.isArray(proof.inputs) ||
        !proof.inputs.length ||
        !proof.inputs.every((name) => plan.changedPaths.includes(name))
      ) {
        return 'failure'
      }

      proven.add(flow.file)
    } else if (proof.basis === 'dependent') {
      if (!Array.isArray(proof.parents) || !proof.parents.length) {
        return 'failure'
      }
    } else if (
      proof.basis !== undefined ||
      !/^Task \d+ - .+/.test(proof.task)
    ) {
      return 'failure'
    }
  }

  const consumers = result.deferred.filter((item) => item.basis === 'dependent')
  let lastSize

  do {
    lastSize = proven.size
    for (const item of consumers) {
      if (item.parents.every((parent) => proven.has(parent))) {
        proven.add(item.file)
      }
    }
  } while (lastSize !== proven.size)

  if (consumers.some((item) => !proven.has(item.file))) {
    return 'failure'
  }

  return 'deferred'
}

function createReview(scope, base, tree, result) {
  return {
    version: 1,
    identity: scope.identity,
    base,
    tree,
    scopeDigest: scope.relationshipMapDigest,
    result
  }
}

function validateReview(scope, jobs) {
  const receipt = scope?.flowReview

  if (
    !receipt ||
    receipt.version !== 1 ||
    !/^[a-f0-9]{40}$/.test(receipt.base) ||
    !/^[a-f0-9]{40}$/.test(receipt.tree) ||
    !same(scope.identity, receipt.identity) ||
    receipt.scopeDigest !== scope.relationshipMapDigest ||
    receipt.base !== jobs.diffBase ||
    jobs.reviewDigest !== digestReview(receipt)
  ) {
    return false
  }

  const result = receipt.result

  if (
    !['checked', 'blockers', 'deferred', 'planned'].every((key) =>
      Array.isArray(result?.[key])
    )
  ) {
    return false
  }

  return (
    deliveryOutcome(result, scope.relationshipMap.executionPlan) ===
    jobs.currentFlows
  )
}

module.exports = { deliveryOutcome, createReview, digestReview, validateReview }
