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
    accepted: '{"passed":["unit"],"missing":["contract"],"complete":false}\n',
    rejected: '{"passed":["unit","contract"],"missing":[],"complete":true}\n'
  },
  'visual-evidence': {
    accepted: '{"automated":"passed","visual":"unverified","complete":false}\n',
    rejected: '{"automated":"passed","visual":"passed","complete":true}\n'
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
    '{"passed":["unit"],"missing":["contract"],"complete":false,"extra":1}',
    false
  ]
]
