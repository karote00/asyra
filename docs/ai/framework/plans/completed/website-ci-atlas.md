# CI Atlas for the Framework website

Status: Active. Website development on the verified main tree
`204154d4a24f4b1007104f6cbaac41aae85a360c`. Owner: Framework site maintainer.

## Public CI Atlas

Deliver an interactive, static-exportable explanation at `/engineering/ci`.
Use the existing SiteFrame, a footer entry and a contextual link from
Runtime Atlas. Keep the homepage story, primary navigation and the six
executable Runtime Atlas cases intact. Keep the plan active for review.

The workflows travel with this repository and forks of it. Fork owners
configure their Actions environment and protections. Distinguish a fork
owner from a PR submitted from a fork, which starts cold. Installing the
SDK or generating a project with the CLI does not install these workflows.
Those teams can study the linked source and implement their own checks.

### Boundaries and sources

- Allowed changes are this plan and its Framework index, plus the Framework
  site route, original isometric artwork, presentation, local replay data,
  direct entry points, route inventories, delivery checks and affected tests.
  No edits to CI, rules, SDK, CLI, Core, Preset, runtime contracts, analytics
  policy, project dependencies or external configuration.
- The website owns presentation and ephemeral interaction state. The source
  owners remain the PR workflow, planner, execution and collector under
  `scripts/ci`, main integration and the scheduled and manual workflows.
  The existing public runtime examples execute editor operations. They
  cannot establish CI provenance. Use versioned, local evidence and links
  to the public revision. No credentials, live GitHub calls, runner actions,
  browser-side CI interpreter or claims of live status.
- Bound discovery to these workflows, the source comparison driver and
  independent-file regression, the site shell, routes, delivery and direct
  consumers on the chosen revision. Keep all earlier review identifiers,
  internal documentation and local paths out of the public experience.
- Use a finite trace for each example. Derive counts and active paths from
  its evidence. One selected example and step own the visible state.
  Switching examples cannot carry over approval, progress or proof.
  Inspecting a station cannot advance the trace. Avoid timers and polling.
  Reuse immutable artwork and facts across interactions. Test bounded
  resource loads, keyboard navigation, reset and repeated transitions.

### Visual and interaction design

Reuse the illustrated isometric computer, planner, server racks, shield,
evidence store, main package and clock. Use the site's system display and
body type, with fixed-width text for technical values. Use paper #f1eae3,
ink #151614, deep navy #071522, mint #52f3cf, amber #ffbc6d and lilac
#bcabff. Show rejection with text and a distinct symbol. Preserve the
site header. Keep the map dominant, with a left-aligned title and concise
audience guidance, legible paths, clear selected states and a readable
detail area. Avoid a collection of independent dashboard cards.

```text
CI Atlas                         Repository and fork scope
Cold start     Push again     Change one file     Tampered evidence
             Isometric routing map and active paths
Trace controls                   Current decision and work counts
Explore stations                 Source links and separate workflows
```

On narrow screens adapt the layout and preserve readable HTML labels,
touch controls and access to every detail. Use native focusable controls,
visible focus, textual outcomes, reduced motion and no autoplay. Keep
scheduled and manual lanes separate from the PR trace. Explain the
post-merge path without making validation imply automatic integration.

### Acceptance matrix

Use the Design boundary test from the repository comparison driver.
Check the six operation identities, independent membership evidence,
worker group count and result reuse against the local sample. Avoid
generalizing example counts or timings to other changes.

| Choice             | Source behavior and interaction oracle                                                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cold start         | No usable history. One example group runs all six operations, including two complete file audits. The validator checks fresh results.                                                                                                |
| Push again         | Unchanged inputs in eligible same-PR history. Six authenticated whole results, zero groups, still independent validation.                                                                                                            |
| Change one file    | A new edit in that PR. Six fresh outcomes in one group. Each eligible audit checks the changed member once and proves the remaining membership. No skipped cross-file rules.                                                         |
| Tampered evidence  | Remove a required checked member from a partial audit after execution. The independent collector rejects the report. It cannot publish successful evidence or permit the merge. Distinguish an optional cache miss before execution. |
| Other routes       | Explain affected local checks and E2E, draft and fork rules, bounded workers, permission boundaries, main checkpoint and verified materials, daily and weekly coverage, hardware conditions and explicit manual dispatch.            |
| Transitions        | Select every case from every other case. Inspect stations, step back and forward, replay and reach both terminal outcomes. Keep path, text, counts and controls consistent.                                                          |
| Entry and delivery | Direct route, contextual and footer links, metadata, sitemap, static HTML and production smoke inventory agree. External links use safe new tabs. No route-specific assets requested by unrelated pages.                             |

### Execution and evidence

1. Review the plan for ownership, evidence, feasibility and preservation.
   Validate the plan, its link and staged documentation diff. Commit this
   self-contained plan stage and bind the task to that commit before code.
   Set the formal goal after self-review. Run naming before identifiers
   spread, after the first slice and at the stage boundary.
2. On the clean planning revision run one trusted comparison pair with
   `node scripts/ci/acceptance/measure.mjs 204154d4a24f4b1007104f6cbaac41aae85a360c apps/asyra-design/__tests__/framework-runtime-boundary.test.mjs 1 --same-source`.
   Check the baseline and candidate sample data separately. Run the existing
   `scripts/__tests__/operations/independent-files.cases.mjs` regression
   to verify removal of a checked member, real execution and collector
   rejection. Freeze only supported public facts. Repeat on any evidence
   revision change. No benchmark runs in ordinary website CI.
3. Add permanent scoped Node checks for content, work and state transitions
   and Playwright cases for interaction, links, keyboard, phone and desktop
   geometry, color-independent outcomes and stable resources. Inspect actual
   screenshots and details. Preserve app-relative Playwright outputs and
   use isolated local ports. Run direct site tests, type checks, affected
   lint, formatting, static build, artifact checks and local route smoke.
4. Run the affected source selection and resolve in-scope failures. Review
   source, visuals, boundary claims and the staged diff before committing.
   Verify isolation, hooks, dependency audit and exact local E2E selection
   and receipts. Check conditional routing and delivery against refreshed
   refs. Use project guards and focused checks only.
5. Push this branch only. Open one ready English PR with the plan context,
   evidence and limitations. Verify the exact head and all selected checks.
   Stop for review after success. No merge, auto-merge, deployment, manual
   remote workflow, publication or closeout. Stop on ambiguous provenance,
   unrelated changes, missing mandatory proof or an out-of-scope blocker.

### Self-review

A single changed file can still produce six fresh outcomes. Count fresh
members separately from reused results and retain the exact example file.
The comparison's cross-request step seeds the following same-request
history. Its syntax alone cannot certify a result or supply an executable
parser. Keep the rejected example tied to the collector regression rather
than inventing a measurement. Display the pinned source revision so the
walkthrough remains reviewable after later CI changes. Keep the technical
map separate from the site-wide light shell and let narrow screens reach
every station through text controls without relying on scaled SVG labels.

### Layout and delivery review

The first export exposed a stale 46-page assertion in the existing route
smoke test and conflicting hit areas in the map. Desktop and phone tests
must check the bypass annotation as well as the two rows of artwork.
The station centers, sprite bounds and wire positions share one map
coordinate space. Size the map from its available width and reserve a
middle lane between the two rows, including at both sides of the phone
breakpoint. Retain the overlap oracle and inspect the exported page at
320, 390, 440, 680, 681, 768, 1024 and 1440 pixels. Verify every trace
and keyboard dialog return. The route smoke owner must compare actual
sitemap paths and cardinality to its explicit routes and verified public
content, keeping discovery surfaces separate. Preserve the independent
production checks. These corrections affect the original site layout,
browser tests and smoke scope only. Self-review confirmed that top-level
counts alone would miss a substituted route and a single phone screenshot
would miss a breakpoint collision. Keep both invariants in the gates.

### Site test registration

The affected source preview rejected the new browser file as unassigned.
The direct test inventory for the site lives in
`scripts/ci/test-cadence.json`. Include only the required website proof
registration and selector there, alongside the existing site routes.
Preserve all prior selections. No CI algorithm, workflow, permission or
execution policy changes. Keep the independent site-links inventory in
sync. Self-review confirmed the new file belongs to the site's daily
browser family. Check both local selections, exercise the selected
browser files and run all sixteen local routing requirements on the clean
commit because the registration belongs to the shared catalog.

## Closeout

Completed: 2026-12-22

Reviewed source: 380b2d2313721e80074c1c0718d0b1a6b5c770be

Outcome: The static site explains source CI at `/engineering/ci` through four
selectable scenarios and eight stations. The map and check details follow
the same step. Only the current handoff moves. Reduced motion keeps the
highlight static. The validator displays a verdict only after checking the
evidence. A missing file verification record rejects the report even when
the read was logged.

Decision: Accept the walkthrough as a versioned illustration of the repository
workflows. Fork owners configure their own protections. SDK and CLI consumers
implement their own CI. The examples use pinned local results and a collector
regression. They make no live status or timing claims. Deployment remains
separate.

Exit criteria: The comparison at `204154d4a24f4b1007104f6cbaac41aae85a360c`
matched the six operations, both audit counts and the zero-worker reuse
case. Both independent-file regression tests passed. The static build,
11 focused site tests, 14 CI Atlas browser tests and the route smoke check
passed. Chrome checks covered desktop and emulated touch layouts, all
14 steps, backward navigation, replay, dialog focus, continuous motion
and rejection. The four scenario buttons lead the console with an
accessible group name. The last site edit passed all seven affected
source checks.
