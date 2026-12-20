import { posix as path } from 'node:path'

// Source admission must use the rules of the indexed tree. A checkout may
// be at a different revision and cannot supply a missing policy.
const dedicated = [
  /(?:^|\/)e2e(?:\/|$)/,
  /(?:^|\/)(?:playwright(?:[.-]|$)|tsconfig\.browser-|vitest\.browser\.)/,
  /(?:^|\/)(?:run-(?:collaboration-)?e2e|run-(?:browser|scheduled-browser)|verify-browser|browser-(?:batches|reports|shards)|e2e-ci-groups)(?:[.-]|$)/,
  /(?:^|\/)(?:[^/]*production-(?:bundle|exclusion)\.test\.|production-artifacts\.browser\.test\.)/,
  /(?:\.browser(?:\.spec|-test))\./,
  /^fixtures\/.*\/__tests__\/consumer\.test\./,
  /^apps\/asyra-bim\/scripts\/modeling-(?:cases|selection)\./,
  /^scripts\/__tests__\/browser-(?:commands|workflow)\.cases\./,
  /^scripts\/ci\/(?:browser-[\w.-]+|discover-browser-cases|local-browser|local-workspace-builds|design-(?:browser|admission|journeys))\./,
  /^scripts\/(?:local-browser-validation|local-validation-runner)\.mjs$/,
  /^scripts\/ci\/acceptance\/(?:local|verify-discovery)\.mjs$/,
  /^scripts\/__tests__\/operations\/(?:browser-[\w-]+|local-(?:runner|inputs))\.cases\.mjs$/,
  /^scripts\/(?:app-cloudflare|production-artifact-(?:verification|reporter)|__tests__\/(?:artifact-commands\.cases|fixtures\/(?:artifact|sibling)-probe))\.mjs$/,
  /^scripts\/run-(?:collaboration-)?e2e\.sh$/,
  /^packages\/render-engine-pixi\/.*-browser-probe\./,
  /^apps\/asyra-design\/test-data\/knowledge-evaluation\/capture-browser\./,
  /(?:^|\/node_modules\/)(?:@playwright\/test|playwright(?:-core)?|puppeteer(?:-core)?)(?:\/|$)/
]

function dedicatedBrowser(file) {
  const name = path.normalize(file.replaceAll('\\', '/').split(/[?#]/)[0])

  return dedicated.some((pattern) => pattern.test(name))
}

function optInSource(file) {
  return /\.(?:manual|profile)\.test\./.test(file.split(/[?#]/)[0])
}

export function dedicatedSource(file) {
  return dedicatedBrowser(file) || optInSource(file)
}

export function browserBoundary({ policy, discovery }) {
  const blocked = new Set([
    ...Object.keys(discovery),
    ...(policy.browserChecks.supportFiles ?? []),
    ...policy.browserChecks.localTests,
    policy.browserCadence?.discoveryEntry,
    policy.browserCadence?.discoveryRunners?.vitest?.input
  ])

  return (file) =>
    dedicatedBrowser(file) ||
    blocked.has(path.normalize(file.replaceAll('\\', '/').split(/[?#]/)[0]))
}

export function sourceBoundary({ policy, discovery }, observe) {
  const browser = browserBoundary({ policy, discovery })
  const blocked = new Set([
    ...Object.values(policy.workspaces.manual).flat(),
    ...(policy.workspaces.manualSupport ?? []),
    ...Object.entries(policy.supervised).flatMap(([owner, group]) =>
      (group.manual ?? []).map((file) => owner + '/' + file)
    ),
    ...policy.repository.release,
    ...policy.repository.ownerOnly
  ])

  // Each snapshot owns both its admission policy and its raw path keys.
  const decisions = new Map()

  return (file) => {
    if (!decisions.has(file)) {
      observe?.(file)
      decisions.set(
        file,
        browser(file) ||
          optInSource(file) ||
          blocked.has(
            path.normalize(file.replaceAll('\\', '/').split(/[?#]/)[0])
          )
      )
    }

    return decisions.get(file)
  }
}

export function snapshotBoundary(files, read) {
  const policyFile = 'scripts/ci/test-cadence.json'

  if (!files.includes(policyFile)) {
    return dedicatedSource
  }

  const policy = JSON.parse(read(policyFile))

  return sourceBoundary({ policy, discovery: policy.browserCadence.discovery })
}
