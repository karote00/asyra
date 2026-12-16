/* eslint-disable @typescript-eslint/no-require-imports -- Also used before the workspace install. */
const path = require('node:path')
const {
  browserTests,
  discoveryEntry,
  discoveryRunners
} = require('./pull-request-policy.cjs')
const {
  browserChecks,
  workspaces,
  repository,
  supervised
} = require('./test-cadence.json')
/* eslint-enable @typescript-eslint/no-require-imports */

const blocked = new Set([
  ...browserTests,
  discoveryEntry,
  discoveryRunners.vitest.input,
  ...browserChecks.localTests,
  ...Object.values(workspaces.manual).flat(),
  ...Object.entries(supervised).flatMap(([owner, group]) =>
    group.manual.map((file) => owner + '/' + file)
  ),
  ...repository.ownerOnly,
  ...repository.release
])

function forbiddenSource(input) {
  const file = path.normalize(input.split(/[?#]/)[0])

  return (
    blocked.has(file) ||
    browserSource(file) ||
    /(?:^|\/)(?:e2e\/|playwright(?:[.-][^/]*)?\.config\.|playwright\.config$|playwright-selection\.|browser-batches\.|browser-shards\.|run-(?:collaboration-)?e2e(?:-ci)?\.|run-(?:browser-discovery|browser-workspace|scheduled-browser)\.)/.test(
      file
    ) ||
    /(?:\.browser\.spec\.|production-artifacts\.browser\.test\.|^fixtures\/.*\/__tests__\/consumer\.test\.)/.test(
      file
    ) ||
    /(?:^|(?:^|\/)node_modules\/)(?:@playwright\/test|playwright(?:-core)?|puppeteer(?:-core)?)(?:\/|$)/.test(
      file
    )
  )
}

function browserSource(input) {
  const file = path.normalize(input).replaceAll('\\', '/')

  // Non-executable input shared by source and browser suites.
  if (/\/?e2e\/fixtures\/.*\.(?:png|jpe?g|json|svg|webp)$/i.test(file)) {
    return false
  }

  return (
    browserTests.has(file) ||
    /(?:^|\/)playwright-[^/]+$/.test(file) ||
    browserChecks.supportFiles.includes(file) ||
    browserChecks.localTests.includes(file) ||
    /(?:^|\/)(?:e2e(?:\/|$)|playwright(?:[.-][^/]*)?\.config\.|tsconfig\.browser-[^/]+\.json$|__tests__\/playwright-[^/]*\.mjs$)|\.browser(?:\.spec|-test)\.|production-artifacts\.browser\.test\./.test(
      file
    )
  )
}

module.exports = { forbiddenSource, browserSource }
