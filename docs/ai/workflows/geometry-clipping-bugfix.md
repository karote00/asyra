# /geometry-clipping-bugfix Workflow

## Intent

Fix geometry/clipping regressions with rule-boundary TDD, explicit helper gating, and visual/performance validation.

## Use When

- dashed stroke clipping is incorrect
- geometry ownership/cutting regresses after a fix
- sharp corner / seam / high-curvature / segment-transition geometry changes are in scope
- a geometry bug keeps reappearing because local fixes are not constrained tightly enough

## Routing

- Start at the affected [App](../apps/README.md). Trace geometry to the first incorrect owner, including shared Framework packages.
- Follow [bugfix](bugfix.md) and [visual review](../framework/rules/visual-review-microscope.md).
- For drift add [documentation review](docs-reality-check.md).

## Required Inputs

1. reproduction sample or screenshot
2. expected visible behavior
3. preserved invariants
4. performance expectation or benchmark budget

## Reference Docs

- `docs/ai/framework/README.md`
- `docs/ai/framework/FRAMEWORK_ESSENTIALS.md`
- `docs/ai/framework/CODING_STANDARDS.md`
- `.agents/skills/app-visual-review-sync/SKILL.md`

For Design only:

- `docs/ai/apps/asyra-design/WORKFLOW.md`
- `docs/ai/apps/asyra-design/rules/testing-contracts.md`
- `docs/ai/apps/asyra-design/rules/geometry-clipping-regression-contract.md`

## Execution

1. Trace the first corrupted stage. Before production edits, check existing
   formal tests and prove the reported failure. Add missing coverage. Choose
   representative inputs and test locations. Require separate named tests
   with explicit expectations for the visible defect, helper entry boundary
   and nearest previously fixed case. Include a performance guard when
   runtime cost changes.
2. Fix that first owner. Gate each helper explicitly. Never apply blanket
   processing or exceptions for sample IDs, dash indexes or screenshot positions.
3. Run affected rule, render and visual cases and required performance guards.
4. For App-visible geometry, stroke, mask or visual fixes, complete
   `app-visual-review-sync` before claiming correctness.
   - use `APP_URL` for Asyra Design; Vite and Playwright share it
   - assert runtime computed data parity before screenshots when the report includes computed data
   - inspect live-app screenshots manually and report `E2E passed` separately from `manual app visual review passed`
5. If a visual check fails, return to the first incorrect step and verify the
   correction. Do not stop at a partial result. After multiple failed iterations
   or exceeding a user time limit, stop patching.
   [Revise and self-review the plan](../framework/rules/task-iteration-replan.md)
   within the same scope before resuming. Never claim a partial result as complete.

## Output

Use the [shared handoff](README.md#shared-output-contract).
