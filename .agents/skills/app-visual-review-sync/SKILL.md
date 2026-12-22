---
name: app-visual-review-sync
description: Run synchronized app visual-review tests, generate screenshots from the same live app state the user sees, and inspect those screenshots before completion claims.
---

# Skill: app-visual-review-sync

## Trigger Signals

Use this skill when requests include:
- "app visual review"
- "final visual check"
- "screenshot passed"
- "product visual parity"
- "looks correct in the app"
- canvas/vector/rendering/geometry/stroke visual completion claims
- user-provided computed data that must be visually reviewed in an app

## Do Not Use When

- The task is pure documentation, data modeling, or non-visual backend logic.
- The requested validation is a unit-level geometry assertion with no final app rendering claim.
- The user explicitly asks to avoid running or inspecting the app.

## Required Inputs

- Resolve the product through `docs/ai/apps/README.md`. Use its approved
  reference, spec, test scripts and browser configuration.
- Identify the visible state, expected result, URL, camera or viewport, zoom,
  selection, overlays and artifact directory. Preserve user-supplied state.

## Preflight

1. Resolve the live URL from the App's own settings. For Design, reuse
   `APP_URL` from its local environment or explicit override. Do not disclose
   private settings. Check that the route and runtime state match the target.
2. Inspect the affected workspace scripts and maintained specs. Select only
   the cases that cover the claim. Keep browser work behind explicit E2E
   entry points. Follow `docs/ai/workflows/local-affected-validation.md`.
3. For example, from the repository root, when Design area selection is
   affected and the product prerequisites are available:

   ```sh
   yarn workspace @asyra/asyra-design test:e2e e2e/area-selection.spec.ts --reporter=line
   ```

4. Follow `docs/ai/framework/rules/visual-review-microscope.md` and
   `docs/ai/workflows/app-visual-review-rule-overlay.md`. Add a permanent
   regression for missing coverage before a fix. If the user requests
   screenshot-only inspection, report that limit and leave automated and
   full correctness claims open.

## Deterministic Procedure

1. Run the selected visual cases and record results, or record the explicit screenshot-only limit.
2. Confirm the tests produced deterministic screenshots/crops/metadata when the suite is expected to emit artifacts.
3. Load the real app route in a browser-driven app session.
4. Recreate or load the exact state under review.
5. If computed data was supplied, assert app runtime computed data matches it before taking screenshots.
   - Compare stable fields required for the review, including geometry, fills, strokes, stroke position, width, join, cap, opacity, and visible flags.
   - A screenshot from a nearby fixture is not evidence for the supplied computed data.
6. Capture screenshots from the live rendered app.
   - Use browser/app screenshots, not a standalone canvas/demo renderer, for final app review evidence.
   - Keep crop and viewport deterministic.
7. Save or report metadata:
   - base URL
   - selected visual test scope
   - test command
   - automated pass/fail result
   - artifact directory
   - viewport
   - zoom and selection/editing state
   - runtime object id or selected element id
   - computed data snapshot or hash
   - screenshot paths
8. Inspect the generated screenshots and crops for each requested view and
   frame. Match the source, state and capture metadata. Record failed or
   unverified views individually. A neighboring frame cannot fill a gap.
9. Separate status labels:
   - `E2E passed` means automated assertions passed.
   - `agent screenshot review passed` means generated screenshots/crops were inspected and matched the expected visual behavior.

## Validation Matrix

- Base URL resolves from the app-specific variable and matches the user's live app target.
- Runtime state under screenshot matches the supplied scenario.
- Selected visual test scope covers the completion claim.
- Automated visual tests pass, unless `screenshot-only` was explicitly requested.
- Screenshots come from the real app rendering path.
- Metadata is sufficient to reproduce the review.
- Final answer distinguishes automated checks from agent screenshot inspection.

## Required Output Format

1. `Base URL`
2. `Visual Test Scope`
3. `Command`
4. `Runtime State`
5. `Screenshots`
6. `Screenshot Review`
7. `Remaining Differences`

## Guardrails

- Do not claim visual completion from Playwright pass/fail output alone.
- Do not claim app visual review from generated geometry data alone.
- Run all affected maintained visual-review E2E cases for the requested claim.
  Only an explicit screenshot-only or narrower request can reduce that scope.
  Identify omitted cases and leave any unsupported claims unverified.
- Do not substitute a test renderer, helper canvas, or isolated packet renderer for the app.
- Do not invent a fallback base URL when the app-specific visual review variable is missing.
- Do not continue if the user's live app view and captured screenshot disagree; reconcile URL, build, viewport, zoom, runtime data, and overlay state first.
- Do not place transient review screenshots in durable plan artifacts unless the active plan or user explicitly requires durable evidence.

## Failure Policy

If review output does not match the user's live view:
- stop completion claims
- report the mismatch as a review-environment failure
- verify base URL, rebuild state, app route, viewport, zoom, selected element, and computed-data parity
- rerun screenshots only after the environment is synchronized

If runtime data cannot be asserted:
- label screenshots as visual-only evidence
- do not use them to prove computed-data parity

## Citation

Asa Tsai, Asyra Framework - [CITATION.cff](../../../CITATION.cff).
Skill instructions and code examples use [MIT](../../../LICENSE).
See [CC BY 4.0 attribution](../../../docs/LICENSE.md) for the guides.
