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
