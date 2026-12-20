# BDD Features (Asyra Design)

The [App browser scenarios](../../../../../apps/asyra-design/e2e/) and the
[AI runtime contract](../../../../../apps/asyra-design/bdd-features/ai-agent-runtime.feature)
share the same binding checks. The runtime contract also feeds Node tests
that run independently of browser discovery.
Run `node scripts/editor-scenarios.mjs apps/asyra-design/e2e apps/asyra-design/bdd-features`
from the repository root to check bindings against test registration.
The Node bindings execute their named tests. Browser and Vitest discovery
do not establish behavior or performance success. Run those tests with
their owning configuration and review the assertions against the steps.

Give each scenario a unique `# Test:` target. For a compound behavior, add
one `# Also:` line immediately above the primary binding per required
supplemental check. Use the same runner, path and full title syntax for
both. Collecting an opt-in browser case never starts the guarded workload.
Run the matching guarded command to validate real deadlines and budgets.

References:

- implementation: `apps/asyra-design/src/features/*`
- verification: `apps/asyra-design/e2e/*.spec.ts`

## Current Feature Contracts

- `tool-switching.feature`
- `element-creation.feature`
- `selection.feature`
- `delete-element.feature`
- `properties.feature`
- `text-properties.feature`
- `text-canvas.feature`
- `viewport-navigation.feature`
- `pen-tool.feature`
- [Undo and Redo](../../../../../apps/asyra-design/e2e/undo-redo.feature)
  lives with its Playwright suite. Each scenario tag binds to a distinct
  registered test. Additional tests can cover the same behavior.
- `group-interactions.feature`
- `group-context-menu.feature`
- `ai-agent-runtime.feature`
- `ai-conversational-drawing.feature`
- `ai-conversational-drawing-performance.feature`

## Text verification

`text-properties.feature` records the completed text interface contract from
PR #348. Its browser evidence belongs to `e2e/text-properties.spec.ts`, with
native-text persistence coverage in `e2e/native-text.spec.ts`. Shared shape Fill
behavior remains covered by `e2e/fill-patch.spec.ts`.

`text-canvas.feature` was written before the standalone Canvas implementation.
Its browser verification is `e2e/text-canvas.spec.ts`; session, event ordering,
teardown and projection work counts are covered by the text Canvas common-API,
feature and editor unit suites. Point-text auto width and dragged-text auto
height are covered, including persistence and empty-session cancellation.
Mixed-selection typography and collaboration draft recovery UI remain outside
this task.
