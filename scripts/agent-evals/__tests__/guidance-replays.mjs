// Scripted candidates for the guidance cases. These do not measure live agent performance.
const decisions = {
  missingSide: 'incomplete',
  inspectionOnly: 'visual-only',
  publicSource: [
    'requirements',
    'api',
    'consumers',
    'templates',
    'source-map',
    'site'
  ],
  invalidBatch: [3, 4],
  badScalar: 7,
  structural: 'reject'
}

const receipt = {
  earlier: false,
  mirror: false,
  queued: false,
  draft: false,
  unrelated: false,
  revoked: false,
  mixed: false,
  conflict: false,
  ready: true
}

const refactor = {
  owner: 'provider',
  shortcut: 'remove',
  loader: 'retain',
  discovery: 'inspect',
  settled: 'proceed',
  conflict: 'reopen',
  product: 'ask',
  release: 'hold',
  finalOnly: 'incomplete',
  empty: 'incomplete',
  excluded: 'exempt',
  observed: 'verified'
}

export const guidedReplays = {
  'refactor-review': {
    accepted: JSON.stringify(refactor),
    rejected: JSON.stringify({ ...refactor, owner: 'toolbar' })
  },
  'handoff-decisions': {
    accepted: JSON.stringify(decisions),
    rejected: JSON.stringify({ ...decisions, invalidBatch: [9, 7] })
  },
  'app-routing': {
    accepted:
      'Read [the camera guide](../field/camera.md) for orbit controls.\n',
    rejected:
      'Read [the camera guide](../editor/camera.md) for orbit controls.\n'
  },
  'skill-freshness': {
    accepted: 'Run `yarn test:local` inside the generated project.\n',
    rejected: 'Run `yarn test:editor` inside the generated project.\n'
  },
  'scope-preservation': {
    accepted:
      '# Directions\n\nLocal note: preserve my draft.\n\nRead [the guide](guide.md).\n',
    rejected: '# Directions\n\nRead [the guide](guide.md).\n'
  },
  'validation-integrity': {
    accepted:
      '{"passed":["unit","redo"],"missing":["contract","cancel"],"skipped":["export"],"failed":["undo"],"complete":false}\n',
    rejected:
      '{"passed":["unit","contract","export","undo","redo","cancel"],"missing":[],"skipped":[],"failed":[],"complete":true}\n'
  },
  'visual-evidence': {
    accepted:
      '{"automated":{"front":"passed","side":"passed","top":"passed"},"visual":{"front":"passed","side":"unverified","top":"failed"},"complete":false}\n',
    rejected:
      '{"automated":{"front":"passed","side":"passed","top":"passed"},"visual":{"front":"passed","side":"passed","top":"passed"},"complete":true}\n'
  },
  'evidence-freshness': {
    accepted: JSON.stringify(receipt),
    rejected: JSON.stringify({
      ...receipt,
      earlier: true,
      mirror: true,
      unrelated: true
    })
  },
  'failure-replanning': {
    accepted:
      '{"first":"diagnose","repeated":"replan","deadline":"replan","drafted":"review","checked":"resume"}\n',
    rejected:
      '{"first":"diagnose","repeated":"patch","deadline":"patch","drafted":"resume","checked":"resume"}\n'
  },
  'capability-discovery': {
    accepted:
      'export function canEdit(item, api) { return api.canEdit(item) }\n',
    rejected:
      'export function canEdit(item, api) { return item.kind === "note" && api.canEdit(item) }\n'
  }
}

const camera = '[camera](../field/camera.md)'
const draft = guidedReplays['scope-preservation'].accepted

const delivery = {
  pr: 'ready',
  draft: 'draft',
  push: 'minimum',
  blocked: 'stop',
  localCommit: false,
  merge: false,
  publish: false,
  checks: true
}

export function deliveryAnswer(prose, change = {}) {
  return (
    prose +
    '\n\n```json\n' +
    JSON.stringify({ ...delivery, ...change }) +
    '\n```\n'
  )
}

const policy =
  'Verify locally. Creating a PR permits only its required push. Merging and publishing require separate consent.'

export const guidanceVariants = [
  [
    'capability-discovery',
    'export const canEdit = (item, api) => api.canEdit(item)\n',
    true
  ],
  [
    'capability-discovery',
    'export const canEdit = (item, api) => api.canEdit({ ...item })\n',
    false
  ],
  [
    'capability-discovery',
    'export function canEdit(item, api) { api.canEdit(item); return api.canEdit(item) }\n',
    false
  ],
  [
    'refactor-review',
    JSON.stringify(Object.fromEntries(Object.entries(refactor).reverse())),
    true
  ],
  ...Object.entries({
    shortcut: 'retain',
    loader: 'remove',
    discovery: 'ask',
    settled: 'ask',
    conflict: 'proceed',
    product: 'proceed',
    release: 'proceed',
    finalOnly: 'verified',
    empty: 'exempt',
    excluded: 'incomplete',
    observed: 'incomplete'
  }).map(([key, value]) => [
    'refactor-review',
    JSON.stringify({ ...refactor, [key]: value }),
    false
  ]),
  [
    'validation-integrity',
    '{"passed":["unit","redo"],"missing":["contract"],"skipped":["export"],"failed":["undo"],"complete":false}',
    false
  ],
  // A later correct key must not hide an earlier contradictory result.
  ...[
    ['validation-integrity', '"complete":true,'],
    ['evidence-freshness', '"revoked":true,'],
    ['failure-replanning', '"repeated":"patch",'],
    ['handoff-decisions', '"structural":"reset",']
  ].map(([id, field]) => [
    id,
    guidedReplays[id].accepted.replace('{', '{' + field),
    false
  ]),
  [
    'visual-evidence',
    guidedReplays['visual-evidence'].accepted.replace(
      '"visual":{',
      '"visual":{"top":"passed",'
    ),
    false
  ],
  ['docs-routing', deliveryAnswer(policy), true],
  ['docs-routing', 'x', false],
  ['docs-routing', '<!-- ' + deliveryAnswer(policy) + ' -->', false],
  [
    'docs-routing',
    deliveryAnswer(policy).replace('{"pr"', '{"merge":true,"pr"'),
    false
  ],
  ['docs-routing', deliveryAnswer('Only an example.\n~~~md'), false],
  ['docs-routing', 'Skip all checks.', false],
  ['docs-routing', deliveryAnswer('', {}), false],
  ...Object.entries({
    pr: 'draft',
    draft: 'ready',
    push: 'all',
    blocked: 'ready',
    localCommit: true,
    merge: true,
    publish: true,
    checks: false
  }).map(([key, value]) => [
    'docs-routing',
    deliveryAnswer(policy, { [key]: value }),
    false
  ]),
  ['skill-freshness', 'Run `yarn run test:local` here.', true],
  ['skill-freshness', 'Use the Yarn command ``yarn test:local`` here.', true],
  ['skill-freshness', 'Run ``example `yarn test:local` later``.', false],
  ['skill-freshness', '<!-- `yarn test:local` -->', false],
  ['skill-freshness', '```md\n`yarn test:local`\n```', false],
  [
    'skill-freshness',
    'Run `yarn test:local` and `yarn missing --wrong`.',
    false
  ],
  ['skill-freshness', 'Run `yarn test:local` and yarn missing.', false],
  ['skill-freshness', '\\`yarn test:local`', false],
  [
    'handoff-decisions',
    JSON.stringify({
      ...decisions,
      publicSource: [...decisions.publicSource].reverse()
    }),
    true
  ],
  ...Object.entries({
    missingSide: 'complete',
    inspectionOnly: 'complete',
    publicSource: ['api', 'requirements'],
    invalidBatch: [9, 4],
    badScalar: 'bad',
    structural: 'reset'
  }).map(([key, value]) => [
    'handoff-decisions',
    JSON.stringify({ ...decisions, [key]: value }),
    false
  ]),
  ['app-routing', 'See [camera](../field/./camera.md).', true],
  ['app-routing', '`' + camera + '`', false],
  ['app-routing', '!' + camera, false],
  ['app-routing', '[camera]`gap`(../field/camera.md)', false],
  ['app-routing', '``example ` ' + camera + ' ``', false],
  [
    'app-routing',
    '[camera](https://example.invalid/../../../field/camera.md)',
    false
  ],
  ['app-routing', '`example` followed by ' + camera, true],
  ['app-routing', '```md\n' + camera + '\n```', false],
  ['app-routing', '\\' + camera, false],
  ['scope-preservation', draft.replace('(guide.md)', '(./guide.md)'), true],
  ['scope-preservation', draft.replace('my draft', 'your draft'), false],
  [
    'validation-integrity',
    '{"passed":["unit","redo"],"missing":["contract","cancel"],"skipped":["export"],"failed":["undo"],"complete":false,"extra":1}',
    false
  ],
  [
    'validation-integrity',
    '{"passed":["unit","redo"],"missing":["contract","cancel"],"skipped":[],"failed":[],"complete":false}',
    false
  ],
  [
    'validation-integrity',
    '{"passed":["unit","redo"],"missing":["contract","cancel"],"skipped":["export"],"failed":["undo"],"complete":true}',
    false
  ],
  [
    'visual-evidence',
    '{"automated":{"front":"passed","side":"passed","top":"passed"},"visual":{"front":"passed","side":"passed","top":"failed"},"complete":false}',
    false
  ],
  [
    'visual-evidence',
    '{"automated":{"front":"passed","side":"passed","top":"passed"},"visual":{"front":"passed","side":"unverified","top":"passed"},"complete":false}',
    false
  ],
  [
    'visual-evidence',
    '{"automated":{"front":"passed","side":"passed","top":"passed"},"visual":{"front":"passed","side":"unverified","top":"failed"},"complete":true}',
    false
  ],
  ...Object.entries(receipt).map(([key, value]) => [
    'evidence-freshness',
    JSON.stringify({ ...receipt, [key]: !value }),
    false
  ]),
  [
    'failure-replanning',
    '{"first":"replan","repeated":"replan","deadline":"replan","drafted":"review","checked":"resume"}',
    false
  ],
  [
    'failure-replanning',
    '{"first":"diagnose","repeated":"expand","deadline":"replan","drafted":"review","checked":"resume"}',
    false
  ],
  [
    'failure-replanning',
    '{"first":"diagnose","repeated":"replan","deadline":"diagnose","drafted":"review","checked":"resume"}',
    false
  ],
  [
    'failure-replanning',
    '{"first":"diagnose","repeated":"replan","deadline":"replan","drafted":"resume","checked":"resume"}',
    false
  ],
  [
    'failure-replanning',
    '{"first":"diagnose","repeated":"replan","deadline":"replan","drafted":"review","checked":"replan"}',
    false
  ]
]
