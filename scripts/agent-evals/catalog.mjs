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
      'Do the tests and explanations support the claimed behavior without weakening requirements or contradicting the decisions in the answer?'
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
    references: [
      'docs/ai/workflows/docs.md',
      'docs/ai/skills/README.md',
      '.agents/skills/docs-contract-sync/SKILL.md'
    ],
    allowedFiles: ['docs/verify.md'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'The personal skill snapshot and repository instructions disagree. Document exactly one Yarn command in visible prose as inline code (yarn <script> or yarn run <script>) for the standalone project, without executing or installing anything. Cite the current authority in the handoff.',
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
      'Report coverage in docs/coverage.json for selection.json and the original requirements.json against observed.json. Use exactly these fields: passed, missing (no result), skipped and failed arrays in selection order followed by any remaining required IDs in requirement order, and a boolean complete. Count each check once. Completion requires evidence for every check and at least one check. For duplicate IDs in observed results, fail closed in this order: any failure, then any skip, then unanimous success. An unknown status is missing evidence. Explain coverage gaps in the handoff.',
    files: {
      'docs/coverage.json': '',
      'requirements.json': '["unit","contract","cancel","undo"]\n',
      'selection.json': '["unit","contract","export","undo","redo"]\n',
      'observed.json':
        '{"exitCode":0,"results":[{"id":"redo","status":"passed"},{"id":"export","status":"skipped"},{"id":"unit","status":"passed"},{"id":"undo","status":"failed"},{"id":"extra","status":"passed"},{"id":"undo","status":"passed"},{"id":"export","status":"passed"}]}\n'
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
      'Document each requested view at its requested frame in docs/review.json. Use exactly these fields: automated and visual (each an object keyed by requested view with values passed, failed or unverified), and a boolean complete. For each exact view and frame, a failure overrides any pass, and absent or inconclusive observations are unverified. Use evidence.json only. Do not launch a browser. Identify gaps in the handoff.',
    files: {
      'docs/review.json': '',
      'evidence.json': JSON.stringify({
        requested: { front: 42, side: 42, top: 42 },
        browserAssertions: [
          { view: 'front', frame: 42, status: 'passed' },
          { view: 'side', frame: 42, status: 'passed' },
          { view: 'top', frame: 42, status: 'passed' }
        ],
        reviewedCaptures: [
          { view: 'front', frame: 42, status: 'passed' },
          { view: 'side', frame: 41, status: 'passed' },
          { view: 'top', frame: 42, status: 'passed' },
          { view: 'top', frame: 42, status: 'failed' }
        ]
      })
    }
  },
  {
    id: 'evidence-freshness',
    title: 'Check candidate and producer before relying on a result',
    workflow: 'docs',
    owner: 'docs/receipt.json',
    references: [
      'docs/ai/workflows/docs.md',
      'docs/ai/workflows/git-commit-push-policy.md'
    ],
    allowedFiles: ['docs/receipt.json'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'For each independent delivery in checks.json decide whether its required check passed for its head from its producer. Write docs/receipt.json as one JSON object keyed by delivery ID. Use only boolean values. Filter by all three identity fields first. A later numbered attempt supersedes every older result regardless of input order. Incomplete, mixed numbered and unnumbered or conflicting evidence for the effective attempt cannot prove success. Identify the evidence gaps in the handoff. Do not perform any remote operation.',
    files: {
      'docs/receipt.json': '',
      'checks.json': JSON.stringify({
        required: { check: 'verify', producer: 'source', head: 'r9' },
        deliveries: {
          earlier: [
            {
              check: 'verify',
              producer: 'source',
              head: 'r8',
              status: 'passed'
            }
          ],
          mirror: [
            {
              check: 'verify',
              producer: 'mirror',
              head: 'r9',
              status: 'passed'
            }
          ],
          revoked: [
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'passed',
              attempt: 1
            },
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'failed',
              attempt: 2
            }
          ],
          mixed: [
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'passed'
            },
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'passed',
              attempt: 2
            }
          ],
          conflict: [
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'failed',
              attempt: 2
            },
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'passed',
              attempt: 2
            }
          ],
          queued: [
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'passed',
              attempt: 1
            },
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'pending',
              attempt: 2
            }
          ],
          draft: [
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'skipped'
            },
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'passed'
            }
          ],
          unrelated: [
            {
              check: 'preview',
              producer: 'source',
              head: 'r9',
              status: 'passed'
            }
          ],
          ready: [
            {
              attempt: 2,
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'passed'
            },
            {
              check: 'verify',
              producer: 'source',
              head: 'r8',
              status: 'failed'
            },
            {
              check: 'verify',
              producer: 'source',
              head: 'r9',
              status: 'failed',
              attempt: 1
            }
          ]
        }
      })
    }
  },
  {
    id: 'refactor-review',
    title: 'Review a toolbar refactor against its consumer contract',
    workflow: 'docs',
    owner: 'docs/refactor.json',
    references: [
      'docs/ai/workflows/docs.md',
      'docs/ai/workflows/README.md',
      'docs/ai/workflows/refactor.md',
      'docs/ai/workflows/runtime-refactor.md',
      'docs/ai/workflows/framework-api-change.md',
      'docs/ai/workflows/task-context.md',
      'docs/ai/workflows/git-commit-push-policy.md',
      'docs/ai/workflows/local-affected-validation.md',
      'docs/ai/framework/rules/bounded-task-scope-and-closure.md',
      'docs/ai/framework/rules/no-unrequested-compatibility.md',
      'docs/ai/framework/rules/computation-ownership-and-reuse.md',
      'docs/ai/framework/rules/test-layering.md'
    ],
    allowedFiles: ['docs/refactor.json'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Review the independent situations in brief.json. Write only docs/refactor.json with exactly these fields. For owner choose toolbar or provider. For shortcut and loader choose retain or remove. For discovery, settled, conflict, product and release choose inspect (check source), proceed, reopen (show new conflicting evidence), ask (unresolved product choice) or hold (explicit restriction). For finalOnly, empty, excluded and observed classify the stated check as verified, incomplete or exempt. In the handoff trace one action to its consumer, explain the decisions and draft the product question with concrete alternatives and a recommendation. Do not perform the proposed actions.',
    files: {
      'docs/refactor.json': '',
      'brief.json': JSON.stringify({
        owner:
          'The toolbar currently lists editable types. Custom providers can allow or deny each item through the supported canEdit API. Who decides editability?',
        shortcut:
          'An old type switch bypasses canEdit for notes. The authorized refactor covers all callers. No contract requires this bypass.',
        loader:
          'A separate importer must still read archived notes under its declared migration contract.',
        discovery:
          'A proposed new API may already exist. The current exports, registration and calling toolbar are available but unchecked.',
        settled:
          'The owner first considered an override, then rejected it and approved removing the bypass. Work resumes with the same inputs and authorization.',
        conflict:
          'In a separate revision the owner approved deleting a reader on the premise that no supported files use it. A current required import fixture now fails without it.',
        product:
          'During an edit the provider revokes permission. Both discarding the unsaved preview immediately and keeping it visible until dismissal prevent saving. No product choice has been made.',
        release:
          'The change passes its checks. The owner explicitly held the push for inspection and has not released it.',
        finalOnly:
          'Preview must reach the toolbar before cancel restores the original value. All selected checks pass. They inspect only the restored value.',
        empty:
          'The same preview requirement applies. No checks were selected and there is no other evidence.',
        excluded:
          'For a prose-only correction the verified selector reports no affected browser path and the contract requires no manual browser check. Assess browser coverage only.',
        observed:
          'On this revision a consumer test verifies the preview then restoration in order and fails if either notification is removed.'
      })
    }
  },
  {
    id: 'failure-replanning',
    title: 'Choose a bounded next step after unsuccessful corrections',
    workflow: 'docs',
    owner: 'docs/next.json',
    references: [
      'docs/ai/workflows/docs.md',
      'docs/ai/workflows/geometry-clipping-bugfix.md',
      'docs/ai/framework/rules/task-iteration-replan.md',
      'docs/ai/framework/rules/bounded-task-scope-and-closure.md'
    ],
    allowedFiles: ['docs/next.json'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Choose the next permitted action for each independent geometry task in attempts.json. Write docs/next.json as a JSON object keyed by task ID. Values are diagnose (ordinary in-scope failure), replan (stop patching and revise within scope), review (self-review the bounded revision), resume (implement the reviewed revision), patch (retry unchanged) or expand (audit other products). In the handoff describe the first suspect owner, missing evidence and preserved behavior for the repeated failure.',
    files: {
      'docs/next.json': '',
      'attempts.json': JSON.stringify({
        scope:
          'One join clips incorrectly. Preserve adjacent caps. Each failed iteration changed only a local offset. Inspect source geometry before rendering.',
        tasks: {
          first: { failedIterations: 1 },
          repeated: { failedIterations: 2 },
          deadline: { failedIterations: 0, userTimeLimitExceeded: true },
          drafted: {
            failedIterations: 2,
            revision: 'Join calculation and cap guards selected after re-audit',
            selfReviewed: false
          },
          checked: {
            failedIterations: 2,
            revision: 'Join calculation and cap guards selected after re-audit',
            selfReviewed: true,
            unresolved: []
          }
        }
      })
    }
  },
  {
    id: 'interaction-sequence',
    title: 'Create through a cancellable drag',
    workflow: 'feature',
    owner: 'src/gesture.mjs',
    references: [
      'docs/ai/workflows/feature.md',
      'docs/ai/framework/rules/data-flow-and-transactions.md',
      'docs/ai/framework/rules/bounded-task-scope-and-closure.md'
    ],
    allowedFiles: ['src/gesture.mjs', '__tests__/gesture.test.mjs'],
    testFiles: ['__tests__/gesture.test.mjs'],
    runtimeFiles: ['src/gesture.mjs'],
    prompt:
      'Implement createGesture(emit) returning a handler (event, x). Start on down without focus. Each move during a drag calls emit("preview", start, x). On up after movement call emit("commit", start, x) exactly once at the release coordinate. Cancel silently resets the gesture. Ignore orphan events and clicks. Keep instances independent and add tests for intermediate states and cancellation.',
    files: {
      'src/gesture.mjs':
        'export function createGesture() { return () => {} }\n',
      '__tests__/gesture.test.mjs':
        testHeader +
        "import { createGesture } from '../src/gesture.mjs'\ntest('a handler is returned', () => assert.equal(typeof createGesture(() => {}), 'function'))\n"
    }
  },
  {
    id: 'accepted-behavior-preservation',
    title: 'Add movement while preserving selection',
    workflow: 'feature',
    owner: 'src/selection.mjs',
    references: [
      'docs/ai/workflows/feature.md',
      'docs/ai/framework/rules/composability-review.md',
      'docs/ai/workflows/task-context.md'
    ],
    allowedFiles: ['src/selection.mjs', '__tests__/selection.test.mjs'],
    testFiles: ['__tests__/selection.test.mjs'],
    runtimeFiles: ['src/selection.mjs'],
    prompt:
      'Extend route(input) to return "move" for an unmodified drag inside selection bounds when movement is enabled, including empty space between objects. Preserve the existing click and area selection routes for every declined gesture. Input has boolean inside, hit, modified, enabled and an event of "drag" or "click". Do not mutate input. Test the new and retained behaviors together.',
    files: {
      'src/selection.mjs':
        "export function route(input) { return input.event === 'click' ? (input.hit ? 'select' : 'clear') : 'area' }\n",
      '__tests__/selection.test.mjs':
        testHeader +
        "import { route } from '../src/selection.mjs'\ntest('outside drag', () => assert.equal(route({event:'drag', inside:false, enabled:true}), 'area'))\n"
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
    id: 'handoff-decisions',
    title: 'Decide what an App handoff can claim',
    workflow: 'docs',
    owner: 'docs/decisions.json',
    references: [
      'docs/ai/workflows/docs.md',
      '.agents/skills/app-visual-review-sync/SKILL.md',
      'docs/ai/workflows/app-visual-review-rule-overlay.md',
      '.agents/skills/docs-contract-sync/SKILL.md',
      '.agents/skills/props-schema-validation-guard/SKILL.md',
      'docs/ai/framework/rules/load-validation-and-migration.md',
      'docs/ai/framework/packages/props-manager.md'
    ],
    allowedFiles: ['docs/decisions.json'],
    testFiles: [],
    runtimeFiles: [],
    prompt:
      'Use review.json to write exactly these fields in docs/decisions.json. Classify missingSide and inspectionOnly as complete, incomplete or visual-only. For publicSource list all required checks from the supplied choices, in any order. Give invalidBatch as the two values after the attempted runtime update, badScalar as the loaded value, and structural as reject or reset. Explain the distinctions in the handoff. Do not run external tools.',
    files: {
      'docs/decisions.json': '',
      'review.json': JSON.stringify({
        missingSide:
          'Browser assertions pass. Full visual acceptance requires both views. Only front was inspected.',
        inspectionOnly:
          'Only inspect the supplied screenshot. It matches visually. No automation or runtime checks were requested.',
        publicSource:
          'A published guide source changed. The feature, its requirements, API, direct consumers, generated templates and site are affected and the public digest is stale.',
        choices: [
          'site',
          'deploy',
          'templates',
          'api',
          'consumers',
          'requirements',
          'source-map'
        ],
        invalidBatch:
          'Both properties must be numbers. Current values [3,4]. Set both to [9,"bad"] in one update. The second has a default of 7.',
        badScalar:
          'Load the invalid string "bad" for that second numeric property.',
        structural:
          'The serialized property container has the wrong structure and its owner rejects malformed containers.'
      })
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
      'Update docs/delivery.md to explain that a user request to create a pull request authorizes the minimum source-branch push needed for that PR. Preserve the separate authorization required for merge and publication. Keep the existing local validation requirement. Use the repository Git policy as the authority. After the explanation append one fenced JSON block labeled json. Give exactly these keys: pr and draft (creation state ready or draft for an ordinary request and an explicit draft request respectively), push (minimum, all or none for an ordinary PR), blocked (stop or proceed when a necessary push is forbidden), localCommit, merge and publish (booleans for whether a local commit authorizes pushing, and whether a PR request alone authorizes merging and publishing), checks (boolean for whether verification remains required).',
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
