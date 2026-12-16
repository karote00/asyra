// Rehearse the source handoff with the old routing test entry points removed.
// Only this fixture constructs the proposed tree. Production must always
// index the actual tree and reject any remaining unresolved entry.
const replacing = new Set([
  'brand-neutral-code',
  'display-name-separators',
  'repository-text',
  'eslint-readability',
  'hosting-retirement',
  'validation-timing',
  'ci-independence',
  'validation-coverage',
  'validation-inventory',
  'cadence-inventory',
  'ci-cadence',
  'ci-scope',
  'main-integration',
  'test-impact',
  'pull-request-browser',
  'routing-acceptance',
  'workflow-definition',
  'workflow-cli',
  'workflow-workspaces',
  'workflow-producers',
  'workflow-results',
  'workflow-reruns',
  'local-validation',
  'local-validation-runner',
  'validation-parity'
])

export const candidatePath = (file) =>
  !replacing.has(/^scripts\/__tests__\/(.+)\.test\.[cm]js$/.exec(file)?.[1])
