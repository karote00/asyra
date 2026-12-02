# Whiteboard Connection Routing

Status: active - implementation and App/SDK qualification passed; PR CI and merge pending.
Coordinating and closeout owner: the Whiteboard task owner in this conversation.
Base: `d370327b1a73d5f720fd0e46ee385237451b2279`, published in PR #409.
The completed interaction checkpoint remains on the same branch and worktree.

## Complete connection routing

Deliver predictable automatic and manually adjusted connections through the
existing Asyra App composition. Completion requires the cases below, reviewed
real-App images, measured work and timing, a clean scoped review, and passing CI
on the final PR head. Continue through in-scope failures; do not stop at a green
geometry helper or ask the user to discover failures manually.

The mutation boundary is Whiteboard routing/domain admission, its projection,
segment commands and controls, their formal tests, directly affected SDK
consumer contracts, and the existing App product/Flow documents. Keep Core,
Input System, Feature sessions, transactions, spatial indexing, persistence and
rendering ownership. Reference Design's gesture and preview lifecycle; it does
not contain an orthogonal router to reuse. No dependency, release, publication,
website redesign, general diagram layout, spline router, or global connector
crossing optimization is included.

Discovery is complete for the current route producer, segment editing,
transforms, schema, projection invalidation and consumers. Final review is
limited to these changes, their direct consumers and the fixed gates below.

## Design and handoffs

The existing `whiteboard-sdk` Flow remains authoritative. Its `apply`, `write`,
`project`, `intent` and `present` steps cover this work; other owners retain
their accepted behavior. Review the matching step before each implementation
slice and update its formal results at the completed boundary.

1. **Admission and transforms (`apply`, `write`).** Retain the schema-owned
   `waypoints` property and its 256-point bound. Add an optional `tangent` to a
   route waypoint: a finite local-space angle in radians within [-pi, pi]. A
   plain point remains an unconstrained positional preference. This is one
   current schema, not a migration or a second editable path. Rotation transforms
   the angle; uniform group scaling preserves it. Copy, load, publication and
   history carry the property through existing validation. Invalid angles reject
   before writes. Domain types and routing constants have neutral names; no new
   event, registration or storage identity is required.
2. **Route preparation and search (`project`).** The projection transforms the
   admitted preferences and supplies only locally indexed obstacles. Prepare
   one rectilinear graph per obstacle-admission pass, shared by endpoint
   candidates and every ordered preference. Search state includes vertex,
   incoming direction and preference progress, so a locally cheap leg cannot
   create an unnecessarily expensive next leg. Retain border endpoints and
   outward leads. A tangent preference requires an incident segment on its
   nearest world cardinal axis. Preserve duplicate/collinear-retrace
   normalization at the canonical route owner, never in render or export.
3. **Clearance and appearance (`project`).** Object stroke bounds plus half the
   connector width are hard obstacles. A further 16 world units is preferred
   spacing: search penalizes length in this margin instead of falsely treating
   a physically open narrow gap as an overlapping body. The objective is length
   plus 16 per right-angle bend plus four times length inside the union of
   preferred margins. U-turns cost two bends and are allowed only when an
   explicit unconstrained preference requires retracing. Equal primary cost
   prefers centered bends, then a deterministic coordinate/direction order.
   Bound leads shorten only to physically available space; a genuinely enclosed
   port returns the existing blocked result. Conservative world bounds for
   rotated/curved obstacles remain the documented abstraction.
4. **Segment intent (`intent`, `write`).** Snapshot the prepared route and
   authored preferences at pointer admission. A bound-segment drag replaces
   preferences represented by that segment with one moved midpoint and its
   tangent; retain other authored preferences in route order. Automatic bends
   never become new saved preferences. Use existing Core preview/rollback and
   one commit on release. Repeated identical input does no work; returning to
   the starting position restores the original property exactly. Free arrows
   retain their authored-polyline editing. Reaching the admitted preference
   limit prevents a new segment edit without a partial write. A contextual
   Reset route icon clears manual preferences through the same command path.
5. **Consumers (`present`, `persist`, `sync`).** One prepared route continues
   to supply contours, segment controls, hit testing, fit, label positioning and
   gaps, rendering and PNG export. Saving/Undo/Redo/reload never reinterprets
   automatic bends as authored intent. Read-only rejects edits and hides edit
   controls. Existing text, endpoint, Space-pan and selection priorities remain.

The graph owns row/column obstacle intervals and edge queries only for its
current admission pass; no cross-frame graph cache is introduced. The existing
projection retains completed routes by their semantic dependencies. Changing
waypoints, ports, relevant obstacle geometry or parent transforms invalidates
affected routes; camera, color, text and unchanged input do not. Permanent tests
count actual graph preparation, interval construction and search work through
the normal projection caller, alongside correctness.

Feasibility review: the current schema already persists local point objects;
the projection already supplies indexed obstacle bounds and retains route
results; the Feature session already owns capture/cancel and one-commit
settlement. No Framework API is missing. The two incorrect owners are the
independent leg search and the segment writer that saves every derived bend.
Shared graph preparation removes repeated obstacle admission between legs.
Direction-aware search and explicit segment intent address those causes.
Narrow-gap clearance is a search objective, not a failed-search fallback.

## Implementation slices

- Admission: prove invalid tangent rejection and transformed round trips before
  changing schema/transform code; retain plain points and independent defaults.
- Projection: first demonstrate the two-bend versus four-bend waypoint defect,
  asymmetric open-space routes, obstacle-order sensitivity, and narrow-gap false
  blocking. Implement the graph/search/port owners in small focused modules.
- Editing: first demonstrate that a single edit saves unrelated automatic
  turns. Implement authored intent, repeated-drag replacement and Reset route;
  preserve free lines, cancellation and history.
- Qualification: complete the independent geometry oracle, sequential gesture
  stress, App visual matrix, scoped performance reports and consumer checks.
  Update current Flow results and close the plan only after all obligations pass.

## Acceptance and verification

- Independent source-space assertions cover finite nonzero segments, cardinal
  interiors, exact border tips, outward endpoint directions, hard-body avoidance,
  no collinear spurs, and deterministic obstacle-order/reload output. Include
  rectangles, ellipses, rotated targets, intervening/overlapping obstacles,
  detached endpoints, same-target different-port links and genuinely blocked
  ports. Coincident ports must not silently produce invalid geometry.
- A small independent lattice Dijkstra oracle compares feasibility and primary
  route cost against the production graph search using fixed-seed layouts and
  ordered preferences. It must not reuse production collision/search helpers.
  Translation/transposition and fractional-coordinate cases supplement it.
- Native/controller sequences move multiple segments repeatedly across targets
  and obstacles, return to the starting point, cancel, commit, Undo/Redo, move
  targets, transform groups and reload. Assert preview equals release output,
  stable border bindings, bounded authored preferences and one history entry.
- Real App screenshots cover selected/unselected paths, endpoints, bends,
  transparent labels, manual edits, close gaps and PNG export at 100% and 200%
  with device scale factors 1 and 2. Inspect overview and local details after
  formal geometry checks. Use the live Whiteboard `APP_URL`, isolated boards,
  and retained test artifacts; never modify the user's board for verification.
- Performance separates 40,000-object scene locality from dense routing work.
  Count preparations and unchanged-input reuse; report timed sequential drags
  and a dense obstacle/preference fixture with environment details. Preserve
  existing resource guards. Do not claim that 40,000 mutually connected objects
  can all reroute at 60 fps from a scene-rendering benchmark.
- Run focused red/green tests for every corrected owner, naming after the first
  identifier slice and completed stages, then App units/E2E/typecheck/build/lint,
  installed SDK consumers, applicable local validation, document/Flow admission,
  security audit and final PR CI. Diagnose failures as product, oracle,
  environment or resource issues before changing anything; split slow cases
  rather than hiding them behind a blanket timeout increase.

## Algorithm references

Independently implement the mathematical ideas; do not copy or add a router.
The useful reference concepts are obstacle visibility, directional shortest
paths, bend penalties, constrained ports, editable segment intent and separate
presentation. Global crossing minimization and shared-edge lane nudging are
different diagram-layout capabilities, not a claim of this single-route solver.

- <a href="https://users.monash.edu/~mwybrow/papers/wybrow-gd-2009.pdf" target="_blank" rel="noopener noreferrer">Wybrow, Marriott and Stuckey - Orthogonal Connector Routing</a>
- <a href="https://www.adaptagrams.org/documentation/namespaceAvoid.html" target="_blank" rel="noopener noreferrer">libavoid - routing parameters, checkpoints and endpoint directions</a>
- <a href="https://docs.jointjs.com/4.0/api/linkTools/" target="_blank" rel="noopener noreferrer">JointJS - segment editing and redundant vertex removal</a>

## Progress

- Existing interaction checkpoint pushed and draft PR #409 created; all 35
  selected local check groups passed on `d370327b1`.
- Complete-flow design reviewed against current owners and public APIs.
- Admission and projection slices implemented. Formal red cases detected invalid
  tangent admission, tangent loss during group scaling/rotation, avoidable bends,
  off-center routes, false narrow-gap blocking and repeated obstacle reads.
- First projection checkpoint: 30 geometry cases, 36 independent lattice
  configurations, 287 App unit cases, and 50 focused admission/projection cases
  passed, with typecheck, lint and naming clean. Normal-caller tests prove one
  graph for 16 preferences, style reuse, obstacle invalidation and history.
- The mixed-board work-count oracle now verifies fresh-solve equivalence for the
  neighboring route. Its retained geometry is unchanged, so the new route
  influence correctly rebuilds one affected arrow instead of the previous two.
- Segment intent and contextual Reset route implemented. Formal red/green
  coverage verifies that automatic bends are not saved. Repeated edits retain
  one manual preference; no-op, return-to-origin, cancel, history and capacity
  rejection preserve their stated boundaries. All 298 App unit cases pass with
  typecheck, App lint and naming clean.
- Three native App regressions pass at the live 5198 origin, covering 200% zoom,
  repeated moves past an ellipse, transparent labels, reset/Undo, reload and PNG
  export. Generated selected/unselected/export images were inspected. The
  retracing browser oracle now checks route continuity and reversed segments;
  its far-side bound remains exact, while a near-side direct connection is valid.
- Final product qualification passes 312 App units, 90 native App browser cases,
  and all 20 installed SDK consumers. Independent lattice comparisons cover 36
  seeded layouts and eight multiple-preference/terminal-direction combinations;
  fractional translation/transposition and same-target ports also pass.
- Sequential controller stress covers 60 changed positions across 12 segment
  gestures, unchanged-input reuse, cancellation, exact preview/commit parity,
  one history entry, full Undo/Redo and moving the bound target.
- Real-App DPR 1/2 cases cover centered routes, 10-unit gaps and intervening
  obstacles at 100% and 200%, selected/unselected and PNG export. Reviewed corner,
  border and transparent-label details in addition to overviews. Chromium wheel
  emulation divides delta by DPR; tests compensate input and assert the actual
  CSS-pixel event before requiring exactly 200% zoom.
- Isolated routing performance on darwin-arm64 / Node 24.22.1: 40 local edits in a
  40,000-object index had median 0.118 ms / p95 0.266 ms; 20 dense 100-obstacle,
  five-preference solves had median 2.217 ms / p95 4.636 ms. Work counts are 40/20
  graph builds and 80/2,040 obstacle reads respectively. Concurrent full-suite
  load increases tails; deterministic work/correctness bounds and the existing
  runaway guard pass. These are routing timings, not an App FPS guarantee.
- Installed public APIs preserve tangent validation, clipboard, reset/Undo and
  durable reload. SDK declarations/build and App type/lint/naming checks pass.
  Public documentation and the generated Skill guide were synchronized without
  publishing a package or deploying a website.
- Evidence: `tmp/whiteboard-routing-complete/` (formal red/green logs, final App
  units/browser, installed consumers, performance and visual metadata/images).
  Security audit passes with existing transitive findings and no direct findings.
  All six selected local validation groups pass on source `870c109fd`: dependency
  and shared checks, site (177 browser cases), App (90 browser cases), Flow
  Inspector and installed SDK consumers. The unchanged-source continuation
  retains the first two passing groups and records matching input fingerprints.
  Current Flow evaluation is done on source fingerprint `57a9d5d7f4d0`, including
  every owner and integration criterion. Exact-head PR CI remains the merge gate.

## Closeout

Completed: 2026-12-03
Reviewed source: 1ba95d7799f8854349552e6157679719f3fd45f0
Outcome: PR #409 merged after exact-head CI passed on 5a42c184377f6765cda1bdc3f90091a2a6d2db26; the reviewed merge has the identical source tree. The routing implementation, App/SDK qualification and current Flow evidence are complete.
Decision: Accept independent direction-aware routing and authored segment intent within the documented obstacle model. Conservative world bounds and the exclusion of global crossing/lane optimization remain explicit. No package publication or website deployment was performed.
Exit criteria: 312 App unit/integration cases, 90 native App browser cases, 20 installed SDK consumers, independent geometry oracles, sequential drag/history checks, inspected DPR 1/2 visuals and scoped performance/work-count checks passed. All selected CI jobs passed, including the final aggregate; no required check was skipped.

- <a href="https://github.com/karote00/asyra/pull/409" target="_blank" rel="noopener noreferrer">Merged implementation and review - PR #409</a>
- <a href="https://github.com/karote00/asyra/actions/runs/46967236622" target="_blank" rel="noopener noreferrer">Passing exact-head CI - run 1965</a>
- Retained local evidence: `tmp/whiteboard-routing-complete/` and the local-validation directories recorded in the implementation checkpoint. Current Flow source fingerprint: `57a9d5d7f4d070b26791f2d9ba438fd35fe0e64e9582c6157770cc9125066ed3`.
