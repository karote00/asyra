/* eslint-disable @typescript-eslint/no-require-imports -- Used in the sparse, install-free collector. */
const path = require('node:path')
const { repositoryScriptGroups } = require('../ci-relationships.json')
/* eslint-enable @typescript-eslint/no-require-imports */

const routingFiles = [
  'scripts/__tests__/routing-acceptance.test.mjs',
  'scripts/__tests__/validation-inventory.test.mjs'
]

function requireRoutingFiles() {
  const files = repositoryScriptGroups.routingAcceptance.tests

  if (
    files.length !== routingFiles.length ||
    !routingFiles.every((file) => files.includes(file))
  ) {
    throw new Error('Incomplete routing acceptance registration')
  }

  return [...files]
}

function routingRequired(changes) {
  return changes?.some(
    (file) =>
      /^scripts\/(?:ci\/|ci-[^/]+\.mjs$|ci-relationships\.json$|git-hooks\/|local-validation[^/]*\.mjs$)/.test(
        file
      ) ||
      repositoryScriptGroups.routingAcceptance.patterns.some((pattern) =>
        path.matchesGlob(file, pattern)
      )
  )
}

// The committed list is independent of runtime discovery. Replacing a missing
// case with a different green assertion in the same dimension is not evidence.
const requiredCases = Object.freeze([
  '1. Completeness - reconcile the inventory and replay every validation input',
  '1. Completeness - routing changes run the same acceptance files once each',
  '1. Completeness - the hosted collector rejects a missing routing file even with green sibling tests',
  '1. Completeness - unrelated successful checks cannot stand in for a missing test',
  '2. Necessity - route each project area and isolate ignore files from real configs',
  '2. Necessity - metadata, browser inputs and focused changes cannot broaden ordinary tests',
  '3. Required coverage - an explicit local preview exercises each changed discovery runner',
  '4. Isolation - PR and local source plans exclude browser work while schedule owners remain active',
  '4. Isolation - inherited guards reject computed reads before opening even an absent spec',
  '4. Isolation - ordinary lint excludes all browser sources and still checks ordinary tests',
  '4. Isolation - resolve the ordinary TypeScript project instead of matching script names',
  '4. Isolation - runtime rejects computed package loads before evaluating any module body',
  '5. Recursion - child process aliases and implicit whole-suite discovery must be rejected',
  '5. Recursion - ordinary test helpers cannot read browser source as data',
  '6. Composition - mixed edits retain exact owner selections in either order',
  '7. Freshness - discovery keys track the selected adapter and its shared entry',
  '7. Freshness - independent changes keep evidence and a changed dependency invalidates its consumer',
  '7. Freshness - runner-only changes invalidate only the consuming local commands',
  '8. Failure handling - a failed check or a moving candidate cannot complete delivery',
  '8. Failure handling - a push must carry the reviewed branch tip and no second update',
  '8. Failure handling - every required routing dimension must complete',
  '8. Failure handling - reject empty, partial, duplicate and expanded selections and propagate failure',
  '8. Failure handling - routing files alone cannot substitute for executed named cases',
  '9. Work counts - parser and planner share a bound Git diff and reject mismatched revisions',
  '9. Work counts - one admitted impact serves every worker and the collector',
  '9. Work counts - one producer per prerequisite and one invocation per requested file',
  '9. Work counts - overlapping local builds execute each task once and reject false summaries',
  '10. Cross-push reuse - only independent successful owners leave the worker matrix',
  '10. Cross-push reuse - an incremental receipt proves the changed tests and retains required routing',
  '10. Cross-push reuse - every worker restores only its precise installation before invoking Yarn',
  '10. Cross-push reuse - installation inputs and archive bytes must match before extraction',
  '10. Cross-push reuse - project checks consume exact file and directory deltas after a broad push',
  '10. Cross-push reuse - test groups narrow independently without running the cumulative command',
  '10. Cross-push reuse - every ordinary workspace isolates its own changed test and rejects stale history',
  '10. Cross-push reuse - the collector rejects extra missing and mismatched delta work',
  '10. Cross-push reuse - an isolated direct test can use the verified checkout and compiled owner',
  '10. Cross-push reuse - registered repository contracts in app and tool directories do not restart products',
  '10. Cross-push reuse - a reviewed test edit runs only its owner and inherits complete routing evidence',
  '10. Cross-push reuse - changed test membership and incomplete source review cannot inherit a body check',
  '10. Cross-push reuse - scoped admission checks syntax deadlines and indirect calls on the same source',
  '10. Cross-push reuse - Git membership and mode changes cannot claim a content edit',
  '10. Cross-push reuse - scope follows only reviewed changed roots under the same authenticated graph',
  '10. Cross-push reuse - every registered test retains only its direct consumers',
  '10. Cross-push reuse - repository summaries must match requested files in both directions',
  '10. Cross-push reuse - reviewed source and documentation edits keep only actual consumers',
  '10. Cross-push reuse - file checks preserve hosting handoff timing and syntax contracts',
  '10. Cross-push reuse - fallback decisions reject unrelated identities even for inert paths',
  '10. Cross-push reuse - nested fixtures select the registered parent and supervisors expire their own workspace',
  '10. Cross-push reuse - reverting a checked file narrows the receipt without replaying untouched files',
  '10. Cross-push reuse - a reverted test cannot replace a remaining group or mask a sibling edit',
  '10. Cross-push reuse - a shared checkout must execute exactly the admitted commands and prove every result'
])

function verifyRoutingCases(cases) {
  if (!Array.isArray(cases)) {
    throw new Error('Missing routing acceptance cases')
  }

  const names = new Set(cases)

  if (
    names.size !== cases.length ||
    names.size !== requiredCases.length ||
    requiredCases.some((name) => !names.has(name))
  ) {
    throw new Error('Missing, duplicate or unexpected routing acceptance case')
  }

  const counts = Array(10).fill(0)

  for (const name of names) {
    const match = /^(10|[1-9])\. .+/.exec(name)

    if (!match) {
      throw new Error('Invalid routing dimension')
    }

    counts[Number(match[1]) - 1]++
  }

  if (counts.includes(0)) {
    throw new Error('Missing routing dimension')
  }

  return counts
}

function validRoutingReceipt(files, cases) {
  if (!files.includes(routingFiles[0])) {
    return cases === undefined
  }

  try {
    verifyRoutingCases(cases)

    return true
  } catch {
    return false
  }
}

module.exports = {
  requiredCases,
  validRoutingReceipt,
  requireRoutingFiles,
  routingFiles,
  routingRequired,
  verifyRoutingCases
}
