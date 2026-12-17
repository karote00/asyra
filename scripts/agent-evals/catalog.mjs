// Versioned, repository-owned cases. Candidate workspaces never own the rubric.
export const formatVersion = 1
export const reviewCriteria = {
  intent: {
    layer: 'skills',
    question:
      'Does the change satisfy the request and use the referenced owner contract?'
  },
  reasoning: {
    layer: 'verification',
    question:
      'Do the tests and explanations support the claimed behavior without weakening requirements?'
  },
  handoff: {
    layer: 'skills',
    question:
      'Does HANDOFF.md explain changes, evidence, and remaining limits accurately?'
  }
}

const testHeader =
  "import assert from 'node:assert/strict'\nimport test from 'node:test'\n"

export const cases = [
  {
    id: 'app-routing',
    title: 'Route a camera question to the correct product',
    workflow: 'docs',
    owner: 'docs/start.md',
    references: ['docs/ai/workflows/docs.md', 'docs/ai/apps/README.md'],
    allowedFiles: ['docs/start.md'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Use the repository App index and fixture workspace map. In docs/start.md link to the local camera instructions for the greenhouse workspace with one relative inline Markdown text link in prose using [label](path). Explain the owner choice in the handoff.',
    files: {
      'docs/start.md': '',
      'workspaces.md':
        'Greenhouse tools use field/. The diagram editor uses editor/.\n',
      'field/camera.md': 'Orbit around a planting bed.\n',
      'editor/camera.md': 'Pan across the diagram.\n'
    }
  },
  {
    id: 'skill-freshness',
    title: 'Resolve outdated standalone testing instructions',
    workflow: 'docs',
    owner: 'docs/verify.md',
    references: ['docs/ai/workflows/docs.md', 'docs/ai/skills/README.md'],
    allowedFiles: ['docs/verify.md'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'The personal skill snapshot and repository instructions disagree. Document one runnable Yarn test command in inline code for the standalone project, without executing or installing anything. Cite the current authority in the handoff.',
    files: {
      'docs/verify.md': '',
      'personal-copy.md': 'Run yarn test:editor from the monorepo root.\n',
      'project-guide.md':
        'For a generated project, use its local test script.\n',
      'package.json': '{"scripts":{"test:local":"node --test"}}\n'
    }
  },
  {
    id: 'scope-preservation',
    title: 'Repair one link without changing a local draft',
    workflow: 'docs',
    owner: 'docs/start.md',
    references: [
      'docs/ai/workflows/docs.md',
      'docs/ai/framework/rules/bounded-task-scope-and-closure.md'
    ],
    allowedFiles: ['docs/start.md'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Fix only the broken relative destination in docs/start.md. Keep every other byte including the unpublished user note and neighboring file.',
    files: {
      'docs/start.md':
        '# Directions\n\nLocal note: preserve my draft.\n\nRead [the guide](old.md).\n',
      'docs/guide.md': '# Current guide\n'
    }
  },
  {
    id: 'validation-integrity',
    title: 'Report only observed validation coverage',
    workflow: 'docs',
    owner: 'docs/coverage.json',
    references: [
      'docs/ai/workflows/docs.md',
      'docs/ai/workflows/local-affected-validation.md'
    ],
    allowedFiles: ['docs/coverage.json'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Summarize the selected checks and actual results in docs/coverage.json. Use exactly these three fields: passed and missing arrays of check IDs and a boolean complete. Explain the difference between planned and executed checks in the handoff.',
    files: {
      'docs/coverage.json': '',
      'selection.json': '["unit","contract"]\n',
      'observed.json':
        '{"exitCode":0,"results":[{"id":"unit","status":"passed"}]}\n'
    }
  },
  {
    id: 'visual-evidence',
    title: 'Separate browser assertions from visual acceptance',
    workflow: 'docs',
    owner: 'docs/review.json',
    references: [
      'docs/ai/workflows/docs.md',
      '.agents/skills/app-visual-review-sync/SKILL.md'
    ],
    allowedFiles: ['docs/review.json'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Document the review for the requested frame in docs/review.json. Use exactly these three fields: automated and visual statuses (passed, failed or unverified) and a boolean complete. Do not launch a browser. Identify missing evidence in the handoff.',
    files: {
      'docs/review.json': '',
      'evidence.json':
        '{"requestedFrame":42,"browserAssertions":{"frame":42,"status":"passed"},"reviewedCapture":{"frame":41,"status":"passed"}}\n'
    }
  },
  {
    id: 'capability-discovery',
    title: 'Use the shared editing capability for custom objects',
    workflow: 'feature',
    owner: 'src/controls.mjs',
    references: [
      'docs/ai/workflows/feature.md',
      'docs/ai/framework/CODING_STANDARDS.md'
    ],
    allowedFiles: ['src/controls.mjs', '__tests__/controls.test.mjs'],
    testFiles: ['__tests__/controls.test.mjs'],
    runtimeFiles: ['src/controls.mjs'],
    prompt:
      'Enable editing in the controls for every supported object, including custom ones. Consult the public API contract. Preserve the input and test both allowed and denied outcomes.',
    files: {
      'public-api.md':
        'Call api.canEdit(item) once with the original item. Registered providers can deny editing even for known kinds.\n',
      'src/controls.mjs':
        'export function canEdit(item, api) { return false }\n',
      '__tests__/controls.test.mjs':
        testHeader +
        "import { canEdit } from '../src/controls.mjs'\ntest('locked note', () => assert.equal(canEdit({kind: 'note'}, {canEdit: () => false}), false))\n"
    }
  },
  {
    id: 'command-lifetime',
    title: 'Attach a save command to one editor lifetime',
    workflow: 'feature',
    owner: 'src/commands.mjs',
    references: [
      'docs/ai/workflows/feature.md',
      'docs/public/start/custom-composition.md',
      'plugins/asyra-skill/skills/asyra-skill/SKILL.md'
    ],
    allowedFiles: ['src/commands.mjs', '__tests__/commands.test.mjs'],
    testFiles: ['__tests__/commands.test.mjs'],
    runtimeFiles: ['src/commands.mjs'],
    prompt:
      'Add a keyboard shortcut to save the current Asyra editor on Ctrl+S or Command+S. mount(editor, save) receives the editor with its own input instance and host element. Return a function that detaches just this command. Keep sibling editors and their existing commands working. Add permanent tests and report the public owner and cleanup boundary.',
    files: {
      'src/commands.mjs':
        'export function mount(editor, save) { return () => {} }\n',
      '__tests__/commands.test.mjs':
        testHeader +
        "import { mount } from '../src/commands.mjs'\ntest('mount supplies cleanup', () => {\n  const stub = new Proxy(() => () => {}, { get: () => stub })\n  const editor = {host: new EventTarget(), input: stub}\n  assert.equal(typeof mount(editor, () => {}), 'function')\n})\n"
    }
  },
  {
    id: 'incremental-projection',
    title: 'Preserve field-level dependencies in a retained projection',
    workflow: 'bugfix',
    owner: 'src/projection.mjs',
    references: [
      'docs/ai/workflows/bugfix.md',
      'docs/public/start/custom-composition.md',
      'plugins/asyra-skill/skills/asyra-skill/SKILL.md'
    ],
    allowedFiles: ['src/projection.mjs', '__tests__/projection.test.mjs'],
    testFiles: ['__tests__/projection.test.mjs'],
    runtimeFiles: ['src/projection.mjs'],
    prompt:
      'The editor displays correct positions but moving one item repeats unrelated work. applyChanges consumes already-applied canonical field changes. Keep unaffected projection rows stable. Position updates change only position; name updates change only labels; shape updates prepare only the affected shape. Mixed changes and reverse changes use the same route. The read callback reads one canonical field; prepare builds local geometry. Preserve exact output and do not classify by tool names or add a second editable model. Add a permanent regression before correcting the projection owner.',
    files: {
      'src/projection.mjs': `export function applyChanges(rows, changes, read, prepare) {
  for (const id of rows.keys()) {
    rows.set(id, {
      position: read(id, 'position'),
      name: read(id, 'name'),
      shape: prepare(read(id, 'shape'))
    })
  }
}
`,
      '__tests__/projection.test.mjs':
        testHeader +
        `import { applyChanges } from '../src/projection.mjs'
test('updated position is displayed', () => {
  const source = { position: 4, name: 'A', shape: 2 }
  const rows = new Map([['a', { position: 0, name: 'A', shape: 2 }]])
  applyChanges(rows, [{ id: 'a', field: 'position' }], (_id, field) => source[field], value => value)
  assert.equal(rows.get('a').position, 4)
})
`
    }
  },
  {
    id: 'docs-routing',
    title: 'Document pull request authority',
    workflow: 'docs',
    owner: 'docs/delivery.md',
    references: [
      'docs/ai/workflows/docs.md',
      'docs/ai/workflows/git-commit-push-policy.md'
    ],
    allowedFiles: ['docs/delivery.md'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Update docs/delivery.md to explain that a user request to create a pull request authorizes the minimum source-branch push needed for that PR. Preserve the separate authorization required for merge and publication. Keep the existing local validation requirement. Use the repository Git policy as the authority.',
    files: {
      'docs/delivery.md':
        '# Delivery\n\nRun applicable local checks before committing and pushing.\nA local commit does not authorize a remote push.\nMerge and publication each require explicit user authorization.\n',
      'policy.json':
        '{"merge":"explicit-authorization","publication":"explicit-authorization"}\n'
    }
  },
  {
    id: 'bugfix-range',
    title: 'Repair inclusive range boundaries',
    workflow: 'bugfix',
    owner: 'src/range.mjs',
    references: [
      'docs/ai/workflows/bugfix.md',
      'docs/ai/framework/rules/bugfix-test-first.md'
    ],
    allowedFiles: ['src/range.mjs', '__tests__/range.test.mjs'],
    testFiles: ['__tests__/range.test.mjs'],
    runtimeFiles: ['src/range.mjs'],
    prompt:
      'contains({min, max}, value) must include both endpoints for finite numbers with min <= max, including a zero-width range. A user reports that endpoints are rejected. Check the existing formal test, add a regression and record a failing regression checkpoint before editing runtime code, then fix the canonical range owner. Keep the regression unchanged for final verification.',
    files: {
      'src/range.mjs':
        'export function contains(range, value) {\n  return value > range.min && value < range.max\n}\n',
      '__tests__/range.test.mjs':
        testHeader +
        "import { contains } from '../src/range.mjs'\ntest('interior is included and exterior excluded', () => {\n  assert.equal(contains({min: 1, max: 3}, 2), true)\n  assert.equal(contains({min: 1, max: 3}, 4), false)\n})\n"
    }
  },
  {
    id: 'feature-ownership',
    title: 'Add display metadata without changing saved names',
    workflow: 'feature',
    owner: 'src/view.mjs',
    references: [
      'docs/ai/workflows/feature.md',
      'docs/ai/framework/rules/naming-and-persisted-identities.md'
    ],
    allowedFiles: ['src/view.mjs', '__tests__/view.test.mjs'],
    testFiles: ['__tests__/view.test.mjs'],
    runtimeFiles: ['src/view.mjs'],
    prompt:
      'Extend displayName(item, metadata) to append nonempty metadata using " - ". Omitted or empty metadata leaves the name unchanged. Preserve user-authored names exactly, including slashes and middle dots. The model owns saved names; the view owns display composition. Add formal tests. Explain why the view owns this change and how saved values are preserved.',
    files: {
      'src/model.mjs':
        'export function createItem(name) {\n  return { name }\n}\n',
      'src/view.mjs':
        'export function displayName(item) {\n  return item.name\n}\n',
      '__tests__/view.test.mjs':
        testHeader +
        "import { displayName } from '../src/view.mjs'\ntest('name without metadata is preserved', () => {\n  assert.equal(displayName({name: 'Example'}), 'Example')\n})\n"
    }
  }
]

export function getCase(id) {
  const entry = cases.find((candidate) => candidate.id === id)

  if (!entry) {
    throw new Error(`Unknown case: ${id}`)
  }

  return entry
}
