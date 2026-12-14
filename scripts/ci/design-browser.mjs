import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { functionalFilters } from '../ci-cadence.mjs'
import { readValidationPlan } from '../validation-checks.mjs'
import { isSameRunEvidence, identityKeys } from './browser-results.cjs'
import { designJourneySelection } from './design-journeys.mjs'
import { validSelection } from './browser-policy.cjs'
import {
  designArgs,
  discoverBrowserCases,
  verifyBrowserCases
} from './browser-evidence.mjs'

const owner = 'apps/asyra-design'

export function functionalPlan(mode, raw, journeys, cadence = 'change') {
  if (mode !== 'related' || !Array.isArray(journeys)) {
    throw new Error('Unauthorized Design browser scope')
  }

  const files = functionalFilters(raw, mode)

  if (!validSelection(mode, files, cadence)) {
    throw new Error('Unauthorized Design browser scope')
  }

  const options = designArgs(files, journeys)
  const cases = discoverBrowserCases(owner, files, {
    cases: journeys,
    options,
    env: { E2E_SKIP_PERFORMANCE: 'true' }
  })

  return { files, cases, mode, options }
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

function selectedPlan(env) {
  if (
    env.GITHUB_WORKFLOW === 'E2E Tests' &&
    env.GITHUB_EVENT_NAME === 'workflow_dispatch'
  ) {
    const catalog = designJourneySelection(
      process.cwd(),
      (file, message) => {
        throw new Error(message + ' - ' + file)
      },
      []
    )

    return functionalPlan(
      'related',
      JSON.stringify(catalog.scheduledFiles()),
      [],
      'full'
    )
  }

  const identity = Object.fromEntries(
    identityKeys.map((k) => [k, env['CI_RESULT_' + k.toUpperCase()]])
  )
  const evidence = JSON.parse(
    fs.readFileSync(env.CI_SCOPE_EVIDENCE_FILE, 'utf8')
  )
  const selection = admittedDesignPlan(
    evidence,
    identity,
    env.CI_RELATIONSHIP_MAP_DIGEST
  )

  return functionalPlan(
    selection.functionalMode,
    JSON.stringify(selection.functionalFiles),
    selection.functionalCases,
    evidence.relationshipMap.executionPlan.cadence
  )
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const report = process.env.E2E_REPORT
  const target = report + '.plan.json'

  if (process.argv[2] === 'plan') {
    const plan = selectedPlan(process.env)

    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, JSON.stringify(plan))
    process.stdout.write(
      [plan.mode, ...(plan.options ?? []), ...plan.files].join('\n')
    )
  } else if (process.argv[2] === 'verify') {
    const plan = JSON.parse(fs.readFileSync(target, 'utf8'))

    if (plan.mode !== 'related') {
      throw new Error('Invalid Design verification plan')
    }

    verifyBrowserCases(
      owner,
      plan.files,
      plan.cases,
      JSON.parse(fs.readFileSync(report, 'utf8'))
    )
  } else {
    throw new Error('Unknown Design validation operation')
  }
}
