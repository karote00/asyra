// Shared by the scheduler, worker command adapters and the result collector.
// This file must also work in the aggregate's sparse scripts-only checkout.
/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS collector */
const { browserCadence } = require('../ci-relationships.json')
const { browserChecks } = require('./test-cadence.json')
/* eslint-enable @typescript-eslint/no-require-imports */

const browserConsumers = new Set(browserChecks.consumerWorkspaces)
const browserTests = new Set(Object.keys(browserCadence.discovery))
const { discoveryEntry, discoveryRunners } = browserCadence

function discoveryRunner(file) {
  const matches = Object.values(discoveryRunners).filter((r) =>
    file.endsWith(r.suffix)
  )

  if (matches.length !== 1) {
    throw new Error('Missing or ambiguous browser runner - ' + file)
  }

  return matches[0]
}

// SDK location does not determine whether a package requires a browser.
function workspaceTestTask(directory) {
  return browserConsumers.has(directory) ? 'test:e2e:consumer' : 'test:ci'
}

const empty = (values) => Array.isArray(values) && values.length === 0

const absent = (selection) =>
  selection?.mode === 'not-selected' && empty(selection.inputs)

function validPullRequestPlan(plan) {
  return plan?.cadence === 'change' && !plan.localOnly && sourceChecksOnly(plan)
}

function sourceChecksOnly(plan) {
  const checks = plan?.checks
  const e2e = checks?.e2e
  const scripts = checks?.repositoryScripts

  return (
    empty(checks?.productionArtifacts?.apps) &&
    checks.productionArtifacts.bim === 'not-selected' &&
    empty(e2e?.selected) &&
    (e2e.discovery === undefined || empty(e2e.discovery)) &&
    empty(e2e.workspaces) &&
    e2e.functionalMode === 'not-selected' &&
    empty(e2e.functionalFiles) &&
    empty(e2e.functionalCases) &&
    empty(e2e.bimBrowser?.files) &&
    empty(e2e.bimBrowser.shards) &&
    empty(e2e.bimLandmarks) &&
    empty(e2e.bimHardware) &&
    ((plan.cadence === 'full' &&
      scripts?.mode === 'full' &&
      scripts.tests === undefined) ||
      (scripts?.mode === 'not-selected' && scripts.tests === undefined) ||
      (scripts?.mode === 'files' &&
        Array.isArray(scripts.tests) &&
        scripts.tests.every((file) => !browserTests.has(file)))) &&
    Array.isArray(checks.workspaces) &&
    checks.workspaces.every(
      (w) =>
        absent(w?.e2e) &&
        (!browserConsumers.has(w.directory) || absent(w.tests))
    )
  )
}

function requireHostedPlan(plan) {
  if (
    plan?.localOnly ||
    (plan?.cadence === 'change' && !validPullRequestPlan(plan))
  ) {
    throw new Error(
      'A pull request cannot execute a local or browser validation plan'
    )
  }
}

module.exports = {
  workspaceTestTask,
  discoveryEntry,
  discoveryRunners,
  discoveryRunner,
  browserConsumers,
  browserTests,
  validPullRequestPlan,
  sourceChecksOnly,
  requireHostedPlan
}
