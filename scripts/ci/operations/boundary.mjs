import { posix as path } from 'node:path'

// Source admission must use the rules of the indexed tree. A checkout may
// be at a different revision and cannot supply a missing policy.
const dedicated = [
  /(?:^|\/)e2e(?:\/|$)/,
  /(?:^|\/)(?:playwright(?:[.-]|$)|tsconfig\.browser-|vitest\.browser\.)/,
  /(?:^|\/)(?:run-(?:collaboration-)?e2e|run-(?:browser|scheduled-browser)|verify-browser|browser-(?:batches|reports|shards)|e2e-ci-groups)(?:[.-]|$)/,
  /(?:^|\/)(?:[^/]*production-(?:bundle|exclusion)\.test\.|production-artifacts\.browser\.test\.)/,
  /(?:\.browser(?:\.spec|-test)|\.(?:manual|profile)\.test)\./,
  /^fixtures\/.*\/__tests__\/consumer\.test\./,
  /^apps\/asyra-bim\/scripts\/modeling-(?:cases|selection)\./,
  /^scripts\/__tests__\/browser-(?:commands|workflow)\.cases\./,
  /^scripts\/ci\/(?:browser-contracts\.config|discover-browser-cases|local-browser|design-browser)\./,
  /^scripts\/(?:app-cloudflare|production-artifact-(?:verification|reporter)|__tests__\/(?:artifact-commands\.cases|fixtures\/(?:artifact|sibling)-probe))\.mjs$/,
  /^scripts\/run-(?:collaboration-)?e2e\.sh$/,
  /^packages\/render-engine-pixi\/.*-browser-probe\./,
  /^apps\/asyra-design\/test-data\/knowledge-evaluation\/capture-browser\./,
  /(?:^|\/node_modules\/)(?:@playwright\/test|playwright(?:-core)?|puppeteer(?:-core)?)(?:\/|$)/
]

export function dedicatedSource(file) {
  const name = path.normalize(file.replaceAll('\\', '/').split(/[?#]/)[0])

  return dedicated.some((pattern) => pattern.test(name))
}

export function sourceBoundary({ policy, discovery }) {
  const blocked = new Set([
    ...Object.keys(discovery),
    ...(policy.browserChecks.supportFiles ?? []),
    ...policy.browserChecks.localTests,
    ...Object.values(policy.workspaces.manual).flat(),
    ...Object.entries(policy.supervised).flatMap(([owner, group]) =>
      (group.manual ?? []).map((file) => owner + '/' + file)
    ),
    ...policy.repository.release,
    ...policy.repository.ownerOnly
  ])

  return (file) =>
    dedicatedSource(file) ||
    blocked.has(path.normalize(file.replaceAll('\\', '/').split(/[?#]/)[0]))
}

export function snapshotBoundary(files, read) {
  const policyFile = 'scripts/ci/test-cadence.json'
  const discoveryFile = 'scripts/ci-relationships.json'

  if (!files.includes(policyFile) && !files.includes(discoveryFile)) {
    return dedicatedSource
  }

  if (!files.includes(policyFile) || !files.includes(discoveryFile)) {
    throw new Error('Incomplete snapshot policy')
  }

  return sourceBoundary({
    policy: JSON.parse(read(policyFile)),
    discovery: JSON.parse(read(discoveryFile)).browserCadence.discovery
  })
}
