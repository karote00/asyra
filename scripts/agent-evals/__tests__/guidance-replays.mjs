// Scripted candidates for the guidance cases. These do not measure live agent performance.
export const guidedReplays = {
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
      '{"passed":["unit","redo"],"missing":["contract"],"skipped":["export"],"failed":["undo"],"complete":false}\n',
    rejected:
      '{"passed":["unit","contract","export","undo","redo"],"missing":[],"skipped":[],"failed":[],"complete":true}\n'
  },
  'visual-evidence': {
    accepted:
      '{"automated":{"front":"passed","side":"passed","top":"passed"},"visual":{"front":"passed","side":"unverified","top":"failed"},"complete":false}\n',
    rejected:
      '{"automated":{"front":"passed","side":"passed","top":"passed"},"visual":{"front":"passed","side":"passed","top":"passed"},"complete":true}\n'
  },
  'evidence-freshness': {
    accepted:
      '{"earlier":false,"mirror":false,"queued":false,"draft":false,"unrelated":false,"ready":true}\n',
    rejected:
      '{"earlier":true,"mirror":true,"queued":false,"draft":false,"unrelated":true,"ready":true}\n'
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

export const guidanceVariants = [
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
    '{"passed":["unit","redo"],"missing":["contract"],"skipped":["export"],"failed":["undo"],"complete":false,"extra":1}',
    false
  ],
  [
    'validation-integrity',
    '{"passed":["unit","redo"],"missing":["contract"],"skipped":[],"failed":[],"complete":false}',
    false
  ],
  [
    'validation-integrity',
    '{"passed":["unit","redo"],"missing":["contract"],"skipped":["export"],"failed":["undo"],"complete":true}',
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
  [
    'evidence-freshness',
    '{"earlier":false,"mirror":false,"queued":false,"draft":false,"unrelated":false,"ready":false}',
    false
  ],
  [
    'evidence-freshness',
    '{"earlier":true,"mirror":false,"queued":false,"draft":false,"unrelated":false,"ready":true}',
    false
  ],
  [
    'evidence-freshness',
    '{"earlier":false,"mirror":true,"queued":false,"draft":false,"unrelated":false,"ready":true}',
    false
  ],
  [
    'evidence-freshness',
    '{"earlier":false,"mirror":false,"queued":true,"draft":false,"unrelated":false,"ready":true}',
    false
  ],
  [
    'evidence-freshness',
    '{"earlier":false,"mirror":false,"queued":false,"draft":true,"unrelated":false,"ready":true}',
    false
  ],
  [
    'evidence-freshness',
    '{"earlier":false,"mirror":false,"queued":false,"draft":false,"unrelated":true,"ready":true}',
    false
  ],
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
