import { functionalFilters } from '../ci-cadence.mjs'
import { readValidationPlan } from '../validation-checks.mjs'
import { isSameRunEvidence } from './browser-results.cjs'
import { validSelection } from './browser-policy.cjs'
import { designArgs } from './browser-evidence.mjs'

export function functionalPlan(mode, raw, journeys, cadence = 'change') {
  if (mode !== 'related' || !Array.isArray(journeys)) {
    throw new Error('Unauthorized Design browser scope')
  }

  const files = functionalFilters(raw, mode)

  if (!validSelection(mode, files, cadence)) {
    throw new Error('Unauthorized Design browser scope')
  }

  const options = designArgs(files, journeys)

  return { files, mode, options, journeys }
}

export function admittedDesignPlan(evidence, identity, digest) {
  if (
    !digest ||
    evidence.version !== 2 ||
    evidence.relationshipMapDigest !== digest ||
    !isSameRunEvidence(evidence.identity, identity)
  ) {
    throw new Error(
      'Design scope identity or relationship digest does not match'
    )
  }

  const plan = readValidationPlan(evidence)

  if (plan.executionPlan.cadence === 'change' || plan.executionPlan.localOnly) {
    throw new Error('Design browser jobs require a scheduled or explicit run')
  }

  const selection = plan.executionPlan.checks.e2e

  if (plan.unresolved.length || !selection.selected.includes('functional')) {
    throw new Error('Design functional producer is not admitted')
  }

  return selection
}
