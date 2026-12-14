/* eslint-disable @typescript-eslint/no-require-imports */
const { relativeFile } = require('./browser-policy.cjs')
const { createHash } = require('node:crypto')
const inventory = Object.freeze(
  [
    {
      id: 'design.delete',
      producer: 'design',
      file: 'delete-element.spec.ts',
      title: 'Delete key removes the single selected element'
    },
    {
      id: 'design.collaboration-delete',
      producer: 'collaboration',
      file: 'collaboration.spec.ts',
      title:
        'two real Asyra Design windows converge while connected and catch up through reconnect bootstrap'
    },
    {
      id: 'design.group-delete',
      producer: 'collaboration',
      file: 'collaboration.spec.ts',
      title:
        'remote undo restores an exact nested Group with and without local tombstones'
    }
  ].map(Object.freeze)
)
const identityKeys = [
  'repository',
  'base',
  'head',
  'integration',
  'run',
  'attempt'
]
// Attempts identify executions, not source revisions. GitHub dependency outcomes
// below remain the authority for the latest job status; an older receipt cannot
// turn a failed or incomplete rerun green.
const sourceIdentityKeys = identityKeys.filter((key) => key !== 'attempt')

function isSameRunEvidence(producer, current) {
  if (!sourceIdentityKeys.every((key) => producer?.[key] === current[key])) {
    return false
  }

  if (current.run === 'local') {
    return current.attempt === 'local' && producer.attempt === 'local'
  }

  const positiveAttempt = (value) =>
    typeof value === 'string' &&
    /^[1-9][0-9]*$/.test(value) &&
    Number.isSafeInteger(Number(value))

  return (
    positiveAttempt(producer.attempt) &&
    positiveAttempt(current.attempt) &&
    Number(producer.attempt) <= Number(current.attempt)
  )
}

const e2eSuiteNames = ['collaboration', 'functional', 'render-contracts']

const hash = (value) => createHash('sha256').update(value).digest('hex')

function classify(observations, reportValid) {
  if (
    observations.some((o) =>
      o.results?.some((s) => ['failed', 'timedOut'].includes(s))
    )
  ) {
    return 'failed'
  }

  if (!reportValid || observations.length !== 1) {
    return 'unverified'
  }

  const o = observations[0]

  return o.project === 'chromium' &&
    o.expected === 'passed' &&
    o.results.length === 1 &&
    o.results[0] === 'passed'
    ? 'passed'
    : 'unverified'
}

function collect(report, producer, identity) {
  if (!['design', 'collaboration'].includes(producer)) {
    throw new Error('Unknown workflow producer')
  }

  const specs = []
  const observed = new Map()

  function walk(suites, parents = []) {
    if (!Array.isArray(suites)) {
      return
    }

    for (const suite of suites) {
      if (!suite || typeof suite !== 'object') {
        continue
      }

      if (Array.isArray(suite.specs)) {
        specs.push(...suite.specs)
      }

      const titles = suite.title ? [...parents, suite.title] : parents

      if (producer === 'design' && Array.isArray(suite.specs)) {
        for (const spec of suite.specs) {
          if (typeof spec?.file !== 'string') {
            continue
          }

          const file = relativeFile(spec.file, 'apps/asyra-design')
          const keys = observed.get(file) ?? []

          if (Array.isArray(spec.tests)) {
            for (const t of spec.tests) {
              if (
                t?.expectedStatus === 'passed' &&
                t.results?.length === 1 &&
                t.results[0]?.status === 'passed'
              ) {
                keys.push(
                  [t.projectName, ...titles.slice(1), spec.title].join(' ')
                )
              }
            }
          }

          observed.set(file, keys)
        }
      }

      walk(suite.suites, titles)
    }
  }

  walk(report?.suites)
  const reportValid = Boolean(
    report &&
    Array.isArray(report.suites) &&
    Array.isArray(report.errors) &&
    report.errors.length === 0
  )
  const cases = inventory
    .filter((c) => c.producer === producer)
    .map((c) => {
      const observations = specs
        .filter(
          (s) =>
            s &&
            [c.file, 'e2e/' + c.file].includes(s.file) &&
            s.title === c.title
        )
        .flatMap((s) => (Array.isArray(s.tests) ? s.tests : []))
        .map((t) => ({
          project: t.projectName === 'chromium' ? 'chromium' : 'unknown',
          expected: t.expectedStatus === 'passed' ? 'passed' : 'unknown',
          results: Array.isArray(t.results)
            ? t.results
                .map((r) =>
                  [
                    'passed',
                    'failed',
                    'timedOut',
                    'skipped',
                    'interrupted'
                  ].includes(r?.status)
                    ? r.status
                    : 'unknown'
                )
                .slice(0, 20)
            : []
        }))
        .slice(0, 20)

      return {
        id: c.id,
        status: classify(observations, reportValid),
        observations
      }
    })

  return {
    version: 1,
    producer,
    identity: Object.fromEntries(identityKeys.map((k) => [k, identity[k]])),
    reportDigest: hash(JSON.stringify(report ?? null)),
    reportValid,
    ...(producer === 'design'
      ? {
          observedFiles: [...observed.keys()].sort(),
          passedCases: Object.fromEntries(
            [...observed].map(([file, keys]) => [
              file,
              hash(JSON.stringify(keys.sort()))
            ])
          )
        }
      : {}),
    cases
  }
}

module.exports = {
  identityKeys,
  isSameRunEvidence,
  e2eSuiteNames,
  hash,
  classify,
  collect,
  inventory
}
