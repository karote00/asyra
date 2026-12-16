import {
  readWorkspaceManifests,
  readCreateAppManifests,
  classifyChanges
} from '../ci-scope.mjs'
import { identity, checkResultsFor } from './workflow-fixtures.cjs'
import { planRevision } from '../ci/revision-impact.cjs'
import { workspaceProof } from '../ci/workspace-reuse.cjs'
import { digestSelection } from '../ci/validation-parity.cjs'

const manifests = readWorkspaceManifests(process.cwd())

const cli = readCreateAppManifests(process.cwd())

const plan = (paths) => ({
  ...classifyChanges(paths, manifests, manifests, cli, cli),
  identity,
  version: 2
})

const before = { ...identity, run: '101', head: '1'.repeat(40) }
const environment = 'a'.repeat(64)
const supervisor =
  'apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs'
const design = 'apps/asyra-design/__tests__/test-entrypoints.test.mjs'
const utils = 'packages/utils/src/__tests__/number.test.ts'
const sim = 'apps/asyra-sim/src/init/__tests__/app-environment.test.ts'
const field = 'apps/asyra-fieldscope/src/domain/__tests__/crop-detail.test.ts'
const all = [
  supervisor,
  'scripts/__tests__/source-audits.cjs',
  'scripts/ci/cadence-inventory.mjs',
  'scripts/ci/check-reuse.cjs',
  'eslint.config.js',
  'scripts/deps-validate.js',
  'apps/asyra-design/vite.config.ts',
  design,
  sim,
  utils,
  field,
  sim.replace('app-environment', 'bootstrap'),
  utils.replace('number', 'setter'),
  field.replace('crop-detail', 'crop-layout')
]

function fixture(changes, paths = all, previous = paths) {
  const scope = plan(paths)

  scope.testReview = {
    environment: environment,
    identity,
    relationshipMapDigest: scope.relationshipMapDigest,
    files: changes
  }
  const old = plan(previous)
  const contracts = old.executionPlan.checks
  const checks = checkResultsFor(old).checks

  for (const c of Object.values(checks)) {
    c.environment = environment
  }

  const rows = old.workspaceMatrix
  const history = {
    changes,
    modified: changes,
    identity: before,
    environment,
    checks,
    contracts,
    guards: { dependencyValidation: { status: 'success', environment } },
    selection: Object.fromEntries(
      [...Object.entries(contracts), ...rows.map((w) => [w.directory, w])].map(
        ([key, c]) => [key, digestSelection(c)]
      )
    ),
    workspaces: workspaceProof(
      { ...old, identity: before },
      rows.map((w) => ({ workspace: w.name, environment, status: 'success' })),
      null,
      environment
    )
  }

  const run = (override = {}) =>
    planRevision(
      scope,
      { ...history, ...override },
      undefined,
      plan(changes).relationshipMap
    )

  return { scope, history, run }
}

export {
  fixture,
  plan,
  before,
  environment,
  manifests,
  supervisor,
  design,
  sim,
  field,
  utils,
  all
}
