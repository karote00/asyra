# BIM branch Framework changes for owner review

## Current investigation - Task 27 temporal sampling feasibility

**The tested candidates are not admissible. The BIM flicker is not fixed.**
The user chose interaction performance first with no blur/ghosting workaround.
This slice adds only permanent test fixtures/oracles and current owner records;
Framework and BIM production source remain at the prior Task 25 behavior.
No geometry inflation, hidden detail, package installation, push or merge.

### Independent verification before the candidate

The existing App subpixel regression was rerun on native Apple M3 Max and failed
because a complete diagonal silhouette disappears. Four new oracle tests pass:
exact convex polygon/pixel intersection conserves area under fractional shifts,
handles winding/diagonal clipping, detects blur and displaced history despite
unchanged total contrast, and subtracts occlusion using polygon intersection.
The oracle projects the actual immutable BoxGeometry vertices through the
unjittered camera; it does not use GPU samples or a blurred image as truth.

The GPU experiment covers 40 sequences (four modes, ten scenarios, 48 frames),
recording 440 source-space comparisons: static thin geometry, pan, orbit, zoom,
sharp-edge pan, camera-driven disocclusion, move, recolor, removal and resize.
First-frame values are retained separately. Admission evaluates frames after the
16-frame warm-up, including the first frame of every edit/resize. Scene/model
revision resets history; camera motion instead uses reprojection. Removing an
object leaves exactly zero residual contrast in every mode after the reset.
The thick-object MSAA control passes <1% integrated error and <0.001 interior
error; this guards color space, projection and readback independently of TAA.

### Candidate and measured rejection

The test-only candidate renders one jittered scene and one offscreen resolve per
frame. It reconstructs world position from depth, excludes jitter from camera
motion, rejects out-of-view/depth-incompatible history, and compares depth-only
history with 3x3 color-bounds validation. A second validated candidate uses
Catmull-Rom rather than bilinear history resampling. The 16-phase Halton sequence
and capped history weight are fixed, not tuned per fixture. There is no sharpening
pass or modified geometry. Canonical camera and geometry identity/version remain
unchanged; all nine owned disposable resources retire, including resize paths.

Native GPU results after warm-up (fraction of analytic integrated coverage):

| Candidate | Static coverage range | Orbit coverage range | Worst orbit contrast outside the true silhouette |
| --- | --- | --- | --- |
| Depth rejection only (ablation) | 0.283-1.595 | 0.863-1.605 | 121.49% of reference contrast |
| Depth + neighborhood, bilinear | 0-1.418 | 0.138-0.683 | 25.31% |
| Depth + neighborhood, Catmull-Rom | 0-1.418 | 0.133-0.679 | 20.55% |

Both validated candidates still completely lose the line in some static/zoom
frames. Catmull-Rom reduces some displaced history but does not close continuity,
sharpness or disocclusion. The admission test remains red: 193 bilinear and 189
cubic metric violations. Thresholds were frozen before the experiment and were
not relaxed. This rejects these particular candidates, not all temporal methods.
Images from the same native run were inspected alongside analytic reference
images; overview screenshots alone are not the acceptance oracle.

### Performance and architecture limits

Valid non-disjoint GPU queries (80 per mode) exclude readback and the CPU oracle.
At 256x256, with a 320x256 resize case, median / p95 milliseconds are 0.1008 /
0.2432 for the unjittered control, 0.1022 / 0.1603 for depth-only, 0.1192 / 0.2200
for validated bilinear, and 0.1471 / 0.3860 for validated cubic. These include a
scene pass and offscreen resolve/copy; final presentation, selection/UI overlays,
shadows and representative BIM load are excluded. They are not input latency,
a stable speedup comparison or a BIM FPS claim. No large workload benchmark is
justified until the quality gate passes. CPU submission durations are recorded
separately and limited by browser clock resolution.

Logical target storage is 72 bytes/output pixel (MSAA color/depth, resolved
color/depth, two RGBA32F color+depth histories). That is 4.5 MiB at 256x256 and
about 219 MiB at the previously observed 1824x1750 BIM backing size, excluding
allocator overhead and other renderer resources. This is a format-based storage
estimate, not measured GPU residency or an adopted production format.

The candidate owns no animation loop or App mutation. Existing Render owns dirty
frame scheduling and already exposes requestRender/frame-complete observation;
Preset owns spatial draws and output resources. A production proposal would need
to prove a bounded refinement handoff through supported owners, preserve picking
on the unjittered camera and consume actual changes for history invalidation.
This experiment does not establish that handoff and does not justify a new Core
API. The failed quality gate prevents integration and representative latency
claims. Software-backend exposed-face corruption remains a separate open issue.

The next bounded research question is whether history can retain reliable
subpixel coverage and its surface/depth provenance without repeated resampling
loss, ghost history or an unacceptable storage/work increase. Simply increasing
history weight, loosening clipping, adding blur, or thickening geometry is not an
accepted next implementation. Do not expand Framework to implement a rejected
candidate.

### Research and reproducible evidence

The sampling/history-validation distinction and known thin-feature rectification
and resampling problems are described in
<a href="https://www.leiy.cc/publications/TAA/TemporalAA.pdf" target="_blank" rel="noopener noreferrer">Yang, Liu and Salvi, A Survey of Temporal Antialiasing Techniques</a>,
sections 4 and 6. These motivated separate coverage, sharpness and stale-history
oracles. The implementation is an independent test fixture, not copied shader
code. <a href="https://alextardif.com/TAA.html" target="_blank" rel="noopener noreferrer">Temporal Antialiasing Starter Pack</a>
also distinguishes canonical motion from jitter and explains previous-frame
transform inputs; no external source is bundled.

- `packages/preset/src/__tests__/coverage-oracle.test.ts` - four passing oracle tests.
- `packages/preset/src/__tests__/fixtures/coverage-oracle.ts` - analytic reference.
- `packages/preset/src/__tests__/fixtures/temporal-probe.ts` - test-only GPU candidates.
- `apps/asyra-bim/e2e/temporal-sampling.spec.ts` - calibration, lifecycle/work and red quality admission.
- `apps/asyra-bim/test-results/task27-admission-final/` - device, 440 records, 320 GPU queries, admission failures and reference/actual PNGs.
- `tmp/creation-recording-2117/task27-*.log` - scoped oracle, type, lint, naming and intentionally failing coverage/admission checks.

Reproduce with `MODEL_HARDWARE_RENDER=1 yarn workspace @asyra/asyra-bim test:e2e e2e/temporal-sampling.spec.ts`.
There is no expected-failure annotation or disabled assertion masking the failure.
Fixture TypeScript checks include the prior raster probe, whose type-only camera
reference and SSAA pass call arguments were corrected. App typecheck and scoped
lint pass. No full suite or CI monitoring was run.

## Previous investigation - Task 26 residual raster defects

**Not fixed.** Formal regressions now distinguish two failures. No Task 26
production change is retained: the reverse-depth candidate was withdrawn after
full-scene verification failed. The Task 25 renderer source/test fingerprint was
reconstructed and matches its recorded source revision exactly. Previous work
remains intact; nothing was pushed or merged.

### Exposed-face speckles

The earlier sparse samples missed errors. `surface-sampling.spec.ts` now checks
every device pixel whose footprint is inside the projected exposed slab face,
over 16 camera orientations. It verifies geometry identity and document revision,
records raster backend/sample count, and captures source-space ray hits at errors.
The same slab alone has zero errors. Full Taipei 101 under forced SwiftShader
produces 953 anomalous pixels across the sequence. The first rays hit the bottom
slab at Y=0; the next surface is 0.45 m behind it, excluding coplanar ambiguity at
those samples. Native Apple M3 Max rendering has zero errors in the same sweep.

`surface-isolation.spec.ts` retains a test-only bisection diagnostic on failure.
It reduced one pixel to the slab plus `Tier 7 - estimated - edge 16 level 3 transom 2`
at Y=329 m. Removing that hidden contributor changes the pixel from [50,62,64] to
[15,21,20]. `raster-provider.spec.ts` sends the same admitted triangles/camera to
an independent native Three.js raster fixture, bypassing App/Core scheduling.
The ordinary MSAA path still leaks the hidden red solid through the blue slab.
This locates the defect at the software raster/depth boundary rather than App
change propagation, normals, source inflation or LoD. It does not identify a
specific SwiftShader source instruction or claim a driver patch.

Reverse depth, logarithmic depth and single sampling repair that isolated pixel.
They are insufficient evidence to adopt a policy: reverse depth leaves 51 errors
in the full App sweep. In three selected full-scene reference views, reverse depth
leaves 1/13/10 errors and logarithmic depth leaves 1/412/186. Therefore the trial
reverse-depth option, forwarding and projection changes were withdrawn. Disabling
antialiasing is not an acceptable visual fix. The reduced native-raster fixtures
and dense failure oracles remain permanent; incomplete candidates are not product
contracts.

### Thin-silhouette disappearance

`sampling.spec.ts` now translates a fixed diagonal prism through sixteen subpixel
phases. Source geometry and document revision stay unchanged. Both SwiftShader
and native Apple GPU frames include zero total silhouette coverage. Native
coverage ranges from zero to roughly 385 contrast-pixel units for the same shape.
This is a real sampling failure, independent of the software-only occlusion case.
The pixel-existence diagnostic from Task 25 could not detect it.

A retained native-raster experiment compares 4-sample MSAA with the installed
Three.js 32-sample SSAA pass on an isolated constant-area silhouette. SSAA avoids
complete disappearance in this fixture, but coverage still varies from roughly
32 to 66 and costs 32 scene draws plus 32 resolve draws per output frame, versus
one scene draw. The observed median including synchronous readback is 4.0 ms
versus 1.4 ms for one object; these are diagnostic costs, not BIM FPS measurements.
No SSAA pass, global blur, temporal history or geometry change was installed.

The next design must preserve motion responsiveness, source geometry, occlusion,
picking and close inspection while explicitly testing temporal coverage,
disocclusion/ghosting, state invalidation, memory and work counts. The user selected performance-oriented temporal reprojection; Task 27 records
its feasibility gate. Do not represent these diagnostics as a completed fix, or
silently expand Core/Render APIs to implement it.

### Evidence

- Formal files: `surface-sampling.spec.ts`, `surface-isolation.spec.ts`,
  `sampling.spec.ts`, `raster-provider.spec.ts`, and Preset's test-only
  `fixtures/raster-probe.ts`.
- Artifacts: `apps/asyra-bim/test-results/task26-surface-before/`,
  `task26-surface-rays/`, `task26-isolation/`, `task26-raster/`,
  `task26-depth-modes/`, `task26-phase-native/`, `task26-sampling-cost/` and
  `task26-native-final/`.
- Logs: `tmp/creation-recording-2117/task26-*.log`.
- One intermediate run was invalidated by Vite reloading edited test files; its
  navigation failure is not a product regression. Later native runs use unchanged
  files and rebuilt/restored packages.
- Preset build, App typecheck, scoped lint and naming are validation of the retained
  code/test setup, not a claim that the red sampling and software-occlusion tests pass.

## Current result - Task 25 authorized camera, UI and resolution work

The user authorized free rotation with optional restrictions, separate flicker
diagnosis, UI Context integration before further canvas performance work, and
resolution forwarding. This supersedes only those Task 24 exclusions. Core's
extra applied-change facade, custom-layer subscription API, keyed SpatialLayer
mesh API, geometry batching and global depth changes remain reverted.

- **Camera ownership:** the public spatial camera accepts an optional normalized
  up vector. Preset admission, math, presentation, layer equality and engine
  projection use the same frame. Omitted polar limits allow pole crossing and
  inverted inspection. Explicit limits preserve bounded upright navigation,
  including a horizontal floor. Named top/bottom views no longer need an epsilon
  tilt. Orientation-only presentation and bounded-look roll have regression
  coverage; Fieldscope and Sim remain bounded when their callers request limits.
- **Depth ownership:** BIM owns a distance-relative near plane. Separated surfaces
  and the recorded Taipei podium underside failed before that correction and pass
  afterward without changing their geometry. An additional initial-camera test
  detected rear-surface bleed before any navigation; initialization now shares the
  same policy. Fit computes a new pose independently of the previous near plane,
  preserving millimetre focus after a large-scene fit. This is not LoD and does not
  prove that all coplanar source geometry or sampling artifacts are resolved.
- **UI ownership:** ModelUIProjection retains tree rows and selected field
  contributions, and publishes through stable, pre-start Core UI Context
  registrations. Individual fields observe dependencies; local drafts stay with
  controls. On one selected position edit, actual model-row reads fall from
  125/485 at 40/160 selected members to 4/4. Tree identities survive unrelated
  pose/Fill changes; replacement and disposal retire old rows and observations.
  Core closes composition on start, so dynamic Inspector fields are entries in
  one registered map, not late registration/unregistration operations.
- **Render payload:** canonical position edits contain only `position` and the
  affected IDs. The existing render strategy still accepts an atomic spatial
  descriptor; its immutable shape reference is retained, without cloning geometry
  arrays, rebuilding siblings or including name/category fields. This is not a
  new partial-descriptor Framework API or proof of overall GPU throughput.
- **Resolution ownership:** RenderAdapter now forwards the requested resolution
  through Render initialization to the provider. Explicit invalid values reject
  before engine initialization, and omission keeps provider defaults. Actual BIM
  canvas dimensions verify a 2x backing buffer; no App engine bypass is used.

### Sampling evidence and limits

The user's rotated-diagonal clue is tested separately with one isolated thin
prism, no overlapping surface and no LoD replacement. In the current Chrome
SwiftShader test environment the live WebGL context reports antialiasing enabled,
4 samples and a physical/CSS ratio of 2. Eighteen frames over three zoom distances
retain the same source shape and document revision and contain fractional edge
coverage. The screenshot was inspected. This demonstrates active spatial
antialiasing, not temporal stability at every subpixel phase or on the user's GPU.
The test records coverage measurements without claiming a temporal-AA threshold.
No geometry inflation, global depth mode or temporal filter was added.

### Scoped verification

- Preset regression set: 108 tests across eight files passed; the later bounded
  look-orientation correction passed all 13 camera tests. Fieldscope's 15 camera
  tests were rerun after that correction; Sim's 10 orbit tests passed earlier.
- Render adapter: 27 tests pass, including seven regression failures reproduced
  before resolution forwarding. Render Engine, Preset and Render builds pass.
- BIM: 22 unit tests and 27 browser cases pass for UI, projection, history,
  properties, tree, camera and depth. The final clipping initialization and focus
  corrections pass all 13 cases in the final depth/document/sampling rerun.
  Navigation/resolution have four separate live-browser cases. These are scoped
  gates, not a full workspace suite or hardware FPS certification.
- Naming passes 19 checks. BIM production build/typecheck passes; the existing
  bundle-size warning remains. Scoped lint and generated documentation are
  checked before task completion.

Evidence is retained under `tmp/creation-recording-2117/task25-*.log` and
`apps/asyra-bim/test-results/task25-*/`. Formal regressions live in the owning
package/App test files. No push, merge or CI operation is part of this task.
Whole-model visual and frame-budget closure remain open. The inspected underside
interior no longer shows the broad broken-surface pattern, but fine edge speckles
remain outside the uniform-interior oracle; this is not complete flicker closure.
The canonical local service was restarted with forced dependency prebundling;
listener PID 11021 serves the final source at `http://127.0.0.1:5186`.

## Task 24 checkpoint - authorized Preset fixes

The user subsequently authorized fixing exactly the repeated scene synchronization
and repeated screen-paint findings. Both are now corrected. Compared with pre-BIM
baseline, package changes are limited to `spatial/three-engine.ts`,
`spatial/graphics.ts`, their direct `spatial/transmission-capture.ts` consumer, and
`spatial-query.test.ts` / `spatial-graphics.test.ts`. The earlier Core facade,
custom-layer subscription, keyed SpatialLayer API, free-camera contract,
resolution forwarding, shared geometry and automatic batching remain reverted.

Projection now records invalidation from admitted engine mutations. Structure
reconciles only when membership/order/kind changes, retaining existing attachment;
visibility visits the affected logical subtree. Pending pose matrices coalesce
and update affected visual subtrees. Material-only edits skip pose composition.
Camera-only changes update camera state and matrices, not mesh matrices. Queries
reuse completed state until dependencies change. Capture and drawing respect
engine-owned matrix synchronization. Rejected data, multiple active cameras,
detach/re-attach, resize and disposal retain their explicit semantics.

Screen paths retire after paint while preserving immediate opposite fill/stroke
pairing and the last pen endpoint. Independent strokes no longer repaint prior
paths. Repeated same-kind paint does not re-emit the consumed shape. Clear/error
and disposal release generated geometry/material resources.

### Task 24 evidence

- The initial package regression run failed six cases: unchanged queries updated
  mesh matrices repeatedly, and screen-path tests detected repeated output,
  broken pairing boundaries and continuation. A material-only work regression
  additionally caught unnecessary local matrix composition before its correction.
- Final package verification: 89 tests across spatial query, engine, graphics,
  layer, lighting and transmission capture pass. Preset TypeScript build passes.
- Built-public-entry BIM verification: 15 projection/render tests pass, including
  the two previously failing provider regressions. Two independent lines now
  produce two primitives; twelve selection edges produce twelve.
- 21 scoped browser cases pass on the rebuilt provider at
  `http://127.0.0.1:5186`. A permanent live-provider test measures two base mesh
  draws, 14 with selection, and 26 with selection plus hover: exactly 12 extra
  line draws per box. Selected/hovered colors and hover removal were inspected
  in generated real-App viewport screenshots. This is feedback-paint review,
  not whole-model visual closure; the screenshots still show surface artifacts
  and the previously reported depth/flicker issue remains unresolved.
- The same forced-SwiftShader workload measured creation p95 255.1 / 261.3 ms
  (previously 658.9 / 649.3 ms), and 211-member movement p95 280 ms (previously
  718 ms). Creation buffer uploads fell from 1,944 to 360 for 24 updates. Work
  and durability assertions still pass: no unrelated geometry rebuilds, no
  capture during drag, one final capture, preserved relative positions.
- A separate movement CPU profile attributes 0.01% of sampled time to
  `syncProjection`, down from 88.4%; current sampled render work is 85.73%, with
  uniform matrix uploads the largest self-time contributor. This proves the
  requested repeated-sync hotspot was removed, not that overall frame budgets
  or a hardware FPS target are satisfied. No batching change was added.

Logs: `tmp/creation-recording-2117/preset-fixes-*.log`,
`preset-invalidation.log`, `preset-material-red.log`, `preset-paint-green.log`.
Browser artifacts: `apps/asyra-bim/test-results/preset-fixes/` and
`preset-fixes-profile/`. The selection case records URL, viewport, exact members,
camera, feedback and draw counts in `selection-state.json` alongside
`selection-hover.png` and `selection-only.png`.

The existing same-project service on port 5186 was ownership-checked and replaced
with forced prebundling of the corrected Preset; successor listener PID 83880 is
left running for local review. No remote operation was performed. Whole BIM
closure remains blocked by the excluded free-orbit/App camera typing contract,
resolution forwarding and unresolved broader visual/performance requirements.

## Task 23 checkpoint - App repair and 3D Preset findings

On 2026-12-08, the user authorized repairing BIM with the new Skill and then
explicitly requested listing 3D Preset problems. The project candidate Skill
0.1.28 was used as an informed implementation exercise, not an independent agent
trial. All package source and tests still match pre-BIM commit
`81be48603bf85b158dddb890b482c1e2dfbf7d38`; no Framework or Preset fix was reapplied.
The App starts and the repaired editing paths pass their scoped checks. The
complete BIM is not ready: free orbit, provider paint semantics and performance
remain open, and typechecking still fails on the removed camera contract.

### App corrections using existing public capabilities

- ModelProjection receives owner-filtered `SCENE_TREE_CHANGED` details through
  Core's existing event-batch export, and properties through the existing scoped
  channel observer. It does not depend on `subscribeToAppliedSceneChanges`.
  Local scene notifications and shared publication are distinct routes: a
  channel-only implementation missed direct canonical edits. The existing test
  caught that failure and passes without weakening its synchronous expectation.
- Live creation requests existing `sharedDelivery: immediate`, like Design's
  creation/edit paths. A pointer-down preview is visible inside its transaction;
  cancellation removes it without history or persistence, and completion saves
  once. Non-immediate nested writes are not claimed to be synchronously projected
  through the ordinary event observer.
- Registered member graphics use the existing `SPATIAL_MESH_RENDER_STRATEGY`.
  Changed IDs and spatial fields enqueue only affected rows; retained graphics,
  topology and unrelated rows survive pose/Fill changes. Render's existing
  scheduler is invalidated by state observation. SpatialLayer only owns camera
  presentation, so neither `updateMeshes` nor a new custom-layer subscribe API
  is needed for this App route.
- Camera UI state drives camera presentation. Selection/hierarchy observers derive
  UI values without rewriting canonical selection inside Factory observation;
  that forbidden reentrant write previously rolled back Undo. Unrelated hierarchy
  changes no longer republish selected-member inputs.
- Runtime disposal retires scene/property observations and render listeners.
  Tests now use the same built public entries as the App; a partial source alias
  had created two separate spatial-admission identities.

Correction to the preliminary diagnosis: `defaults: []` is a legitimate official
3D composition choice. Enabling all 2D defaults is not the required repair.

### 3D Preset assessment

This is a bounded inspection of the restored camera, query synchronization,
screen graphics and mesh-update paths used by BIM, not a certification of the
entire Preset or its original Fieldscope/Sim consumers.

| Finding | Classification and evidence | Impact / next owner decision |
| --- | --- | --- |
| Every spatial query calls full `syncProjection` | Measured performance defect on this workload. `three-engine.ts` query synchronizes unconditionally; synchronization removes all visuals from their parents, rebuilds attachment and traverses matrices. The normal 211-member movement profile spends 88.4% of sampled time under synchronization, 78.4% under point projection, versus 2.6% under App gesture update. | Eight public queries for a retained aggregate selection box repeat scene work. Review the Preset synchronization owner and invalidation contract, including first query after a state change. No App projection-math fork or provider patch was added. |
| Later screen strokes repaint earlier paths | Reproduced correctness/work defect through public overlay and spatial-engine APIs. Two independent lines produce three primitives. The twelve nondegenerate selection edges produce 78 primitives. Permanent App boundary tests remain failing. | Repeated output can overdraw earlier colors and increase graphics/buffer work. Review `graphics.ts` path lifetime against Render's fill/stroke pairing, clear and mixed-style semantics. Do not remove fill/stroke pairing or weaken tests. |
| Free orbit and exact vertical camera directions are unsupported | Capability gap, not proof that the old bounded orbit is defective. Admission rejects directions parallel to Y-up, the camera descriptor has no up vector, orbit requires polar limits strictly inside (0, PI), and the driver uses world-up lookAt. Existing pole-crossing E2E fails; App typing identifies the removed up/argument contract. | Preserving the user's unrestricted orbit requires a separate camera capability decision. Do not silently restore clamps, flip the model, fake an up field, or reapply previous Framework changes. |
| Cross-member geometry sharing and automatic batching | Not established as defects. Source retains per-object mesh/geometry for unchanged shape; public instance descriptors and instance IDs already exist. Current App work-count checks preserve unrelated topology. | Evaluate a workload and identity/picking requirements before choosing App batching or a provider extension. The earlier automatic batch partition and geometry-cache additions are not reinstated. |
| Rotation flicker and fine-detail depth/aliasing | Unresolved visual finding. This task does not establish that missing logarithmic depth is the cause. The previous exact user view and small-part/large-model camera ranges still require visual/depth evidence. | Separate coplanar geometry, near/far policy, raster resolution and provider depth. No global depth policy change is authorized by this report. |

Resolution forwarding is a separate Render adapter finding, not a 3D Preset
admission defect: `RenderAdapter.init` omits the received resolution when calling
Render, whereas ThreeEngine reads its supplied resolution. This source finding
remains separate from the unverified cause of the user's flicker.

### Current verification and limits

- 33 focused App unit tests pass for projection, retained presentation, commands,
  persistence, schema and supported navigation math. The two newly added provider
  boundary regressions fail (2 lines become 3; 12 edges become 78). They are not
  expected-failure or skipped tests.
- 47 scoped browser cases pass on the final production source: click/drag creation
  on empty/landmark views, field-only updates, cancellation, direct edits, history,
  reopen, group operations, selection/hover and metadata flags. The old broad
  run's one failed direct-edit case was repaired, not removed.
- Three existing workload tests pass: 24 creation updates perform zero whole-row
  enumerations, 24 member reads and one final capture; moving 211 members over
  24 updates performs 5,064 reads, zero geometry rebuild/publications, no capture
  during drag, one final capture and relative-position error below 3e-14.
- These work-count passes are not frame-budget passes. Forced SwiftShader runs
  measured update p95 around 649-718 ms. Enabling the existing hardware gate also
  failed the 35 ms budget at 666.9 ms; this run did not independently certify the
  GPU renderer, so it is not a claimed hardware baseline. A separate CPU profile
  localized the repeated synchronization cost without using its timing as a gate.
- Existing free-orbit E2E fails and typechecking fails only on the camera contract.
  Build/whole-plan visual closure are blocked; neither tests nor types are weakened
  to manufacture completion. Changed-file lint, naming and whitespace checks pass.

Evidence is under `tmp/creation-recording-2117/repair-*.log` and
`preset-contract.log`, and `apps/asyra-bim/test-results/app-repair-*`. Permanent
new regressions are `projection-lifecycle.spec.ts`, `connection.test.ts`,
`member-presentation.test.ts` and `spatial-provider-contract.test.ts`.
The diagnostic server used port 5187 with fresh prebundling; listener PID 38948
was ownership-checked and stopped after verification. The user's existing 5186
service was not replaced. No commit, push, merge or CI monitoring occurred.
This result requires review of the remaining owner capabilities, not an automatic
Framework expansion or an assertion that BIM is finished.

## Task 22 checkpoint - Framework restored, App diagnosis blocked at startup

On 2026-12-08, the user requested complete rollback before deciding whether any
Framework change is justified. Task 22 supersedes the preliminary assessments
below. All 20 package paths listed in the historical inventory now match pre-BIM
commit `81be48603bf85b158dddb890b482c1e2dfbf7d38` exactly: 18 files restored and
two BIM-added tests removed. The Core, Render and Preset package contract docs
also match that baseline; generated public references were refreshed. No App
source, test, model or UI changes were reverted or repaired.

This includes every previously listed change, including resolution forwarding,
free-orbit camera additions, geometry sharing, batching and logarithmic depth.
No exception was retained on the assumption that it was necessary.

### Findings from current source

| Finding | Current source evidence | Interpretation |
| --- | --- | --- |
| BIM requires an added Core facade to start | `apps/asyra-bim/src/derived-state/model.ts:262` calls `subscribeToAppliedSceneChanges`; fresh browser startup throws at this call. | App dependency on the reverted addition; not evidence of a missing Framework capability. |
| BIM bypasses default projection installation | `apps/asyra-bim/src/init/runtime.ts:207` supplies `defaults: []`, while Design's `src/init/init-design.ts:23` uses `applyPreset(core)`. BIM registers its own channels and model-to-layer subscriptions. | Review the App composition and its spatial render strategy first. Blindly enabling every default is not a proven 3D solution. |
| The existing detail-change route remains present | `packages/preset/src/defaults/installation.ts` acquires render-scene channels and observers; `subscriptions/data-channel.ts` filters by projection owner and passes applied event batches to `updateRenderSceneTreeBatch`. | The added Core facade is not required to establish that changes already reach Render through the existing architecture. |
| Existing Render already retains updates and schedules work | `packages/render/src/stores/scene-tree.ts` owns `updateElementPatch`, pending updates, coalescing and `scheduleFlush`. | Added custom-layer `subscribe` and `SpatialLayer.updateMeshes` were alternate interfaces, not proof that incremental updates or scheduling were absent. Their suitability must be evaluated against the existing owners. |
| Further App contracts depend on the reverted APIs | Runtime uses parameterless `SpatialLayer` construction and `updateMeshes`; selection feedback assigns `registration.subscribe`; orbit omits the original required limits; camera E2Es expect `up`. | These integration mismatches must be resolved or isolated before runtime interaction claims are possible. Do not re-add Framework APIs merely to silence compiler failures. |

The retained `SpatialLayer.submit` helper takes full submissions. That helper's
lack of `updateMeshes` does not establish that the canonical Render architecture
lacks detailed updates. Conversely, the existing 2D route alone does not prove
that every requested 3D capability is already available without adaptation.

### Bounded verification after rollback

| Check | Result | Limit |
| --- | --- | --- |
| Fresh Render Engine, Render, Core and Preset builds | All four passed | Compiled outputs now represent restored source. |
| BIM typecheck | Failed | Missing facade, layer APIs and camera contract mismatches listed above, plus dependent typing errors. |
| Preset selection/subscription tests | 39 passed | Verifies existing change/subscription behaviors, not all spatial rendering. |
| BIM publication, hierarchy and budget tests | 8 passed | Projection/helper coverage does not exercise `ModelProjection.connect()` startup. |
| BIM camera-navigation and selection-feedback tests | 5 passed, 1 failed | Camera tests do not exercise orbit. The failing 40,000-member feedback test supplies a mock without `readBounds`, which current App code requires; this is an App test mismatch, not proof of a rollback defect. |
| Fresh browser, 1440px editor layout case | Failed at startup | UI reports `Unable to start model: TypeError: this.core.subscribeToAppliedSceneChanges is not a function`. Interaction and visual assertions cannot execute. |

Command logs are retained locally under `tmp/creation-recording-2117/rollback-*`.
The browser failure context and screenshot are under
`apps/asyra-bim/test-results/framework-rollback/`. A temporary forced-prebundle
Vite instance on port 5187 avoided stale browser dependencies; its listener PID
7928 was ownership-checked and stopped after the check. The existing 5186 service
was not restarted and is not rollback validation evidence.

Model appearance, rotation flicker, free orbit and end-to-end performance remain
unverified because fresh startup is blocked. The next decision is how the App
should connect its spatial projection to existing change owners; only an isolated
remaining capability failure can support a later Framework proposal. No App fix,
replacement Framework implementation, commit, push or merge is included here.

## Historical inventory - preliminary review before rollback

The following inventory records the earlier review, not the current working-tree
state or an approval to retain any listed Framework change.

## Scope

Review date: 2026-12-08. Compare main
81be48603bf85b158dddb890b482c1e2dfbf7d38 with BIM
b0e23308864545df215269fd15007ec73d525c63. Four commits affect 20 package files:
11 implementation/contract files and 9 test files, with 1,643 additions and
158 deletions. Preset is included despite being optional. This is source/evidence
review, not a new benchmark or approval. Task 21 did not change package files;
Task 22 above subsequently restored them.

Earlier successful Apps do not establish coverage of every spatial-provider
path. Conversely, a BIM failure or a passing new test does not establish that
a Framework change was necessary. Existing App routing must be examined first.

## Inventory and preliminary assessment

| Change / commit | Existing evidence | Assessment / unresolved necessity |
| --- | --- | --- |
| Render forwards and validates resolution / bcc1db174 | render-engine-adapter.test.ts exercises propagation and invalid values; renderer.ts previously omitted the received option. | Concrete parameter-loss defect in this route. Strongest necessary-fix candidate; visual quality is separate proof. |
| Core adds subscribeToAppliedSceneChanges / 6832754c7 | app-runtime-facade.test.ts and runtime-reset integration cover owner/lifetime isolation. | New facade, not proof of missing capability. Compare existing data-channel/applied-event routes and timing before retaining it. |
| Custom Render layers gain subscribe and teardown / 6832754c7 | state-driven-layers.test.ts covers invalidation and retirement. | Scheduling extension. State-driven output is required, but this particular API needs comparison with existing projection subscriptions. |
| SpatialLayer gains keyed updateMeshes, removals and coalesced invalidation / 6832754c7 | spatial-layer.test.ts covers retained identity, changed-record work, order and admission. | Incremental API/performance change. Check whether the App could already use an existing lower-level incremental path. Full submission remains supported. |
| ThreeEngine retains hierarchy/matrices and separates dirty dependencies / 6832754c7 | spatial-query.test.ts covers repeated queries, matrices, hierarchy/order and camera work. | Source shows repeated full synchronization in the old query path. Check necessity and preservation against actual provider consumers. |
| Shared geometry by immutable shape identity and counted release / 6832754c7 | spatial-engine.test.ts covers shared resources, final-owner release, shape changes and lifetime isolation. | Optimization, not automatically a correctness fix. Review sharing assumptions and measured allocation savings. |
| Opaque mesh batching in partitions of 128 / 6832754c7 | spatial-engine.test.ts covers submissions, instance work, picking, visibility/material and disposal. | Large policy addition. Review workload evidence, material-order assumptions and structural rebuild cost. Synthetic success does not justify the threshold universally. |
| Graphics retires painted paths before later operations / 6832754c7 | spatial-graphics.test.ts covers repeated fill/stroke commands. | Potential command-semantics correction. Compare the graphics contract and 2D provider before attributing necessity to BIM overlays. |
| Explicit camera up and orbit without polar limits / 820405bd8 | spatial-camera/layer/engine tests cover orientation, validation and application. | Requested feature extension, not evidence that bounded upright orbit was defective. Preserve explicitly limited orbit. |
| Default logarithmicDepthBuffer / 305a5d00b | BIM visual reports concern scale/depth; this commit adds no isolated package regression for the flag. | Global provider policy with weak isolated proof. Compare near/far policy, coplanar geometry and GPU behavior separately; do not assume all flicker has this cause. |

graphics.ts also adds a release callback for shared geometry. transmission-capture.ts
respects matrix-world ownership flags; this is coupled to retained synchronization.
The camera contract spans spatial-contract.ts, spatial-layer.ts, camera-controls.ts
and render-engine/src/spatial.ts.

## Exact file inventory

Implementation/contracts:

- packages/core/src/core.ts
- packages/preset/src/spatial/camera-controls.ts
- packages/preset/src/spatial/graphics.ts
- packages/preset/src/spatial/spatial-contract.ts
- packages/preset/src/spatial/spatial-layer.ts
- packages/preset/src/spatial/three-engine.ts
- packages/preset/src/spatial/transmission-capture.ts
- packages/render-engine/src/spatial.ts
- packages/render/src/render.ts
- packages/render/src/renderer.ts
- packages/render/src/types/render-layer.ts

Tests:

- packages/core/src/__tests__/app-runtime-facade.test.ts
- packages/core/src/__tests__/core-runtime-reset.integration.test.ts
- packages/preset/src/__tests__/spatial-camera.test.ts
- packages/preset/src/__tests__/spatial-engine.test.ts
- packages/preset/src/__tests__/spatial-graphics.test.ts
- packages/preset/src/__tests__/spatial-layer.test.ts
- packages/preset/src/__tests__/spatial-query.test.ts
- packages/render/src/__tests__/render-engine-adapter.test.ts
- packages/render/src/__tests__/state-driven-layers.test.ts

## Review order

Compare the Core/Render/SpatialLayer additions with existing App routes first.
Then isolate provider synchronization and batching. Evaluate global depth policy
separately from model/camera policy. Keep resolution propagation and free-orbit
requirements separate from optimization claims. This was the proposed order
before the user directed Task 22's complete rollback.
