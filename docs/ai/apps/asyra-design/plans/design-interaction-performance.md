# Design interaction performance

## Design editor verification

Active local review on 5b2db4b9b with the existing interaction changes. The Design maintainer owns closeout. This work follows the editor gesture review and uses Design as the only product under test. Protect existing changes. No changes to other Apps, SDK, CLI, transport, persistence formats or release behavior.

### Scope and review

Trace the current Design Features, common APIs, live subscriptions, registered strategies and their public Framework contracts. Inspect their direct tests and browser scenarios. Correct repeated work at its owner. Change measured Design paths and their owning tests. The approved shared scope is Render and the Pixi engine for region queries and text only. Preserve other Apps and public contracts. Keep current permission checks, transaction boundaries, clipping, selectable geometry, ordering, editable text, export resolution, undo grouping and collaboration semantics. Reuse existing identifiers and registered actions. Local calculation helpers must not add saved identities.

1. Establish reproducible workflows. Separate initialization and load, first interaction after load, repeated input, command completion and the following frame. Use a mixed document, the repeated Taipei 101 drawing, independent 40,000 item selections, and a separate dense editable text document. Record content and counts instead of treating all documents as equivalent.
2. Verify point, area, toggle, group and layer selection. The same candidate metadata must serve permission and hierarchy decisions once per sample. Verify replacements, hierarchy edits and flag changes on the very next input. Preserve public feature admission, empty clicks, cancellation and single publication per accepted update.
3. Trace text creation, edit, style changes, movement, navigation, hide/show, deletion, undo, redo and export. Count materialization separately from raster changes. Exercise repeated and unique strings, different sizes, inherited transforms, multiple fills, offscreen labels, density transitions in both directions, display ratios and snapshots.
4. Check the remaining interactive owners through their corresponding scenarios. Cover pan, fit, wheel, hierarchy, shape creation, move, resize, rotation, path editing, paint, inspector, copy, paste, group, delete, cancellation, history and document recovery. Keep remote service latency separate from local mutation and presentation. Record missing coverage explicitly.
5. Recheck focused behavior tests, browser workflows and work counts on the same candidate. Compare cold and repeated samples for both improvements and regressions. Use production type checking, scoped lint, naming and diff checks. No push or cross-App rollout during local review.

### Evidence and acceptance

For timed continuous movement use at least 120 samples and report frame intervals, throughput and stale frames. Target 60 Hz with no stale data. Report first input, press, release, commit and history separately. Settled input latency and CPU samples are not FPS. Use deterministic work-count regressions for redundant work. Do not add machine-dependent functional test timeouts or discard initial stalls. A green unit run or one fast scene cannot establish complete coverage.

Before implementation, the selection route was verified to use Core metadata and Preset group normalization. The render region query remains the candidate authority. No separate scene or cached copy of the hierarchy is required. The existing navigation fixture has no native text, so text has its own verification path. The complete editor gate stays open if a measured flow misses its budget or a required owner has not been verified.

### Shared rendering gates

- Verify that workspace indexing resolves a transform once per affected node. Check postorder, affine bounds, reparenting, pan, zoom, geometry edits and disposal. Use actual content bounds. Do not approximate with frame dimensions or prewarm a query from the App.
- At the engine boundary distinguish a redraw command from object disposal. Retain text over edits, release removed fills, honor standalone clears and preserve paint masks, other children and resource ownership. Test content, layout and style changes, including removal and recreation.
- Verify stable screen rasters across zoomed-out navigation. A density must cover the requested screen scale within the existing dimension and area caps. Check parent scaling and membership changes. Verify independent snapshot density and restoration even on failure. Record initial cost and texture sizes separately. Navigation must not hide the cost in a deferred update.
- Rebuild only the affected packages for browser checks. Verify loaded source before profiling and use a separate backend. Retain final observations and limitations, including any missed frame budget.

### Density review after the first navigation run

A natural-size backing prevented raster replacement at 5.5% but 10,933 labels still changed texture at 51% on a 2x device. The camera can show only a fraction of that scene. Screen detail needs its own validation beyond the overview.

Keep the initial drawable, original visibility, text hit surface, masks and full capture path for every label. At the existing screen density decision, check the projected bounds of labels that actually require higher detail. Deferred upgrades must happen before the first visible frame on pan, resize, ancestor changes and individual or batched movement. Avoid measuring stable glyphs again on an unrelated edit. Release removed owners and invalidate on reattachment. Validate both sides of a density transition, restore after capture, exercise skew/scale and check the extent of the work. Any remaining transition stall is a failed interactive gate. No changes to loading, App data, export or the default rendering target.

### Retained drawing review

The camera no longer changes overview texture keys but the WebGL trace still reports 512 draws for 512 labels. Check empty graphics owners in the existing retained pipe. An owner with no drawing instructions must preserve its children, interaction surface, effects and order without interrupting their batches. Cover both transitions between empty and painted owners, ordinary paint, retained stroke and disposal. Recheck real draw calls, frame samples, masks, typography edits, hit tests and snapshots. Do not change renderer selection, shader semantics or batching policy on painted objects.

### Primary contact review

The existing primary pointer browser test fails on a tap after a mouse move to empty space. Non-hover devices deliver the contact origin as a recognized tap or drag start. Use the Design input mapping to locate that origin before the Preset consumes the contact, retaining normal pointer press admission without any new press-time queries. Verify touch and pen selection, movement, single undo, cancellation, mouse selection and viewport navigation. Keep multi-contact input independent.

### Full-document checks

The large drawing checks exposed two stale test assumptions. Load already prepares the hierarchy index. Require zero rebuilds and one row read per subsequent insert or history action, retaining exact order and document equality. The recorded transport measurement references a removed App script. Use the existing public worker module as the browser test entry and retain real transport, bootstrap and element checks. Do not edit transport behavior. Verify actual browser glyph drawing at creation and across overview zoom in addition to the engine work-count checks.

### Local review measurements

Headless Chrome, local development build. These observations are not portable pass thresholds. Each row identifies the workload and denominator.

| Design workload                                                     | Observation                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saved Taipei 101, 18,287 elements, 300 native wheel inputs each way | DPR 1 submitted 60.01 pan and 58.79 zoom frames/s. DPR 2 submitted 60.00 pan and 59.20 zoom frames/s. The idle rAF callback rate was 60 with zero submitted frames. The worst zoom intervals were 45.7 and 44.8 ms.                                                                                                                                                                                                                                                    |
| Saved document preservation                                         | No document changes, publications or geometry uploads during navigation. Fit before and after produced identical PNG bytes. Load retained the hierarchy index. First insert, repeat insert, undo and redo each read one membership row with zero rebuilds.                                                                                                                                                                                                             |
| Taipei 101, 8,407 independently selected vectors                    | 120 completed frames, 60.0 frames/s, p95 16.8 ms. First movement 47.3 ms. Release through the next frame 65.1 ms including 57.3 ms commit. Undo 66.0 ms, redo 44.5 ms.                                                                                                                                                                                                                                                                                                 |
| Three copies of Taipei 101, 54,861 nodes, 40,000 selected vectors   | Frame-paced synthetic inputs averaged 31.7 frames/s across 120 intervals. Release 250.6 ms, undo 304.2 ms and redo 214.2 ms including the frame observation. All selected vectors moved. One unselected control per parent remained stationary. Each of the three commits carried 80,000 field changes.                                                                                                                                                                |
| Isolated Design runtime, 10,933 distinct 20 px labels, DPR 2        | At 5.5% the original 5,631 ms settling observation fell to 47 ms with zero changed texture keys. The probe includes three animation callbacks. One first 5.1% transition took 304 ms with no changed keys. That delay did not repeat in the separate CPU profile. Creation grew from about 8.2 s to 9.4 s. Backing dimensions at overview imply roughly 153 MiB RGBA before sharing or allocator overhead. The 120-interval sweep averaged 36.5 frames/s, p95 33.4 ms. |
| High detail transition on the same text scene                       | At 51% only 240 texture keys changed instead of 10,933 in the first implementation. The following 54% observation still took 160 ms with zero new keys. Texture replacement alone cannot explain end-to-end delay.                                                                                                                                                                                                                                                     |

The drawing fixture contains no native text. The dense text run uses the Design runtime with an isolated document and no inspector. The native text browser check separately verifies actual canvas glyph draws and history through the App. Frame callbacks, render submissions, GPU completion and physical presentation are different signals. Do not add inclusive CPU profile sample counts together. The navigation and interaction performance target remains open.

### Browser input and delivery limits

On the three-copy document, repeat launches also exposed a startup failure before interaction. The last successful progress message was checkpoint-ready. The provider's five-second handshake deadline expired before bootstrap-decoded. In a separate direct worker measurement that interval was 4,820 ms and the entire connection took 8,657 ms. A successful worker measurement does not certify App startup. No deadlines, provider logic, fixtures or transport formats were changed to make that run pass. The 54,861-node native rerun is blocked. The earlier frame-paced result above is a separate observation.

To check actual browser input independently, load two intact drawings and the complete 3,744-vector group of the third under its frame, retaining the referenced property graph. This produced a separate 40,320-node document with 837,475 properties. Start connected with matching scene and projected counts, keep one unselected control under each parent, select 40,000 independent vector IDs, and send 121 native pointer moves. Record the number of delivered moves when each render completes. Confirm full positions before and after, not just the outer bounds.

- The first area press took 3.2 ms and the first area update took 387.3 ms. A repeat took 58.8 ms for the first update. Ending with 23,094 items selected took 20.0 ms from pointer up through the next frame observation.
- For the independent move, all 121 trusted inputs reached 121 distinct completed render observations. Throughput was 23.8 completions/s. First move to render completion was 168.6 ms. The next 120 intervals had a p95 of 64.1 ms. Release through the next frame took 239.7 ms. Undo took 295.6 ms and redo took 226.4 ms including frame observation.
- All 40,000 selected vectors moved and all 19 controls stayed fixed. One undo entry, 80,000 changed fields per action, exact undo, exact redo and three durable publications were observed. The two different document sizes and input methods are not an optimization comparison.

### Local gate status

Focused checks covered 134 Design, 41 Render and 53 Pixi tests. The 227 distinct Chrome cases include 202 editor interactions, one additional glyph draw regression, four gradient handle cases, eleven renderer and vector cases, four recorded session cases, three large drawing cases and two continuous navigation configurations. The four recorded cases cover normal reload, recovery following an initial failure, direct worker transport and saved geometry review. These passing cases do not include the failed native three-copy startup attempt.

The Design source type check and both shared builds passed. The four browser test files excluded by default lint were separately checked with TypeScript. Performance acceptance remains open. Investigate cold region indexing and selection publication, retained mesh updates, per-item computed and overlay work, history application, text raster memory and large checkpoint delivery separately. Do not use these observations as a pass for other Apps.

## Design input and region queries - P0 through P7

This local review supersedes the earlier restriction on collaboration diagnostics only for the P7 bootstrap path. It does not supersede content measurement or snapshot contracts. The reference is the current working copy at 5b2db4b9b with the preceding editor changes. Preserve those changes. The Design maintainer reviews the result. Keep the plan active until the owner reviews it.

Scope is Design and its direct shared rendering, engine and document bootstrap paths, their tests and contracts. Inspect registered input mappings, Core requests, Render projection, Pixi queries, existing selection and hierarchy subscriptions, and worker protocol handling. Follow each through its actual callers. Exclude other Apps, selection enclosure work in progress elsewhere, saved document changes, external APIs, releases and remote operations. Keep existing delivery permissions, lifecycle and history intact.

| Step | Work and handoff                                                                                                                                                                                                                | Required evidence                                                                                                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0   | Use one physical motion sample for scene picking. Let existing input admission suppress ordinary hover during a press. Preserve contact origin, leave, pointer feedback, tool overlays, modifier changes and post-edit refresh. | Check exact pick counts on blank and painted positions, nested selection, subpixel coordinates, movement after leaving, down, first drag, later moves and release. Check touch, pen and cancellation.                                      |
| P1   | Use the authored frame rectangle independently of descendants for interaction. Keep child coordinates parent-local. No descendant may resize its frame.                                                                         | Empty and filled frames, negative positions, child outside a frame, transformed frames, resize, undo, visibility and nested frames. Check that the native content path still measures real content.                                        |
| P2   | Resolve nonpainting containers from actual child hits and the current scope. Respect the existing group invalidation and selection bounds owners.                                                                               | Empty group space, direct and nested children, ordinary and deep targeting, movement and reparenting. No descendant measurement for a nonpainting parent's interaction bounds.                                                             |
| P3   | Apply the existing hierarchy rules to area membership. Retain additive toggling, lock, visibility, entry to a deeper scope and live preview.                                                                                    | Verify parent or leaf membership, deduplication, selected ancestry, scope stability during drag, modifier transitions, cancellation, click-only release and history.                                                                       |
| P4   | Reduce region work at the Render owner. Respect attachment, content, affine transforms, clipping and stacking. Preserve independent inspection and export contracts.                                                            | Compare exact identities and ordering against the document tree. Check internal paint nodes, edits, remove, detach, replacement, hidden ancestors, reorder, pan, zoom, rotation, bounds and disposal. Count cold and warm work separately. |
| P5   | Reuse the existing spatial query machinery for point candidates and area candidates. Keep precise engine picking and avoid an extra full scan on the first gesture.                                                             | Exercise strokes, transparent space, occlusion, transformed children, tool surfaces and independent engine lifetimes. Verify stable reads and bounded work following local edits. Include startup in comparisons.                          |
| P6   | Check hierarchy and UI subscriptions on real input. Remove redundant validation or fan-out only with an authoritative replacement source.                                                                                       | Preserve malformed input rejection, next-input visibility, insertion, reorder, nested drill down and continuous selection updates. Count row reads, rebuilds, selection writes and unchanged updates.                                      |
| P7   | Last, trace the large document from receipt through decode and activation. Correct the owner of the stall without weakening admission, size checks or product timeouts.                                                         | Verify cold connected launch, object counts, true inactivity, duplicate and out-of-order progress, recovery, cancellation, current generation isolation and publication ordering.                                                          |

### Review and acceptance

Reproduce failures with permanent focused tests before each correction. Use the installed dependencies and build the affected owners before real browser checks. Use a separate local backend. Preserve the earlier reference documents and the native input method. For the 40,320-element drawing use identical viewport, device ratio, navigation, gesture coordinates and instrumentation for before and after comparison. Record first and repeated hover, first and subsequent marquee movement, wide selection, release, hierarchy scope and delivery. Count exact calls as well as timing. For the three complete drawings verify 54,861 live and projected entries and a connected session. Keep group and frame cases distinct. Do not use a containing object to simulate moving independent selections.

Target 60 Hz for sustained interactions with at least 120 intervals. Report throughput, p95, first and repeated samples, actual selection correctness and stale work. Distinguish controller time, render completion and browser frame observation. Report open budgets without excluding slow samples. Compare the same action and fixture, separating changed membership semantics. Exercise the relevant input, selection, rendering and bootstrap tests, run scoped type checks, builds, lint, naming and diff review. No hardware timing limit in functional tests. Keep exact geometry and work-count assertions. Stop for review without a push. Revisit the plan after multiple failed iterations within this scope.

### Preimplementation review

Verified that the ordinary mouse and engine both pick on one motion. The render-only hover event does not cover modifier changes, empty hits or a stationary pointer after an edit. Keep the input mapping, post-edit refresh and leave lifecycle. A selection gesture must capture its original parent scope so preview membership cannot change the next sample's scope. A nonpainting parent's own rectangle cannot establish a painted hit. A broad query cannot exclude a child outside an unclipped parent. The existing content request has non-selection consumers. Keep that request's behavior and test those callers. An engine optimization must not decide hierarchy or business policy. Validate unchanged selected-bounds ownership without editing that work. Admission progress must be finite and tied to received, validated data. Analyze large decode work before changing any phase handling.

### Review after the first paired runs

- The fixed frame at the gesture origin was selected even for a partial overlap. Require full enclosure for direct frame area hits. Child hits remain independent. Check this in the same region as negative child movement, including after a content query.
- A 121-step deep sweep still spends time in rank comparisons, repeated metadata materialization, presentation and selection overlay work. Use the existing live hierarchy publication, with replacement and lock-change checks. Resolve each rank once per hit. Keep native picking for painted coverage. Preserve selection-overlay geometry ownership on the separate branch. Remove the presentation flush from interaction queries only after verifying independent geometry settlement.
- Admission must still reject an unrelated cyclic row on a replaced hierarchy. Check each row once for identity, unique membership and parent-before-child ordering on replacement. Test a second hover for a two-row path and no full read. Keep per-row UI subscriptions in place.
- The complete drawings exceeded an initial session deadline before a document was usable. Measure checkpoint acquisition separately from payload decode. Require bounded, ordered evidence of progress. Do not accept arbitrary traffic or retries as progress. Use a fresh server process for cold verification.
- Review confirmed the changes remain inside the original scope. Re-run the identical gestures and inspect both direct and deep membership. Separate command throughput from observed animation frames. Reject a faster result if geometry, permissions or payload delivery differ.

### Large startup verification revision

Cold storage and socket validation occupied different five-second windows. An initial transfer notification corrected the storage boundary. The large reply could still miss its next deadline before reaching the Worker. The current transport validator builds a temporary frame for every property before inspecting the first one. A document with 1,143,882 properties pays that cost in addition to the checkpoint itself. Retain the existing JSON semantics, reject malformed records without accessing later siblings, bound in-flight traversal by depth and verify wide and deep inputs. Measure real cold launch before deciding whether the wire needs any additional progress. Keep the existing admission marker after successful reservation. Do not lengthen a deadline or count an eventual reconnect as a pass. This review retains the original owners and test scope.

### Retained interaction review

The first independent move with an active index missed the motion budget. A 35-event trace spent 88.7 ms invalidating unchanged ordered membership, 325.3 ms submitting positions and 1,104.7 ms in frame completion. Native batch partitions currently exclude every Graphics, including declared transform-only containers. Verify the same ordered layout and exact coordinates for both semantic container representations. Continue to exclude ordinary painted Graphics. Do not translate any document parent to simulate descendant movement. Keep all per-element writes, stationary siblings, mixed movement, masking and the native snapshot contract. A repeated frozen membership may reuse outstanding invalidation only until the next read or membership change. Validate those limits using work counts. Leave selection overlay computation unchanged.

The measured 183 MB handshake included 2.24 seconds for validation and encoding plus 2.43 seconds before client receipt. Distinguish a validated encoded reply from the start of the storage response, admission, delivery and decode. Keep wire progress exact and one-way. Require the same worker to reach the live document with neither timeout nor reconnect. Changes to the internal control protocol require deploying both endpoints together. The persisted document and publication frame formats stay unchanged.

### Selection reuse and handoff review

In a 121-input trace a second gesture read 25,220 metadata records for a parent scope already resolved by hover. The native candidate path also converted projected nodes to IDs and looked the nodes up again. Use the existing scope resolver on the live selection and retain its result for the gesture. Keep an additive gesture's original membership. Reuse projected nodes for picking and require the correct ancestor path without reverse lookups. Preserve document order for area consumers. Check that stable pointer membership does not cause array copies and that invalid or replaced scopes do not authorize more targets.

The 40,000-vector diagnostic measured 10.36 ms per move event and 8.50 ms per frame, including 5.38 ms in the separate selection overlay. Recheck object identity across repeated immutable engine submissions without suppressing validation of any coordinate. Retain direct, reordered and mutable batches. Re-test with uninstrumented timing and record any unresolved limits. Keep selection bounds and transaction work outside this change.

### Inspector subscription review

Chrome sampling on the deep sweep still showed the geometry input subtree rendering on membership updates after point and scope reuse. The position, dimension and rotation fields already subscribe to their values. Compose these controls above the selection-dependent section, retain live type and size policy, extension slots and text behavior, and exercise a membership change without a parent rerender. Check field updates separately, including a change to a frame selection. This stays in P6 and does not change the shared inspector, overlay or data contract. Repeat the full sweep and native movement on the same document.

### P0–P7 review record

The implementation is local. Functional evidence and the performance decision are independent. The sustained 60 Hz target remains open. All measurements below are observations in desktop Chrome on one development machine.

| Step | Change                                                                                                                                                                | Verification                                                                                                                                                                                             |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0   | Use the existing input and hover requests with passive engine events disabled for Design. Preserve the contact and leave lifecycle.                                   | A pointer move requests one native scene pick. A press, area drag and release request no additional point pick. Touch, pen and modifier handling remain covered.                                         |
| P1   | Read the frame's authored rectangle independently from its children. Require enclosure for a direct frame marquee hit.                                                | A partially covered empty frame does not match. An unclipped negative-position child still matches. Moving the child does not measure the frame again in an interaction query.                           |
| P2   | Only a hit on an actual descendant can promote a nonpainting group.                                                                                                   | Ordinary and deep hits, nested entry and empty space use the same hierarchy contract. Selected bounds remain with the separate owner.                                                                    |
| P3   | Freeze the starting scope on the first qualified sample. Read current permission and visibility rows for each subsequent sample.                                      | Test additive selection, deep modifier changes, hierarchy replacement, lock changes, cancellation and unchanged results. Do not publish the same selection on release.                                   |
| P4   | Maintain workspace extents at the Render owner. Resolve shared transforms in document order, distinguish interaction geometry from content, and keep stroke coverage. | Verify retained and fresh queries after nested changes. Check negative coordinates, transforms, removal, order, visibility, paint-only descendants, disposal and camera movement.                        |
| P5   | Use the same spatial candidates for pointer and marquee. The engine still tests paint, masks and native stacking.                                                     | Verify candidate handles and their ancestors without reverse ID lookups. Unregistered engines do not receive picking metadata. Immutable order can be reused while every coordinate is still validated.  |
| P6   | Reuse the live selection parent scope and compose inspector controls above membership updates.                                                                        | An unchanged position control rendered once across three selections, previously three times. Header, dimension eligibility, no selection, custom fields and text appearance still update.                |
| P7   | Separate storage response, admission, encoding, payload receipt and successful validation in the existing bootstrap protocol.                                         | Verify strict ordering, deadline enforcement, cancellation and reconnection. A fresh three-copy launch reached 54,861 canonical and projected entries in 34.929 seconds. The previous startup timed out. |

#### Native pointer comparison

Use a 1728 by 915 CSS pixel viewport at DPR 2, fit the 40,320-node document described above, then allow two frames to settle. Start at 24% of the width and 22% of the height. Move one eighteenth of a 51.6% by 52% sweep, then advance the remaining distance in 121 native pointer samples. Repeat with Meta held. For the cross-canvas hover use 121 positions from x = 410 through 1130 in six-pixel steps at y = 456.25. Single-event latency ends at the message task after an animation callback. The continuous rate uses 120 actual input intervals. A browser callback does not prove a new image was presented.

| Observation                               | Earlier local baseline | Ordinary selection | Deep selection |
| ----------------------------------------- | ---------------------: | -----------------: | -------------: |
| First hover, ms                           |                   82.5 |               34.3 |           17.1 |
| Area press, ms                            |                    8.0 |               14.9 |           14.2 |
| First area update, ms                     |                  434.5 |               17.8 |           17.8 |
| Region work inside first update, ms       |                  321.9 |                0.3 |            0.4 |
| Native content reads on first area update |                 40,320 |                  0 |              0 |
| Order visits on first area update         |                120,921 |                  0 |              0 |
| Area input rate per second                |                   26.0 |               57.6 |           34.0 |
| Area input p95 interval, ms               |                   67.4 |               16.8 |           50.1 |
| Region work over 121 steps, ms            |                  900.6 |              237.8 |          293.0 |
| Selection submissions                     |                    121 |                  3 |            121 |
| Final membership                          |           23,094 mixed |          3 parents |  25,220 leaves |
| Release, ms                               |                   27.5 |               11.8 |           18.6 |
| Hover samples per second                  |                   17.4 |               60.0 |           60.0 |
| Native scene picks over 121 hover samples |                    242 |                121 |            121 |

The old membership mixed levels. Compare identical gestures separately from the number of selected objects. The first query reuses work now performed during scene admission. Index construction is not free. Repeating the empty-start gesture after clearing the new selection took 17.3 ms. Clicking within the selected parent bounds can instead begin a movement and is excluded from the repeat measure. The original repeat took 103.0 ms.

For the 40,320-node navigation diagnostic, the local continuous navigation probe offered 300 native wheel samples over five seconds in each direction. Chrome delivered 296 pan and 297 zoom samples. Submitted frames averaged 56.81 and 58.80 per second. Callback interval p95 was 19.8 and 17.3 ms. The worst intervals were 111.6 and 75.6 ms. Idle submitted no frames. Neither navigation published changes or uploaded vertex data. The earlier navigation reference used 18,287 elements and is not a comparable baseline.

#### Independent object movement

Preserve one stationary control under every parent, take the first 40,000 other vector IDs in document order, and drag from the center of the combined client bounds. Send 121 native samples from an offset of (8, 5) to (248, 125) in increments of (2, 1). The first move ends at the first completed render. Release and history include observation of the following frame. Each run required 121 distinct completions, 40,000 moved vectors, 19 stationary controls and 80,000 changed fields on each of the action, undo and redo. Check every coordinate after both history operations.

| Run                                             | Completions/s | Interval p95 | First move |     Commit | Release |  Undo |  Redo |
| ----------------------------------------------- | ------------: | -----------: | ---------: | ---------: | ------: | ----: | ----: |
| Prior reference                                 |          23.8 |         64.1 |      168.6 | unrecorded |   239.7 | 295.6 | 226.4 |
| Before inspector composition                    |          29.4 |         35.8 |      153.7 |      216.7 |   247.9 | 284.1 | 201.7 |
| After inspector composition                     |          25.3 |         42.3 |      230.1 |      347.6 |   380.0 | 301.9 | 221.3 |
| Fresh service process                           |          29.1 |         36.6 |      419.6 |      310.5 |   344.1 | 290.9 | 226.5 |
| After isolating interaction and content extents |          28.0 |         49.2 |      183.7 |      384.4 |   419.0 | 312.7 | 237.1 |

Times are milliseconds. These runs show a throughput improvement and substantial cold-path variability. Release regressed in both the post-composition and fresh-process runs. The table gives individual observations, without attributing their differences to the inspector. In a diagnostic run with phase observers enabled, a move event averaged 10.36 ms and a render flush averaged 8.50 ms, including 5.38 ms for the selection overlay and 3.02 ms for native rendering. The instrumented release reached 1,925.6 ms, including 504.2 ms in shared delivery indexing. Keep that outlier visible. Do not infer that the overlay alone accounts for all latency. Recheck this trace after the separate bounds change. The transaction and history owners were not changed here.

### Final interaction isolation review

A content inspection followed by an edit and a pointer query must not force aggregate content measurement during picking. Check both request orders. Share membership, affine transforms and document order, materialize each kind of extent only on demand, and leave the other kind pending until its next read. A second index is allowed only when the scene actually has both consumers. Reject removed objects and stale entries in either order. Recheck the single-purpose case against the same native input workload.

### Final verification

The last run preserves the first paired observations above. The following measurements repeat the identical native sweep after separating dirty interaction and content extents. CPU idle on the host reached 4.62% during this verification. There is no isolated attribution for elapsed-time differences.

| Metric on 40,320 nodes              | Earlier baseline |  Ordinary |          Deep |
| ----------------------------------- | ---------------: | --------: | ------------: |
| First hover, ms                     |             82.5 |      32.5 |          18.7 |
| Area press, ms                      |              8.0 |      14.8 |           7.9 |
| First area update, ms               |            434.5 |      19.9 |          19.0 |
| Region work inside first update, ms |            321.9 |       2.0 |           0.7 |
| Native area inputs/s                |             26.0 |      49.7 |          34.8 |
| Input interval p95, ms              |             67.4 |      33.3 |          50.0 |
| Region work over 121 steps, ms      |            900.6 |     308.1 |         286.0 |
| Selection submissions               |              121 |         3 |           121 |
| Final membership                    |     23,094 mixed | 3 parents | 25,220 leaves |
| Release, ms                         |             27.5 |       8.6 |          14.3 |
| Native hover inputs/s               |             17.4 |      58.5 |          59.6 |

The first ordinary update made zero native content reads and zero document-order visits. The repeated empty-start observation measured 39.0 ms including 3.1 ms in region work. The worst ordinary input interval was 282.5 ms. Deep selection spent another 498.7 ms submitting 121 membership changes over the trace. These input rates do not measure display refresh. Moving a child after measuring content left content pending during picking, and the next content read observed the change. That contract passed in both query orders.

All 121 native movement completions retained 40,000 independent vectors, 19 stationary controls, 80,000 changed fields per operation, and exact undo and redo. Release through the following frame increased by 179.3 ms from the prior reference. In the last 419.0 ms observation the synchronous commit accounted for 384.4 ms. The remaining 34.6 ms includes browser scheduling. Timing alone cannot localize the regression to a specific change.

A separate fixed-rate check before the last query isolation offered 241 movements over 4.0 seconds at 60 Hz. Chrome delivered 174 trusted samples and 148 distinct movement completions. First completion took 268.3 ms. The observed rate was 39.14 completions/s from the first completion and 36.78/s including startup. Interval p95 was 37.1 ms. Commit was 1,002.0 ms, release was 1,060.2 ms, undo was 394.5 ms and redo was 259.2 ms. This check uses independent input scheduling. Do not compare it as a direct speed ratio against the sequential pointer run.

The frame-paced 8,407-vector scenario on the 18,287-element document repeated at 60.0 and 59.0 completions/s with p95 of 16.7 and 16.8 ms. Release observations were 70.7 and 126.2 ms. This smaller sample does not meet the large-document gate by substitution. Three connected startup checks on the 54,861-node document took 34.929, 35.233 and 43.186 seconds. Both counts matched on the final cold start. Completion fixes the startup failure and leaves startup cost visible.

- Scoped checks passed for 80 Render, 54 Pixi, 94 Design, 15 inspector, 132 collaboration and five server cases. The browser checks covered 110 distinct functional cases and the large drawing movement case. One test originally read a different storage directory from the isolated server. It passed with matching test and service directories. A final 25-case selection rerun passed after extent isolation. Reruns do not increase the unique count.
- Affected package builds, Design source type checking and scoped checks for 13 test files passed. The broader nonstandard TypeScript check also included unrelated test fixtures with existing errors. Browser logs included Pixi bind group disposal warnings. Their origin is unverified.
- The 60 Hz target remains open. The measured move and flush span 18.86 ms before browser overhead. The 5.38 ms overlay average includes the separately owned selection geometry. Repeat after that change without disabling the overlay. Measure the synchronous 80,000-field commit separately before proposing any change to the transaction owner. No delivery or history work was removed.

### P5 follow-up - validate partition work independently

A fresh Chrome sample of the same 40,000 independent vectors placed 254.3 ms of a 314.6 ms release commit in the existing property handoff, including 159.0 ms of owner mutation preparation. The region counter did not fire during release. After history replay the next pointer query refreshed 40,000 bounds. Record this separately from release. Transaction, history and the separate selection overlay remain outside this iteration.

In a separate 121-input measurement, 301.15 of 304 complete render partitions on average underwent a native translation per update after the first. The native layout step averaged 4.73 ms. The engine already owns the ordered native children and restores individual coordinates before independent edits. Every translated block currently rereads the same local coordinates from all of those objects.

- Recheck the opaque engine position contract in the existing partition owner and its focused tests. Retain unchanged native local coordinates only while that complete partition is translated. Preserve absolute validation for every submitted target and every numeric axis. The layout must never borrow caller numeric storage.
- Exercise individual changes, partial selection, changed order, nonuniform absolute targets, replacement, disposal and a return to uniform motion. Count reads on repeated complete motion and writes when replacing every coordinate. Invalidate only the affected partition on an independent edit. Preserve native geometry and avoid a transient rewrite of obsolete coordinates.
- Require a failing work-count test before editing the adapter. Run the existing partition and engine tests, the package build, focused type, naming and lint checks and the connected native gesture with exact control, history and field assertions. Compare like-for-like owner measurements as well as overall throughput. Revert any new complexity without measured benefit.

Self-review confirmed that individual engine position commands restore through the partition owner and structural edits invalidate the layout. Complete membership is proven by identity before translation. No change to scene data, selection membership, public handles, engine commands, history, timing limits or other Apps is authorized. An unchanged absolute target must still be checked. A faster native partition step cannot by itself certify sustained frame rate.

### P4 follow-up - first pick after an edit

The first pick after move and history measured 55.9 ms of sampled picking work. The current region traversal passes a parent matrix only if that parent is in the current traversal. Independently edited siblings therefore read the same ancestor again even when the workspace matrix is current. The existing query already owns that transform.

Require zero repeated parent transform reads on a sibling-only edit. Cover child-first invalidation followed by an ancestor transform change in the same turn. Preserve fresh identity order, removal, reflected and rotated geometry and the previous case where an unchanged parent transform has a dirty child. Visit pending ancestors before their dependents using the existing query queue. Do not scan unrelated document branches or move this work into the input path. Scope is the existing region query and its tests. Check the Render build, focused owner tests, placement and browser movement checks on the same connected fixture. Compare work counts first and profile pick latency separately.

Review found that unconditional parent reuse would consume a stale transform if a child were queued before its ancestor. Resolve this dependency explicitly. Interaction and content consumers continue sharing transforms. Keep all prior owner exclusions in force.

### P4 follow-up - moving live index entries

The ancestor regression passed, but sampled post-history picking still took 68.0 ms and visited 40,000 changed extents. Index replacement was deleting and inserting each identity, even for a move within its current cell. The index owns cell membership. Retain one location per live ID and update its bounds in place within the same cell. On a true relocation remove the old cell entry, retain occupied neighbors, and retire empty cells and levels. Share attachment checks across sibling roots in the same transform walk.

Limit changes to the region index, scene region query and their tests. Require failing work counts for repeated updates and verify moves across cells and levels, old-hit exclusion, caller isolation, edge contacts, occupied cells, detached roots and final removal. Review confirmed that the query owner sorts by document order independently of grid iteration. Re-run the direct builds, focused tests, native pointer check after replay, live selection and movement checks. Compare the same gesture with and without sampling. Keep the server deadline, picking accuracy and other workstreams unchanged.

### Selection integration revision

**Superseded in the current candidate.** The selection overlay once again
measures its own presentation geometry. The 2D UI Context no longer
registers a workspace selection rectangle. The integration steps and
measurements below describe the earlier candidate only.

The upstream selection bounds implementation is now available at b3c5cdc4a. This supersedes the earlier instruction to wait for its availability. Include the delivered Preset sources and owning tests with their documentation. Consume the existing UI Context rectangle in Design. The merged group layout already includes the local transformed-offset calculation. Remove the superseded overlay enclosure, its export and its cache-specific assertions. Preserve every unrelated local edit, branch, document and service. No merge, rebase, remote write or change to the other Apps.

1. Assert that a pointer expressed in client coordinates uses the current workspace rectangle and the existing client-to-workspace conversion exactly once. A null rectangle or a failed conversion cannot match. A press consumes the hover result. There must be no per-element bounds loop. Exercise deep nesting, selected gaps, same-size selection replacements, locks and actual motion.
2. Run the upstream bounds and overlay tests, verify the local group transforms, focused movement and hover tests and actual Design build. Inspect the served source before browser timing. Test native picking, drag preview, mixed selections, negative coordinates, history and the complete large document through the standard entry point.
3. Compare the same 40,320-node selection, native 60 Hz input and sequential pointer trace. Count bounds evaluations and affected rows. An isolated composition trial measured 66 completions for 241 offered moves. Locate any additional work at the integration boundary before considering further edits. Reject any optimization that hides updates or stale geometry.

Review confirmed that the new rectangle uses workspace coordinates, includes hidden and locked selection members and has no role in authorizing an edit. Keep existing move permission checks. Do not change the Preset's public selection rules or keep a second rectangle. The current Design input state retains only whether that sample was inside the current selection.

### Integration measurements

The local candidate includes the twelve Preset source and test files from b3c5cdc4a and the Preset reference. The pre-existing grouped origin correction is present in the incoming layout. Design reads the current UI Context rectangle, converts the client sample through the existing workspace API and carries only the hover result into the press. The per-selection overlay rectangle, its export and the Design per-member fallback are gone. No new public contract is needed.

Four movement cases failed before the integration. The 21 movement and six hover cases passed after the change. The focused Design set including those cases passed 89 Node cases and five DOM cases. The six Preset files passed 66 cases. The 26 Chrome cases include negative coordinates, mixed hierarchy targeting, group history, touch and pen, selection and full drawing movement. Preset compilation, Design source type checking and a production frontend build passed. The two DOM files require a DOM environment. A supplementary check of the test sources requires ES2022 for the overlay assertions using Array.at. Preset production compilation excludes tests and still targets ES2020.

| Same 40,320-node document                      | Before the selection handoff | Delivered selection handoff |
| ---------------------------------------------- | ---------------------------: | --------------------------: |
| First ordinary area update, ms                 |                          6.5 |                         7.8 |
| Ordinary sweep inputs/s                        |                         57.1 |                        58.1 |
| Deep sweep inputs/s                            |                         39.6 |                        34.4 |
| Deep sweep selection work over 121 samples, ms |                        441.1 |                     1,048.6 |
| Trusted inputs out of 241 offered              |                          227 |                         163 |
| Distinct completed movement samples            |                          223 |                          96 |
| Completion rate after first frame, per second  |                         57.9 |                        24.6 |
| Completion interval p95, ms                    |                         18.9 |                        50.3 |
| First movement completion, ms                  |                        182.3 |                       162.5 |
| Commit from release, ms                        |                        262.1 |                       232.3 |
| Release to next frame, ms                      |                        294.9 |                       265.1 |
| Undo to next frame, ms                         |                        366.9 |                       618.2 |
| Redo to next frame, ms                         |                        223.6 |                       242.9 |

The table uses the fixed-rate native pointer run for movement and history. These are single observations. An earlier isolated overlay of the delivered sources yielded 66 distinct completions. The prior 39.14/s reference predates both the retained partition work and the selection handoff. Chrome can coalesce events. Frame-complete callbacks measure submitted work rather than physical display refresh.

The ordinary sweep made three submissions and selected three parents. The deep sweep made 121 submissions and selected 25,220 leaves. Region query totals were 220.5 and 221.2 ms respectively. Each hover crossing made 121 picks. Press, area drag and release made zero point picks. The first area sample had zero native content reads and zero document-order visits.

A second fixed-rate run on a fresh service delivered 164 trusted samples and 97 distinct completions, or 24.64/s after first completion. Its p95 was 51.5 ms. First completion took 148.3 ms. Commit took 222.7 ms and the next frame arrived at 256.0 ms. Undo and redo took 285.0 and 201.4 ms. The history variation is too large to infer an improvement.

With sequential browser acknowledgment the uninstrumented run completed all 121 moves at 29.76/s versus 28.76/s previously. Interval p95 was 37.3 ms versus 49.2 ms. First movement, commit, release through next frame, undo and redo took 206.0, 201.8, 229.7, 298.5 and 189.2 ms respectively. The first post-history pick took 94.3 ms and a repeat took 0.7 ms. These serial arrivals do not exercise back pressure from concurrent native input.

A separate instrumented sequential trace delivered all 121 moves, each with one selection computation over 40,000 live inputs. Its mean was 7.67 ms and p95 was 9.30 ms. A separate CPU sampling trace attributed approximately 426.5 ms of self time to transformGroupOffset and 279.8 ms to projectAxes. Parent transforms are repeated inside the union even for siblings sharing the same ancestors. A static traversal of the saved diagnostic document counted 19 direct parents and 21 distinct ancestors for 40,000 vectors, including the workspace. The accumulated ancestry length was 119,996. This is a hierarchy count. Binding stops if a computed ancestor is unavailable. Matching element counts do not prove an unchanged transform. The 19 unselected controls remained stable. Each command reported 80,000 fields and both history snapshots matched. The first pick after history read 40,000 changed extents in 127.6 ms. A repeat at the same location took 0.7 ms.

The original 18,287-element drawing moved 8,407 selected vectors at 60.0 completions/s with a 16.8 ms p95 interval. Commit took 72.2 ms and the next frame arrived at 79.9 ms. A fresh isolated service reached connected status and 54,861 canonical and projected elements in 30.87 s. Loading the same full document on a service after two movement documents also succeeded in 29.50 s. Previous fresh observations were 34.26 and 43.73 s. Repeated large loads on a single service previously stalled at different startup stages. A fresh run alone cannot establish reliability under repeated loads.

### Other measured costs before the selection handoff

The retained Pixi partition check reduced average position application from 4.73 to 0.88 ms across 120 warm moves. The p95 changed from 5.3 to 1.7 ms. Initial preparation increased from 41.6 to 56.9 ms. The retained local coordinates cost two doubles per grouped child. The diagnostic observed 304 groups and 2,002 direct targets. Individual writes, partial changes, replacement and nonuniform input invalidate the relevant mapping. The region query now shares ancestor transforms and the spatial index reuses same-cell membership. The measured first post-history query still processed all 40,000 changed extents.

The complete sustained 60 Hz gate remains open. The smaller movement run cannot substitute for the 40,000 independent targets.

### P4 and P6 review - repeated notifications during input

A CPU sample of the 121-step deep sweep showed 789 ms inside projection refresh, 262 ms inside ancestor binding and 359 ms in development React component logging. Inclusive samples overlap. A separate production-mode bundle used the same entry and existing test modules as additional build entries. The isolated socket origin matched the preview URL. The first startup with the wrong test origin was rejected and excluded. The confirmed production-mode document delivered 58.1 ordinary and 39.4 deep inputs/s, 3 parents and 25,220 leaves. Deep selection writes consumed 1,075.7 ms, with 227.5 ms of region queries. In another document, 150 native moves resulted in 72 completions (18.5/s) from 241 offered inputs. This diagnostic still missed the budget without development React. Keep the delivered Preset and UI Context algorithms unchanged pending review.

Render's region query receives the moved subtree and then a second notification for the same ancestors when local content is evicted. Each member also rechecks its ancestry even when consecutive or interleaved siblings share it. Limit the revision to Render region invalidation, the calling runtime and focused tests. Keep fixed interaction geometry independent of descendant content. Preserve direct edits to a parent that is already affected by a child. Preserve the last independent content read between batches. Use only per-call ancestor state and the existing pending region lifetime. Retain attachment, paint-child promotion, disposal, visibility and independent workspace handling.

Verify the current work counts before editing. Require no duplicate region notification when positions change again before a region query. Count one ancestor geometry policy evaluation per affected ancestor per batch. Verify sibling ordering, shared ancestors, child-first input, changing parents, removal, retained content after a repeated measurement, independent queries and equivalent final hits. Run the focused region and Render runtime tests, package build, lint, naming and real Design movement and selection checks. Compare actual invalidation work and complete frames separately.

Review found that local engine bounds may be read even without a region query. The existing region handoff cannot suppress local eviction. Removal needs a content notification before a forgotten node is released. An ancestor visited as a dependency can still be a directly moved root. No changes to app input, geometry data, native adapters, selection publications or history are required for this revision.

### P4 iteration - lifetime of local eviction

The first revision reduced the common ancestor policy from eight calls to one, but sampled position invalidation increased from 47.5 to 71.5 ms over 121 moves. A separate boundary trace measured 4.0 ms on the initial invalidation and 52.1 ms over the next 120. Region notifications took just 0.3 ms of those 52.1 ms. All 120 repeated writes had the same immutable membership. No local content measurement ran during those writes. Reconstructing the local eviction set on every write was unnecessary.

Keep the two lifetimes independent. The local content owner can recognize already evicted immutable inputs until a new local measurement populates the map or a structural or binding edit changes the ancestor path. Do not retain any nodes or bounds on behalf of this decision. Mutable lists have no valid reuse identity. Continue to notify each active region query and accept every engine update. Test the repeated parent visits, read between writes, intervening region query, changing list, reparent, independent scenes and existing invalidation checks. Repeat the same 121-move diagnostic and 60 Hz native trace. Review confirmed the local map is populated only by successful content measurement and the engine binding revision alone does not cover same-runtime reparenting.

### P6 follow-up - Fill selection input

Design Fill receives a Set from the existing element selection subscription and eagerly converts every member to an array for future edits. The display needs the selected count and the sole owner when that count is one. The current Fill APIs already resolve the ordered target IDs on demand. Limit the change to the Design Fill section, its internal row and interaction arguments and a focused test. Leave the public commands, selection, mixed state, gradients, transaction grouping and edit validation unchanged. Preserve the exact selected membership attached to the displayed controls. Do not add a cache or query a different owner on click.

Check that rendering mixed or present Fill rows does not enumerate a multi-selection. Confirm the live owner changes after same-size replacement. Verify ordered targets on add, remove and edits, and keep the single-owner controls working. Require a red regression first. Recheck the property panel, fill behavior in Chrome, area and movement workflows and the app build. Review found that copying a full selection into a component prop is unnecessary. Only the command boundary needs the ordered array.

### P4 and P6 verification on the integrated candidate

The region regression first observed eight shared ancestor policy checks for an interleaved input with a directly moving parent. The final result is one. In a separate trace, the first invalidation took 4.2 ms (previously 4.0 ms) and the subsequent 120 invalidations took 0.5 ms in total (previously 52.1 ms). All 121 independent movements and both history operations matched. The runtime retains only weak identities for immutable batches. New local content measurements, structural changes, lifecycle teardown and binding changes invalidate that information. Mutable inputs are evaluated on every call. The region owner continues to receive each batch and retains its independent invalidation lifetime.

Fill rendering no longer copies the selected ID set. Two focused work assertions failed before the edit and now pass, including same-size membership replacement. A Fill action still materializes an ordered array at the existing command boundary. The affected eight Render files passed 152 tests and the two inspector files passed eight tests. The 26 interaction and ten Fill browser cases passed. The Render and Design production builds, scoped type checks, naming, ESLint and formatting checks passed. The frontend build retains its bundle size warning. No other App was part of this comparison.

| 40,320 nodes, development server             | Delivered selection handoff |  Latest |
| -------------------------------------------- | --------------------------: | ------: |
| First area update, ms                        |                         7.8 |     6.7 |
| Ordinary sweep inputs/s                      |                        58.1 |    57.6 |
| Deep sweep inputs/s                          |                        34.4 |    38.1 |
| Deep sweep selection work, ms                |                     1,048.6 | 1,030.1 |
| Native inputs out of 241 offered at 60 Hz    |                         163 |     160 |
| Distinct completed samples                   |                          96 |      93 |
| Completed movement samples/s after the first |                       24.57 |   23.69 |
| Movement interval p95, ms                    |                        50.3 |    64.2 |
| First movement completion, ms                |                       162.5 |   141.7 |
| Commit, ms                                   |                       232.3 |   211.3 |
| Release through next frame, ms               |                       265.1 |   242.5 |
| Undo through next frame, ms                  |                       618.2 |   274.7 |
| Redo through next frame, ms                  |                       242.9 |   199.0 |

These are individual observations on a shared machine. Earlier intermediate fixed-rate runs ranged from 16.69 to 27.74 completions/s. The final rate including first input was 23.10/s and the longest interval was 112.0 ms. The 121-step sequential trace finished 121 updates at 28.77/s. Its first movement, commit, release through next frame, undo and redo took 181.9, 259.7, 288.8, 293.5 and 188.9 ms. The first post-history pick still read 40,000 extents and took 133.6 ms, then 0.9 ms on repeat. Each movement run verified 40,000 moved vectors, 19 stable controls and 80,000 changed fields per operation. A separate full 101 drawing completed 120 updates on 8,407 selected vectors at 60.0/s, p95 16.7 ms. The 54,861-element document reached matching canonical and projected counts and connected status in 31.62 s. Sustained performance on the larger selection remains below target.

#### Direct function counts

Chrome precise coverage was limited to counting calls. Its timings are excluded from the rates above. Sampling was reset after the hover and between each gesture phase. The same 40,000 independent elements moved and 19 controls stayed fixed.

| Function                                    | Selection | Press | First move | Next move | Release |
| ------------------------------------------- | --------: | ----: | ---------: | --------: | ------: |
| bindAncestors                               |    40,000 |     0 |          0 |         0 |       0 |
| Projection dependency registrations (track) |    79,996 |     0 |          0 |         0 |       0 |
| measurePlanarBounds                         |         1 |     0 |          1 |         1 |       0 |
| projectAxes                                 |    40,000 |     0 |     40,000 |    40,000 |       0 |
| transformGroupOffset                        |   239,988 |     0 |    239,988 |   239,988 |       0 |
| Computed projection field additions         |         0 |     0 |     80,000 |    80,000 |       0 |
| Region attachment checks (contains)         |        13 |     0 |         32 |        13 |       0 |

The workspace path count above includes the root. Actual parent bindings stopped after 79,996 contributions. Each projects the origin and two axes. The persistent movement cost occurs inside one union per sample. The overlay on release only reads the completed result. The integrated selection implementation is unchanged in this iteration.

#### Computed update and UI delivery

Two separate instrumented Chrome runs used the same 40,320-node hierarchy, 40,000 independently selected vectors and 19 stationary controls. Each delivered 121 sequential pointer movements. Method wrappers captured synchronous inclusive durations. Precise coverage was disabled. The first update is reported separately. The remaining 120 samples supply the means and p95 values. These traces measure CPU boundaries and cannot replace the native fixed-rate test.

| Measurement                                        | Horizontal and vertical | Horizontal only |
| -------------------------------------------------- | ----------------------: | --------------: |
| Fields per commit, undo and redo                   |                  80,000 |          40,000 |
| First updateLocalComputedData, ms                  |                   132.9 |           100.7 |
| Subsequent updateLocalComputedData mean, ms        |                   22.22 |           17.79 |
| Subsequent updateLocalComputedData p95, ms         |                    26.7 |            19.5 |
| Subsequent updates exceeding 16.67 ms              |                 120/120 |         114/120 |
| Mean invalidateUpdateBatch, ms                     |                    3.66 |            2.80 |
| Mean projection flush, ms                          |                    8.57 |            7.61 |
| Mean selection bounds computation within flush, ms |                    8.51 |            7.57 |
| Mean engine position update, ms                    |                    1.42 |            0.78 |
| Mean Render flushFrame, ms                         |                    3.49 |            2.52 |

Each movement delivered a single batch with the changed keys. Ancestor dependencies cause the projection to traverse the batch. Field additions coalesce into a set before a single flush. Invalidation and flush together accounted for 55% of the synchronous two-axis update. The bounds computation accounted for 38% of that update and is included in the flush. Do not sum nested durations or interpret these measurements as expected savings.

Only selectionBounds notified subscribers, once per movement, among the ten observed properties (selectionBounds, x, y, width, height, rotation, elementSelection, elementDataMap, fills and strokes). The horizontal run also observed typography. It was evaluated 121 times because its registration accepts every computed change. Its multi-selection guard returned null with no notifications. The horizontal run did not evaluate y. Both runs confirmed the expected moved and stationary counts, one action followed by one undo and one redo, and exact restored and replayed positions. The twelve upstream Preset source and test files still match b3c5cdc4a. The sustained 60 Hz target remains open.

### Parent transform reuse - Design performance verification

Continue P3–P7 on the integrated selection implementation. Keep the existing event, API, membership, geometry, history, overlay and persistence contracts. Only change Preset's internal planar input binding and measurement and the directly affected tests. Inspect the existing selection tests, geometry helpers, UI Context dependency delivery, Render and Design input handoffs. Keep other Apps and Selection unchanged. No remote operations.

1. Prove redundant work with formal tests. Count parent pose reads and dependency registration for siblings and separate branches. Compare against sequential point transforms, including asymmetric scales, reflections, rotated and skewed shapes, ellipses, negative coordinates, invalid geometry and hierarchy edits.
2. Resolve each ancestor once per input binding. Share live ancestor references and register dependencies once. A membership or hierarchy refresh must rebind even at the same selection size. Preserve cycle rejection, missing parents, independent instances and release.
3. Compose planar transforms once per ancestor in one bounds measurement. Project both axes before taking extrema. Keep the direct group-content path independent of selection. Never reuse measured transforms across computed updates. Profile the direct costs before deciding on further work.
4. Run focused Preset and Design regressions, builds, naming, scoped lint and diff review. Compare cold, steady and post-edit native samples on the same 40,320-node document and verify actual changes, controls, undo and redo. Recheck ordinary and deep selection, a flat selection, the original drawing and the large connected document. Retain first-input, rate and tail latency evidence separately. Report remaining cost by owner. Do not change the workload or delivery contract to meet the target.

Review confirmed that Preset currently resolves each ancestor for each selected row. UI Context already defines the binding lifetime, and the workspace rectangle has a separate, shorter evaluation lifetime. Independent parent and child updates within one batch must both reach the union. A frame has authored geometry. A group has derived local content. Neither should acquire a new copy of element data.

Deferred selection work, outside this change: check complete immediate sibling sets on addition and represent a complete branch by its parent. Removing a covered member must restore the remaining siblings along the affected path and preserve unrelated branches. Define eligibility and the workspace boundary before changing membership semantics.

### Uniform field delivery to UI Context

The first projection revision reduced the measured mean bounds computation from 8.51 to 2.27 ms. The remaining 3.63 ms in invalidateUpdateBatch included expanding all row changes even when the applied batch already guaranteed the same fields on every row. The expanded view contains before and after values that dependency dispatch never reads. The fixed-rate native test still delivered 29.83 completed updates per second.

The scope now includes UI Context's generic uniform batch handling and its Preset handoff. Keep the method signature and use the upstream keys for every field, including custom ones. Collect direct keys once, dispatch tracked dependencies in input and key order even when a row participates in both roles, and flush at the existing boundary. No retained batch payload or mutable ordering assumption. Verify accessor counts, selection replacement, disposal, unrelated edits, overlapping input, reversals, changed fields, deferred flush and independent owners. Verify mixed and nonuniform changes continue using the existing detail path. Do not change Selection, Scene Tree or transaction flow.

### End-to-end review after expanding diagnostic scope

Design takes absolute workspace samples from the admitted gesture and publishes numeric fields. Core forwards those values. Scene Tree checks membership and computed ownership, applies the sample and supplies ordered rows with already established keys to synchronous subscribers. Preset delivers the applied rows to Render and UI Context. The former retains admitted state and schedules its own frame. The latter maintains selection and derived inputs. Release uses the normal property command and history. Undo and redo can reverse traversal. None of those stages permits omission of an event, selection change or visible update.

With shared transforms, one sequential trace measured 13.1 ms of warm synchronous work. Sample preparation took 0.36 ms, membership reuse 0.06 ms, and total delivery 10.90 ms. Delivery included Render at 4.81 ms (2.57 ms for submission including 0.93 ms in the engine), UI invalidation at 3.58 ms and UI flush at 2.46 ms. Frame flush averaged another 2.72 ms. On deep area selection, 121 samples spent 633 ms in selection commands, including 444 ms in projection refresh and 141 ms in its property computations. Combining the before/after event and selection representations would break their distinct contracts. Render's two records distinguish raw fallback from computed ownership, including shadowed fields and record patches. No deletion of either record is justified by this trace.

Proceed with the proven uniform dispatch correction first. The current tests observed three unnecessary detail expansions on four inputs. Bound any further investigation to these measured synchronous owners, their existing subscriptions, the real scheduled frame and Design's area input lifecycle. Require a failing work-count or correctness test, evidence on comparable real gestures, no additional public surface and a direct review of invalidation before retaining another change. Exclude changes to eligibility, selection membership, service contracts or independent products.

### Review of native flat-document costs

With uniform UI dispatch, a fixed-rate nested trace measured 0.61 ms of invalidation and 2.87 ms of frame flush. A flat trace measured 0.01 ms of invalidation but 10.70 ms of frame flush. The Design data was flattened by expressing the existing vector poses directly in workspace coordinates, preserving the drawing and 19 independent stationary controls. No application code participated in the conversion. In the first sample, only 181 of 312 complete native partitions retained their child coordinates. The adapter derived a candidate displacement from its first child alone. Floating-point subtraction can lose enough information to reject a displacement even when one exists for every child.

Limit the next change to the existing native partition translation calculation. Keep input validation, partial membership, immutable handles, ordering, individual edits, engine API, computed fields, scene graph and delivery untouched. A shared displacement must reproduce every absolute target exactly. Test cases where no single child's difference works, both signs, changing coordinate magnitudes, reversals, independent edits and genuinely unequal samples. Compare full and partial partition writes and native timing. Retain the optimization only if it eliminates proven repeated work and preserves observable geometry.

### Selection refresh work review

The latest instrumented 121-step deep sweep kept 25,220 leaves. Selection commands occupied 624 ms, of which projection refresh accounted for 432 ms. The projection fetched the same hierarchy table for every input. Fill and Stroke aggregation took 48 ms in total and allocated an array over the entire input before testing for disagreement. One CPU sample also showed substantial garbage collection. This is separate from drawing cost.

Use one hierarchy reference per dependency registration pass. Replace it on the next pass, including reparenting and same-size replacements. Compare aggregate lists in input order and stop only when the registered equality predicate or list length proves a mixed value. Keep the same output conversion, gradient and stroke comparison, empty state and selected owner. Test work counts, positive and negative cases, and repeat the Design sweep. Do not introduce a second hierarchy or a cache across frames.

### Binding lifetime and refresh iteration

The first follow-up sweep selected the same 25,220 members. Fill work fell to 0.8 ms but total projection refresh was 502 ms, including 147 ms of property computations. The selection command occupied 721 ms in total. A paired movement trace still took 10.7 ms per update and 2.9 ms per flush. It delivered 213 samples and only 152 distinct completions. Some updates ran back to back before a single flush.

Keep the existing input cadence, selection and history. Review of the current presentation owners identified two remaining sources of refresh work. UI Context walks an already unique set as though every source expanded a graph. Preset creates a separate basis for every input with identical parent and geometry type. Use a single expansion policy per refresh, an independent membership snapshot for direct inputs, and shared read-only basis objects for equal parent and type within a binding. Keep occurrence order, receiver binding, missing inputs, indirect parents, graph deduplication and disposal. Do not retain the hierarchy across refreshes. Verify refresh work and isolation with formal tests, then repeat the same native sweep and movement. Reconsider any change that increases total cost. Avoid changing Core, Selection and region filtering without a separate measured need.

### Render write ownership review

In the native movement profile, applying field rows accounted for 723 ms of self time and updating graphics positions for 488 ms. The generic mirror must preserve separate raw, computed and effective records. Their identities are stable only inside an admitted entry lifetime. Replacing or removing an entry already retires the order. The Scene Tree already supplies ordered identities and the current applied fields. The existing Render implementation resolves that same dispatch multiple times, then looks up both write records through each entry on every accepted frame.

In an isolated page, 80 interleaved iterations over the same 40,000 records gave 4.6 ms median per ordinary pass, 3.6 ms with bound record references and 5.3 ms with a field-major pass. All variants retained both records. This experiment measured only stores, without claiming an interaction rate.

Limit the revision to Render's existing field admission and retained writes. Resolve dispatch evidence once, bind record references to the existing mirror order, and use the same targets in either traversal direction. Keep row-first assignment and the original engine call, failure handling, shadowed fields, diagnostics and replay. Never retain values, change records or caller arrays. Clear the references with the order. Test custom fields, direction, changed owners, admission failure, rebinding and work counts before editing. Compare first and repeated samples, Render self time and total browser throughput. Reject the extra references if the integrated evidence does not support them.

### Design verification after the binding and write changes

The candidate keeps Selection and public contracts unchanged. A fresh dependency pass owns the hierarchy reference and per-parent geometry bindings. A bounds evaluation owns its matrices. Direct inputs take an independent membership snapshot. Expanded inputs still use graph traversal. Uniform batches notify every matching derived listener. Fill and Stroke stop only on conclusive disagreement. A retained Render order now holds two references per row and resolves dispatch evidence once. The order retires on entry replacement. Numeric values and event bodies stay with their original owners. Pixi retains a block transform only if adding it to every original position yields the exact requested coordinates. Partial blocks and unequal offsets take individual updates.

Trade-offs include two additional references per Render entry for the active ordered batch, a fresh membership snapshot during a projection refresh, and additional candidate checks for poorly conditioned floating-point differences. The Render order stores no second set of coordinate values. The extra work is bounded by the current binding or submission. A row-first experiment measured 3.6 ms median with resolved references versus 4.6 ms through entry lookups. The field-major variant cost 5.3 ms and was rejected. The integrated flat Render handoff mean moved from 6.95 to 4.28 ms in two instrumented runs. Nested handoff means were 4.80 and 4.63 ms. These single-run measurements do not establish an isolated speed ratio for the whole application.

#### Matched sequential pointer diagnostic

The same 40,320-element drawing moved 40,000 individual vector targets. All 19 stationary controls were checked. Both runs delivered 121 samples and 121 completions. Report the first sample separately and keep every following interval. Each action and replay covered 80,000 fields. Undo restored all starting positions and Redo reproduced all final positions.

| Metric                                       |   Earlier | Candidate |
| -------------------------------------------- | --------: | --------: |
| First completed movement, ms                 |     187.0 |     153.7 |
| First local computed call, ms                |     132.9 |      87.0 |
| Subsequent local computed call mean, ms      |     22.22 |      9.97 |
| Subsequent local computed call p95, ms       |      26.7 |      10.5 |
| Local calls longer than 16.67 ms after first | 120 / 120 |   0 / 120 |
| UI batch invalidation mean, ms               |      3.66 |      0.74 |
| Selection bounds mean, ms                    |      8.51 |      1.87 |
| Frame flush mean, ms                         |      3.49 |      2.66 |
| Completion rate after first, per second      |     27.24 |     56.47 |
| Completion interval p95, ms                  |      52.3 |      17.8 |
| Commit, ms                                   |     346.4 |     223.6 |
| Release to next animation callback, ms       |     378.5 |     256.3 |
| Undo to next animation callback, ms          |     397.5 |     260.9 |
| Redo to next animation callback, ms          |     218.1 |     180.7 |

UI invalidation and bounds are nested in local computed work. Commit is included in release latency. No durations in these pairs should be added together. Of the ten observed UI properties, only selectionBounds notified, once per sample. The replay measurements include scheduling variation and remain well above the frame budget.

#### Fixed-rate trusted pointer comparison

The independent driver offered 241 native moves in four seconds. Each rate starts with the first completed update. The number of distinct completions is also recorded so the startup interval stays visible. Both scenes check every target and stationary control, the field count and replay. The flat fixture expresses the same vectors in workspace coordinates. The production-mode runs were separate observations and have no matched earlier production build.

| Development run  | Delivered | Distinct completions | Updates/s | p95 gap, ms | First, ms | Commit, ms | Release, ms | Undo, ms | Redo, ms |
| ---------------- | --------: | -------------------: | --------: | ----------: | --------: | ---------: | ----------: | -------: | -------: |
| Nested earlier   |       160 |                  113 |     29.67 |        50.6 |     255.4 |      283.7 |       316.7 |    357.2 |    208.8 |
| Nested candidate |       230 |                  143 |     37.18 |        34.5 |     186.5 |      316.2 |       344.7 |    273.2 |    175.3 |
| Flat earlier     |       182 |                  109 |     29.67 |        51.3 |     392.6 |      244.6 |       274.3 |    285.4 |    184.7 |
| Flat candidate   |       225 |                  219 |     56.22 |        17.8 |     132.8 |      214.7 |       245.4 |    262.0 |    362.9 |

| Production-mode diagnostic | Delivered | Distinct completions | Updates/s | p95 gap, ms | First, ms | Commit, ms | Release, ms | Undo, ms | Redo, ms |
| -------------------------- | --------: | -------------------: | --------: | ----------: | --------: | ---------: | ----------: | -------: | -------: |
| Nested                     |       216 |                  209 |     55.77 |        19.6 |     282.5 |      409.6 |       442.7 |    459.7 |    211.9 |
| Flat                       |       233 |                  229 |     58.60 |        17.6 |     119.0 |      227.2 |       256.7 |    268.4 |    178.8 |

Nested release and flat redo regressed in the fixed-rate development comparison. In a separate instrumented nested run, redo reached 837.9 ms. The individual trials do not establish a stable latency improvement. Two controls on an empty page with only the native pointer listener and a pending-frame callback reported 46.76 and 60.01 callbacks with new input per second. No control cost is subtracted. The actual application also has material costs: some consecutive updates complete before the same rendering callback. A callback does not prove physical display.

#### Frame-paced and selection verification

The Design frame-paced drag procedure sends one canvas move after each animation callback using the existing message task. After eight initial moves it observed 120 completions across 120 intervals in both large scenes. Both measured 60.0 Hz with interval p95 of 16.7 ms and a maximum of 16.8 ms. The nested scene used 304 complete partitions and 2,002 individually updated objects. The flat scene used 312 complete partitions and 109 individually updated objects. The 18,287-element Taipei fixture also completed 120 frames in 2,000 ms with 8,407 moved objects, 16,814 committed fields and correct history. A scheduled callback alone does not establish displayed frame rate.

The native sweep had 121 samples and 121 completions. Ordinary selection ended with three parents and deep selection with 25,220 members. Neither down nor release picked again. Release issued no selection write. The development trace delivered 56.7 and 46.8 inputs/s. A separate production-mode diagnostic build delivered 56.3 and 57.6 inputs/s. Repeating area selection with one message task per display callback delivered 57.6 and 57.1 scheduled intervals/s. Deep selection refresh time across 121 samples was 432 ms before the refresh changes and 333 ms afterwards. The first ordinary sweep interruption is still visible. In a separate Chrome timeline the first selection command took 2.6 ms, including 1.9 ms of selection writes. The enclosing mouse event took 26.1 ms. Layout took 4.5 ms and a subsequent browser task took 38.1 ms. The trace did not attribute that whole task to a specific application function.

Full connected load completed in 33.09 s compared with a prior 31.62 s. Both the canonical and projected counts were 54,861 and the session was connected with nonempty bounds. No startup speedup is claimed.

Focused verification passed 94 Preset, 11 UI Context, 53 Pixi and 41 Render tests. Chrome passed 35 interaction, viewport and full drawing tests plus 25 selected appearance, shared edit and history tests. Scoped ESLint, formatting, package compilation, strict checks for the touched test sources, Design source type checking, a normal production frontend build and naming checks passed. The build still reports the bundle-size warning. The separate production-mode diagnostic build added test entry points to a local output only.

Review status: the fixed-cadence and selection measurements do not demonstrate sustained 60 Hz. Do not substitute scheduled input for native delivery. The local computation improvement does not resolve startup, first action, release, history or the cost of a late deep-selection sample. No Selection changes, pending input suppression, deferred transaction, benchmark-only runtime branch or remote operation is included.

#### Repeated history and frame timing

A separate trusted gesture used the existing phase observer and three complete undo and redo cycles on each scene. All 14 commits covered 80,000 fields. Each cycle restored and then reproduced every target position. Each history time starts at the API call. Release starts on pointer up. The commit timestamp comes from the committed status notification. The next animation callback is a separate observation.

| Scene  | Release commit / callback, ms | Undo commit / callback, ms                  | Redo commit / callback, ms                  |
| ------ | ----------------------------: | ------------------------------------------- | ------------------------------------------- |
| Nested |                 284.2 / 315.9 | 240.2 / 325.8, 188.9 / 228.1, 167.2 / 199.7 | 168.2 / 189.5, 140.9 / 160.1, 153.3 / 173.7 |
| Flat   |                 267.7 / 303.9 | 204.5 / 290.9, 174.9 / 212.5, 177.5 / 270.8 | 168.6 / 189.1, 157.6 / 178.0, 170.0 / 217.8 |

The release commit occupied about 90% and 88% of the two intervals. The slower flat redo from the comparison did not recur in these three cycles. The later traces do not establish the cause of that outlier. Storage and network callbacks for prior commands overlap later actions. Their elapsed times cannot be summed into the current action. The gestures recorded 57.60 and 58.38 distinct updates/s, respectively. The spread between repeated runs is material.

### P7 - repeated dependency resolution during native input

A fresh CPU sample over 214 delivered move events attributed 524 ms of self time to retained field writes, 379 ms to graphics positions and 152 ms to UI dependency routing. Values are statistical samples, not frame times. The two retained records have independent own-field, shadowing and before-image contracts. Keep both and preserve the engine acknowledgement before updating them. The separate release and three-cycle replay recording confirmed property relationship, component validation, projection and collaboration work. The active component lookup and reverse relation index answer different questions. Neither may substitute for the other.

Keep this iteration within UI Context's uniform field recipient lookup, Render's query-local ancestor checks, their focused tests and this plan. No change to Selection, document order, component authority, envelope shape, public signatures, or the number or timing of callbacks. The existing dependency registration and refresh own routing. Reuse derived listener lookup by ordered ID while rechecking the ID at each slot. Retain only the latest route without samples. Retire it on changed subscriptions, refresh and disposal. Ordinary cases with no derived inputs must still stop at the first direct match. For region queries use each ancestor's visibility and renderability only within one query. External enclosure predicates can change presentation, so discard prior decisions at each call. Keep direct visibility, attachment, enclosure and document order intact.

Before editing production code, require a failing count for stable and changed UI recipients and one for shared ancestor reads. Cover custom fields, reversed and replaced IDs, late subscriptions, focus changes, teardown, visibility flips, suspended presentation, deep paths and enclosure callbacks. Run the focused owner tests, compile the two packages, then compare actual movement and area samples with the same drawing. Verify history and the untouched controls. Retain only changes supported by work counts and browser evidence. Check naming, affected lint, formatting and the local diff. Review found no need to change the transaction journal, public APIs or selection rules for these steps.

#### Region order follow-up

Stable UI recipient routing reduced the measured average from 0.74 to 0.15 ms per warm sample. The first query revision reduced common parent checks from four to one but spent 264 and 265 ms in region queries across the two sweeps. The previous measurements were 267 and 238 ms. In the same region owner, test the cost of ordering the 1,450,600 inspected candidates across the deep sweep. The index owns one cell per member and the retained postorder already assigns one unique position per member. For dense results use one bit per document rank only if it costs no more storage than a rank per candidate. Keep sparse queries proportional to the result. Check all word boundaries, interleaved insertion, hierarchy reorder, visibility and exact sparse results. Reuse the resolved ancestor decision without traversal or temporary path writes on hits. No changes to membership, hit extents, geometric admission or document order. Recheck both native sweeps before accepting the change.

#### Position access and frame budget

The ordered query took 196 and 195 ms across the ordinary and deep sweeps and passed 28 region tests. Steady movement still spends CPU in the graphic submission owner. The current implementation writes each coordinate into the retained graphic and its mutable position point on every scalar and batch update. The vector strategy creates graphics through scalar assignments. Viewport consumers and some handlers use the point object. Both paths need the same accepted coordinates, including before attachment, after reattachment and after rejected engine writes.

Limit this step to RenderNode's position storage and the existing region and position cases. Keep the public read-only point access, point identity once requested, direct coordinate access, set notifications, order and acknowledgement. Keep the two writable state records for an exposed point. Do not allocate or write to an unobserved point during the ordinary scalar and bulk routes. Require a failing allocation and access count, then exercise mixed owners, one-axis samples, first and retained reads, rejected writes, detached owners and reconnects. Compare the same native and steady samples, not just allocation counts. Review confirmed this is local presentation state, unrelated to scene, publication, serialization or history data.

#### Pixi membership work

The native CPU sample attributed about 34 ms to establishing the initial layout and 6–7 ms to layout preparation per history command. In the existing partition owner, the first resolution reads parent links during separate membership and direct passes. A partly selected block can be inspected for restoration once per selected child. Exact inverse replay discards the entire previously admitted mapping. The adapter already invalidates this layout on append, removal, reordering and disposal. Individual writes restore affected block positions and clear the corresponding local coordinates.

Limit changes to PartitionPositions and its tests. Resolve each block once in the membership pass. Keep input order for direct operations, require exact complete membership, preserve child order for coordinate checks and never translate a partial block. When every member is the inverse of the previous order, reuse the previously validated partition and local-coordinate bindings with the new indices. Recheck every absolute coordinate and preserve duplicate input order, ownership and removal. Do not retain input values. Test block lookup counts for complete and partial blocks, forward/inverse identity, arbitrary permutations, duplicate members, edits between frames, disposal and fresh attachment. Replay both directions in Chrome against all target positions and stationary controls. Reject changes that only move work from one point in a gesture to another. No changes to Render Engine interfaces, document owners, transaction delivery or history representation.

#### Design UI review after P7 sampling

A new native profile showed an initial row relation update entering Element, ElementRowActions, icons and the layout registry even when a visible child only received a relation highlight. During a 121-step deep sweep the UI Items and inspector layout stacks included repeated appearance composition. Chrome also spent time outside sampled JavaScript. Attribute only verified work to the UI. The panel's geometry inputs already subscribe independently. The existing group relation reader and the selection subject own all hierarchy state.

Restrict this iteration to the Design layer row, its relation subscription, the inspector's appearance composition and their existing owner tests. Keep the group relation resolution, selection, order, metadata and direct hover and selection handling. A relation-only update must update the actual row annotation, background and inset while leaving the row's data, actions and icons alone. Direct selection, hover, disclosure, permissions, placement and pointer and keyboard behavior must remain observable. A change in inspector membership must keep the same geometry and appearance controls if their policy is unchanged. Preserve the existing subscriptions on controls for live field values and action targets. Cover switches to text, mixed membership, empty selection, replacement and same-size changes. Use normal child composition and store snapshots, without component memoization or mirrored state.

Self-review: changing the relationship computation, freezing actions or styling through a DOM ancestor would risk policy or custom placement. Do not do that. Require failing work counts with observable outcomes before implementation. Rerun focused Design tests, browser area and action cases, typechecking, naming, lint and production build. Compare identical native and scheduled workloads and retain slow samples. Preserve the explicit public Render point contract on review.

#### Render surface review

Review identified a public representation change from the lazy point. Position was an enumerable own property. Verify enumeration before and after first access, object spread and reference lifetime. Keep point creation lazy with a shared descriptor and avoid adding an enumerable backing field. Keep scalar and bulk writes independent of accessor execution before first use. Recheck startup, direct writes and replay. In the same review simplify the Pixi block admission loop by isolating its existing child-index proof. This must retain every admission and replay assertion.

#### P7 review of ordered region delivery

The deep native CPU profile attributed 92 ms to Design's area command outside its delegated calls and 77 ms to resolving membership during 121 updates. Production-mode traces still missed frames on deep input. SceneRegionQuery indexes each node once, the scene layer admits only the canonical instance for each label, and Render returns those unique IDs in document order. The application inserts every qualifying result into another Set and then copies it to an array. Direct hits are already unique. Only promoted ancestors can repeat, including a direct hit on a parent with matching descendants.

Limit this revision to Design's common area command and focused tests. Build the ordered candidate list once, remembering only targets that can be repeated. Deep admission returns the hit itself or nothing. A scoped hit can be an admitted parent, so retain deduplication across direct and promoted results in that case. Preserve live visibility and lock checks, the canonical command reader, complete enclosure for frames, additive symmetric difference, current selection order, unchanged input suppression and the same Core call. No changes to the Selection package or Core, no membership state across queries.

Verify the current command first. Require a failing count of redundant direct target insertions before editing. Include mixed parent and child hits, locked and invisible members, across-parent order, cumulative modifier toggles, missing initial IDs, unchanged membership and caller-owned hit arrays. Review the outcome against both browser scopes, stable drag and the current owner tests. Keep the effect separate from rendering, history and startup measures.

#### Input cadence controls

Separate serial Playwright command completion from delivered native inputs, application completions and browser animation callbacks. A prior empty-page experiment produced 215 distinct completions for 241 offered events, while a previous control produced 241. A browser animation callback alone is insufficient evidence that an input was processed. Keep the original serial and 60 Hz input measurements. Also offer the identical paths at 120 Hz for four seconds through trusted browser input, including the original endpoints and the first slow frame. Record coalescing, completion intervals and presentation callbacks independently. Run an empty control. For area selection finish the streamed sample after delivery settles, validate the final membership and absence of press and release picks and release writes. Never treat two inputs in one browser frame as two displayed frames. These observations complement, and do not replace, the original measurements.

#### P7 verification record before the streamed control

All rates below are observations on one shared host. Frames are distinct completion callbacks for delivered input. Idle animation callbacks and commands offered to Chrome are separate counts. The fixed input trial offered 241 moves at 60 Hz. Each data trial moved 40,000 independent vectors, kept all 19 controls fixed and verified Undo and Redo. The flat scene contains no common transform target. The release column includes commit.

| Native fixed cadence                              | Delivered | Completions | Updates/s | p95 gap, ms | First, ms | Commit, ms | Release, ms | Undo, ms | Redo, ms |
| ------------------------------------------------- | --------: | ----------: | --------: | ----------: | --------: | ---------: | ----------: | -------: | -------: |
| Nested after point changes                        |       226 |         222 |     58.14 |        17.6 |     209.7 |      227.8 |       255.4 |    277.0 |    175.0 |
| Flat after point changes                          |       229 |         227 |     59.03 |        17.6 |     180.7 |      235.1 |       266.0 |    287.6 |    189.7 |
| Nested partition instrumentation                  |       210 |         134 |     38.22 |        35.6 |     533.3 |      304.3 |       336.3 |    370.7 |    209.7 |
| Flat partition instrumentation                    |       200 |         188 |     48.90 |        32.9 |     184.3 |      365.1 |       399.7 |    274.6 |    176.1 |
| Nested development after UI composition           |       223 |         212 |     56.84 |        25.9 |     299.6 |      225.3 |       256.9 |    246.8 |    170.6 |
| Flat development after UI composition             |       216 |         210 |     57.73 |        18.3 |     387.9 |      235.4 |       265.1 |    260.0 |    196.4 |
| Nested production diagnostic after UI composition |       229 |         224 |     58.36 |        17.5 |     190.2 |      251.4 |       284.5 |    272.6 |    170.9 |
| Flat production diagnostic after UI composition   |       227 |         216 |     55.93 |        25.0 |     164.5 |      559.1 |       593.2 |    329.2 |    199.2 |

In the instrumented pair the engine resolved the layout once for the original move. No layout rebuild was needed in three subsequent Undo and Redo pairs, including inverse order. Each of the 14 commits carried 80,000 fields. Nested had 304 complete partitions and 2,002 direct entries. Flat had 312 complete partitions and 109 direct entries. The performance of the first sample and release remains variable. The slower release observations, including 622.5 ms in an earlier production diagnostic, are material.

On the 121-step sequential nested trace after the Design command change, 121 calls completed. The first took 242.9 ms including 152.9 ms in the local computed call and 106.6 ms in the engine position submission within it. Over the next 120 the local call averaged 9.22 ms, p95 9.8 ms and maximum 12.0 ms, including 0.15 ms routing and 1.87 ms bounds on average. Frame flush averaged 2.73 ms. The completion rate was 59.41/s with p95 interval 17.9 ms. Commit, release, Undo and Redo took 248.6, 277.5, 274.9 and 189.4 ms. Scheduled nested input produced 120 completions at 59.02 Hz. The first post-history pick included 40,000 changed extents at 79.6 ms. The next took 0.8 ms.

The 121-step development sweep before and after direct ID delivery recorded ordinary 57.6 and 57.6 inputs/s and deep 43.1 and 47.7 inputs/s. Deep command time excluding the region read and selection write was approximately 177 and 125 ms across all samples. The command returned three parents or 25,220 direct members as appropriate. Neither press nor release picked. Release published no new membership. A preceding production-mode sweep recorded 57.6 and 55.4 inputs/s. These separate runs cannot establish a universal speedup. The connected large document reached 54,861 canonical and projected elements in 35.50 s before the final UI review. Transport was unchanged.

Review preserved the enumerable Render position field, point identity, late UI registration, every listener and the coordinate checks on each new frame. Work-count tests caught repeated route, visibility, allocation, layout, panel, row and set construction before implementation. P7 owner checks passed 13 UI Context, 69 Render, 52 Pixi, 60 Preset and 27 Design tests. Chrome passed 35 Design interaction and 25 appearance cases. The 23 direct region consumers from those interaction cases passed again after the last command edit. Repeated cases are not additional coverage.

#### P7 iteration - lifetime of ordered planar inputs

A production diagnostic with 481 trusted moves over four seconds delivered 366 nested and 460 flat inputs. The nested scene finished 163 distinct updates at 43.76/s and the flat scene 230 at 58.78/s. A blank control reached 59.99/s. Several input deliveries may precede a render. Ordinary and deep region gestures delivered 470 and 402 moves, with 234 and 203 completions respectively. No synthetic control replaces this result.

The shared parent transform is already evaluated once per bounds computation. However, its binding is still located through a WeakMap for every row on every input. A comparison using the current bounds function with 40,000 live rows over 120 timed iterations measured nested median 1.820 ms for per-row binding lookup and 1.084 ms for checked ordered inputs. Flat medians were 1.277 and 0.711 ms. This experiment tests only lookup and geometry. The actual per-frame computation includes new live coordinates. No cached geometry or parent pose is safe across edits.

Keep this slice in the existing Preset bounds registration and its work-count tests. The projection already owns an elements list per dependency refresh. Use its identity as a weak key. A one-shot list should incur no per-row indexing cost. On reuse, index binding references only, require the same row at the same position and retire the index at rebinding. Release shortened tails. The authoritative per-input binding continues to handle arbitrary contexts. Never retain elements through a strong last-selection reference. Keep the pure geometry signs, traversal and interfaces unchanged.

Self-review: require a failing lookup count for repeatedly evaluated input without changing visible coordinates or hierarchy. Test arbitrary ordering and replacement in a reused context, new binding on the same object, changed ancestor poses, shrinking lists, independent disposal and a fresh input list on each area sample. Rebuild Preset, then repeat the actual interaction, selection, history, connected startup, build and focused owner checks. Reject the index if no reduction in warm bounds work is observed. No input merging or change to Selection.

#### Ordered planar verification

The new work-count test detected two redundant binding lookups on two stable inputs. After the change it observed zero. It still reads the new values of both a leaf and a parent. New lists look up both rows, and changing the binding on the same row invalidates prepared slots. There is one row and one basis reference per slot of a repeated list, held through a weak key. No matrix, numeric field, rendered value or selection decision survives a measurement. The first evaluation of a new list uses the original resolver without populating row slots.

The Design sequential trace sampled 121 inputs and 121 completions, 40,000 live rows each time. Of ten UI subjects, only selectionBounds notified during input, exactly 121 times. No movement was applied to the stationary controls. The first call builds the owner bindings. Changes to first input and replay include other work and varied between runs.

| Sequential native measure             |   Earlier | Before ordered binding | Ordered binding |
| ------------------------------------- | --------: | ---------------------: | --------------: |
| First completed update, ms            |     187.0 |                  242.9 |           213.0 |
| Subsequent local call mean, ms        |     22.22 |                   9.22 |            7.60 |
| Subsequent local call p95, ms         |      26.7 |                    9.8 |             8.2 |
| Subsequent calls longer than 16.67 ms | 120 / 120 |                0 / 120 |         0 / 120 |
| UI route mean, ms                     |      3.66 |                   0.15 |            0.15 |
| Bounds mean, ms                       |      8.51 |                   1.87 |            1.52 |
| Frame flush mean, ms                  |      3.49 |                   2.73 |            2.35 |
| Completions/s                         |     27.24 |                  59.41 |           59.60 |
| Interval p95, ms                      |      52.3 |                   17.9 |            17.2 |
| Commit, ms                            |     346.4 |                  248.6 |           232.2 |
| Release to next callback, ms          |     378.5 |                  277.5 |           263.5 |
| Undo to next callback, ms             |     397.5 |                  274.9 |           520.5 |
| Redo to next callback, ms             |     218.1 |                  189.4 |           262.8 |

On a separate fixed-rate development trace the nested document delivered 222 inputs and 217 distinct completions at 57.39/s, p95 18.7 ms. First completion took 247.7 ms, commit 256.9 ms, release 290.1 ms, Undo 248.9 ms and Redo 164.1 ms. The flat document delivered 218 and completed 202 at 53.26/s with p95 33.0 ms. Times in the same order were 234.4, 354.6, 390.1, 316.2 and 185.4 ms. All six commits had 80,000 changed fields. The first pick after replay refreshed 40,000 extents in each scene. First and repeated pick times were 91.9 and 0.7 ms nested, 169.8 and 4.2 ms flat.

For the development sweep, ordinary and deep input rates were 58.6 and 51.1/s. Completion rates were 58.8 and 50.9/s. Each delivered and completed 121 samples. Deep selection refresh took 290 ms across the sweep compared with 307 ms before this change. The complete area command took 797 ms, including 200 ms of region reads and 480 ms to publish the selection. Only the first measure of each new membership list ran. No final selection write or press or release pick occurred.

Full connected load for 54,861 objects recorded the connected event at 15.15 s and the stable canonical and projected count with nonempty bounds at 35.58 s. The small original Taipei browser fixture contained 18,287 objects and moved the full selection of 8,407 objects. It reported a 42.5 ms first frame, 120 subsequent frames in 2,000 ms and release to the next callback in 78.3 ms, including 61.1 ms for commit. Undo and Redo restored and repeated the movement in 77.9 and 39.8 ms respectively. No browser errors were recorded for that fixture.

On this revision 222 focused tests passed across UI Context, Render, Pixi, Preset and Design, followed by 60 Chrome checks for Design. The normal Design frontend build, separate production diagnostic build, type checks, lint, formatting and naming checks passed. The production build reported a chunk size warning. No release, package publication or repository-wide CI was run.

#### Core command preparation review

A read-only native trace of 116 deep updates larger than 100 targets showed two runtime calls per request. The Preset runtime observer applied the immediate change during transaction registration. The subsequent Core application saw identical membership. For the last 30 updates (mean 22,107 members in the earlier trace), the measured Core setup before resolving the action averaged 0.583 ms. The two calls averaged 0.827 and 0.680 ms, within a total 8.107 ms for the Core command. The setup currently copies the selected Set into an array and reinserts that array into a Set before checking the length. Every one of these 116 changes had a different size. The copies do not supply new information for this comparison.

Use only the existing public Selection reader in Core's local command preparation. Compare against the canonical Set, then make the required ordered before-image only for a real command. Do not change the Selection package, its membership or grouping rules, the runtime application, replay or channel contracts. This is distinct from deciding which owner applies a shared payload. Removing either application without an ownership contract would affect standalone Core, direct events, validators, observer order or replay. Do not infer delivery from an option, count, object identity or the presence of Preset.

Self-review: Core receives a Set and runs the comparison synchronously, before publication. No live reference may escape the comparison. Check that unchanged membership in a different order never enumerates the current set and that a changed command still publishes an independent, correctly ordered before-image. Run the existing focused command, custom channel, rollback and replay checks plus Design browser selection and timing. No changes to transaction data, event sequencing or Selection itself.

#### Fixed and scheduled verification after the planar change

Two independent frame-paced runs each delivered 120 completion callbacks across 120 measurement intervals after eight initial moves. The nested scene measured 60.00 Hz with all 304 complete partitions and the flat scene 60.00 Hz with all 312. Both measured 16.7 ms p95 and 16.8 ms maximum intervals. The 2,002 and 109 remaining direct targets still received individual positions. This pacing supplies one sample per animation tick. It cannot prove native input behavior under arbitrary arrival times.

| Production diagnostic before the Core command change | Delivered | Completions | Updates/s | p95 gap, ms | First, ms | Commit, ms | Release, ms | Undo, ms | Redo, ms |
| ---------------------------------------------------- | --------: | ----------: | --------: | ----------: | --------: | ---------: | ----------: | -------: | -------: |
| Nested                                               |       218 |         211 |     54.37 |        21.1 |     146.7 |      245.7 |       277.0 |    253.3 |    165.6 |
| Flat                                                 |       232 |         229 |     58.60 |        17.5 |     117.2 |      208.3 |       239.0 |    240.9 |    155.8 |

In the nested run eight gaps were at least 25 ms. Four already had an input gap of at least 25 ms. Three others had an oldest pending input older than one interval by the next completion. These are observations, not causal attribution to either Chrome or the App. The flat run had one such gap and also a long input interval there. The native ordinary and deep selection sweeps completed at 56.7 and 49.8/s. In the last 30 deep samples median input-to-completion time was 15.4 ms and p95 was 17.9 ms.

#### Core lookup verification

The no-change command test first observed an unnecessary enumeration of current IDs. It now observes none and no transaction for reordered identical membership. The unchanged before-image and other 11 channel checks passed. Two independent browser profiles each captured 116 deep commands with more than 100 targets. In both traces every command changed membership size, passed the same requested array to both runtime calls, produced one change on the first and none on the second. Across the last 30 updates initial command preparation dropped from 0.583 to 0.027 ms. The entire command averaged 8.107 and 7.750 ms respectively. The residual second call averaged 0.723 ms after the edit. The second call is retained pending a decision on delivery ownership.

Profiled deep input rates were 46.5 and 48.6/s. A separate development run recorded 53.9 ordinary and 36.2 deep completions/s, with region and refresh totals of 310 and 425 ms over 121 deep samples. Both memberships and absence of extra release work were verified. Local timing variability prevents claiming that all stage costs improved.

#### Region scan review

The Core lookup production run completed 121 ordinary and 121 deep samples at 56.7 and 45.6 completions/s. The last deep sweep ended at 25,220 members. The delivery audit found that local delivery, deferred delivery and external channel updates share the same observer input. Do not infer delivery origin from identical IDs or delivery time. Preserve the runtime, replay, observer and Selection contracts in this slice.

The new deep profile attributed 103 ms of self time to visiting cells and 49 ms to the query loop. In the ordinary sweep the corresponding numbers were 162 and 89 ms. Concurrent machine activity was high. Use these times only to locate work. A separate 200 by 200 full-coverage index probe measured 240,016 reads of the same query coordinates for 40,000 checks. Both intersection and the enclosure policy recompute the same edges. The index already owns a detached rectangle for every insertion or relocation.

Scope this iteration to the Render region index, scene region query and their existing tests. Validate one snapshot before any scene work, derive the entry edges at insertion and reuse them across queries, and avoid temporary entry pairs during cell scans. Keep the existing public API, maximum-level arithmetic, negative coordinates, point queries, inclusive boundary contact, live presentation checks, callbacks and document order. No retained results, new scene mirror or selection changes. Verify an invalid query leaves pending geometry alone. Require red work counts before implementing. Review the index against mixed-extent brute force, relocation, failure and sparse cases. Compare repeatable dense and sparse scans, then repeat the native Design workloads and affected gates. Keep changes only if correctness and measured work support them.

#### Region storage iteration

The two work-count regressions failed as expected (520 coordinate reads for 81 inputs, ten width reads in the two-node scene). Both now pass. In a paired 40,000-entry Node run, per-cell forEach dispatch regressed dense scan time from 0.673 to 0.743 ms and a partial query from 3.47 to 3.97 ms. Iterating the original entries alone also left partial queries slower. The active Render contract preserves the multilevel index, exact geometry, stable ordering, mutable presentation checks, synchronous predicates and dynamic membership. Spatial lookup is the remaining owner. The deep Design profile covers 464,992 cell probes for 1,450,600 candidate checks. Creating a string address per possible cell also probes all rows of an absent column.

Replace the callback experiment with ordinary entry iteration. Use numeric x/y access in each level, retain the cell insertion order for full traversal, and skip all row probes for absent columns. The paired experiment with numeric lookup measured 2.08 to 1.17 ms for partial queries and 0.69 to 0.63 ms for dense queries. Keep one stored rectangle per identity. Cost includes a coordinate map per occupied column and an ordered reference per cell in place of string keys. Check sparse layouts, large finite coordinates, removals, empty and repopulated columns, same-cell updates and relocation between levels. Require failing absent-column work counts before the change. Use only the region files above. The previous timing and browser gates remain required.

Self-review: preserve the existing full traversal sequence even with interleaved coordinates, because an external predicate can affect later visibility. Preserve safe integer range checks and the original precision of width and height when choosing cells. Reject malformed inputs before touching a dirty scene. Re-run isolated head-to-head timings and Design samples with the same query admission rules. Exclude machine-specific timing thresholds from functional tests.

#### Region scan evidence

The missing-column regression first counted 69 row probes on an empty range and 69 with one occupied column. The new index visited zero and 23 respectively. All 31 region tests passed, including repeated bounds reads, negative coordinates, relocation, external callbacks, rejected input and ordering. The initial cell callback approach was removed.

The Design verification captured all 121 query rectangles and the current interaction index from a 40,320-element scene. The 40,303 indexed identities occupied 4,819 cells in 351 columns across ten levels. The previous and current implementations returned identical candidate arrays in the same order and checked the same 1,450,600 entries. The new index visited 444,180 cells compared with 464,992. Ten alternating passes in a single Chrome context measured 28.60 and 20.75 ms median for the entire set of scans. This is a 27.4% index reduction and about 0.065 ms per query. These measurements exclude presentation policy, sorting, selection and rendering.

For 40,000 entries in a separate Node comparison, partial range lookup changed from 2.495 to 1.230 ms, full range from 0.672 to 0.654 ms and reassigning all entries from 3.126 to 2.940 ms. A retained heap sample for 200 occupied columns was 16.65 and 16.31 MiB. A sparse horizontal line with 40,000 occupied columns used 16.64 and 23.68 MiB respectively. The column index trades extra maps in that distribution for skipping absent columns. No browser heap budget is inferred from the Node measurement.

| Production diagnostic, 121 delivered samples | Before range change | After range change |
| -------------------------------------------- | ------------------: | -----------------: |
| Ordinary completions/s                       |                56.8 |               52.2 |
| Deep completions/s                           |                45.4 |               48.4 |
| Ordinary input-to-completion p95, ms         |                 6.5 |                7.2 |
| Deep input-to-completion p95, ms             |                17.7 |               16.8 |
| Last 30 deep input-to-completion p95, ms     |                20.5 |               17.5 |

Independent runs had different scheduling conditions. The ordinary sweep had eight completion gaps of at least 25 ms, six with an input gap of at least 25 ms. The deep sweep had 28, with 26 corresponding input gaps. At 120 offered samples/s the new run completed 55.0 ordinary and 37.2 deep frames/s compared with 58.2 and 48.8 earlier. Both modes finished with exactly the expected 3 and 25,220 members. Neither release issued an additional selection command. The isolated improvement is too small to establish an end-to-end improvement.

At 60 offered samples/s the nested production run completed 201 frames from 221 delivered moves (53.42/s) and the flat run 221 from 230 (56.64/s). Both moved exactly 40,000 targets, kept all 19 controls fixed, recorded 80,000 field updates on each action and restored the correct snapshots after Undo and Redo. First movement, commit, release-to-next-frame, Undo and Redo measured 266.5, 278.9, 307.7, 254.2 and 168.5 ms for the nested run and 123.5, 291.6, 325.2, 274.5 and 185.8 ms for flat. No sustained native 60 Hz claim.

#### Current candidate verification

On the same revision, both frame-paced cases completed all 120 scheduled updates following eight setup inputs. Rates were 60.00/s, p95 and maximum interval 16.8 ms in each case. The original 18,287-element drawing selected and moved 8,407 targets, with 120 completed updates, p95 16.7 ms and maximum 16.8 ms. The larger collaboration document reported connected at 14.385 s and all 54,861 canonical and projected elements with nonempty bounds at 37.029 s. This does not establish a startup improvement over the earlier 31.62 s.

With sequential trusted input, all 121 events completed. The latest trace averaged 9.50 ms per subsequent computed update, p95 10.00 ms and maximum 13.60 ms. The earlier pre-optimization mean and p95 were 22.22 and 26.70 ms. Invalidation averaged 0.15 ms and selection bounds 1.63 ms. Frame flush averaged 3.04 ms with one 18.40 ms sample. These are nested timings. Only selection bounds notified among the ten observed UI subjects. The overall rate was 49.73/s. Each of the 18 gaps of at least 25 ms also had a long input interval. Three subsequent inputs exceeded 16.67 ms between delivery and completion. Input scheduling and application work can affect one another. An independent blank Chrome sample with 60 and 120 offers/s produced 59.35 and 59.75 callbacks/s with new pointer data. It measures the input cadence without any document work.

The focused checks passed with 237 tests (UI Context 13, Render 72, Pixi 52, Preset 61, Design 27 and Core 12) and 60 Design browser cases. The owner type checks, Design type checks, focused lint, formatting, naming and whitespace gates passed. The normal and diagnostic production builds completed with a chunk size warning. The formatter reported an ignored editorconfig option. Native input, release cost, history and startup remain open for review. The Selection package and parent membership rules are unchanged.

### Region invalidation and projection reuse - Design review

This follow-up continues the Design editor verification on 5b2db4b9b and its local changes. The Design maintainer owns closeout. The objective is to remove repeated region preparation after real edits without changing the result of any query. Scope is confined to the existing Render runtime, region query, internal geometry and index helpers, their tests and related documentation. Inspect the installed Pixi and Three query paths and the existing Preset as consumers. Preserve public contracts, selection, event ordering, drawing, history, permissions and persistence. No engine, App, dependency, delivery, or index replacement changes. Stop for local review before any rollout.

1. **P0 - Separate invalidation causes.** Follow accepted scalar and batch changes through the runtime. Separate pending transforms from independent local geometry and content damage. Keep the last query as the comparison boundary. Avoid remeasurement and index writes for unchanged workspace transforms, including an edit followed by its inverse without a query. An independent redraw, a moved paint child, changed ancestry, membership, visibility, or a second query purpose must still settle correctly. Preserve coalescing and dependency order.
2. **P1 - Reuse linear work.** Retain the existing workspace transform and reuse the linear extrema for each valid measured extent. Derive translated edges from current absolute placement using the same arithmetic and rounding as a fresh projection. Never accumulate deltas or relax comparisons. Revalidate changed geometry, linear transforms and dependent descendants. Keep state bounded to the query, retire it on removal, replacement and disposal, and measure the retained cost. Preserve the current grid and its ordering semantics.
3. **P2 - Isolated experiment only.** Compare exact per-entry relocation with shared translation of fully eligible regions on the same captured Design geometry. Include partial, reversed and mixed moves, floating point boundaries and subsequent edits. Count eligible regions and members, check identity and edge equality against independent results, account for admission, query and memory costs, and reject any shortcut with mismatches. No experiment code or alternative spatial structure ships in Render. Defer P3 until review.

#### Verification and decision criteria

- Establish the current baseline before production edits. Add permanent failing work-count tests first. Exercise last-state cancellation, same-matrix geometry updates, both query purposes in both orders, nested transformations, painted bounds, detach, reparent, replacement and new membership. Compare fresh queries exactly, including ordering, visibility and enclosure. A settled drag with identical final placement must produce zero redundant writes on the moved leaves. A pure translation must not remeasure unchanged local geometry or recompute its linear projection. No added work per intermediate sample for a repeated frozen batch.
- Verify the actual Core, Preset, Render and engine handoffs. Run focused Render tests and type checks, the Design editor functional scenarios, controlled browser interactions and affected lint, formatting, naming and diff checks. Use the same mixed 101 document with 40,000 independently moved members and 19 stationary controls for baseline and candidate. Check first and repeated picks after movement, Undo, Redo and a reversal without an intervening pick, plus ordinary and deep marquee membership. Compare repeated and cold costs separately. Keep the 120-sample 60 Hz target, preserve outliers, and separate index work from frame scheduling and history.
- Review the dependency lifetime and exact arithmetic against the public query path. Record evidence, memory and remaining limits. Timing comparisons are local diagnostics, never machine-specific unit-test deadlines. If an approach regresses the owner boundary, re-evaluate against this scope before keeping it.

#### Pre-implementation review

The installed engines already perform exact picking. The 2D workspace also supplies ordered document queries and distinct content and interaction bounds. The 3D batch tree indexes spatial slots for ray candidates. Neither substitutes for workspace measurement. The current query retains absolute transforms, but queues local measurements before resolving whether a transform changed. The first correction belongs there. A second query purpose can lag the shared transform. Verify it against its own last measured extent. Changed presentation geometry with equal matrices must remain observable. These constraints exclude using batch identity as a movement proof.

#### Region iteration - dependencies of pending placements

The first P0/P1 version passed 113 focused checks and removed all local bounds reads on the translated leaves. In the browser, the median preparation after Undo rose from 36.05 to 43.25 ms. The remaining work includes visiting every changed leaf as a potential ancestor, rediscovering its parent and re-creating records even with stable geometry. A zero read count alone is insufficient.

Within the same query owner, resolve retained terminal placements after dependent subtree work. A leaf has no dependent region members. Explicit geometry, membership, ancestor and linear changes still take precedence. Keep one pending owner per member and clear it on removal. Bound this work by the number of affected nodes, with no second hierarchy or parallel hit test. Reuse measured offsets until invalidation, validate the actual index writes separately from local reads and report the heap trade-off. Keep the current index and precise edge semantics. Prove pending leaf updates with simultaneous parent movement, redraw, detach and reattachment, chain reversal, and both query purposes. Recheck the same Chrome interactions and owner tests before accepting the revision. Review confirmed that material changes and ordering cannot be inferred from position membership.

#### Design picking verification

The retained navigation scenario dispatches a standalone synthetic pointer event.
Design disables automatic engine pointer events and sends editor motion through
the input system. The stale probe reported zero before a gesture, while the
existing browser motion test observed one Core query and no automatic engine
pick. Verify the original suppression and recovery requirement with actual mouse
input, a known object and the precise engine hit count. Require one pick before
press, none while pressed or moving the selection, and one pick on the next
motion after release with the expected hover identity. This changes the existing
Design verification only. Preserve the standalone engine interaction test.

#### Region verification results

- The new invalidation cases caught four failures before implementation. The
  large-document lookup also caught a missing zero count on a clean query.
  The regression for fresh, repeated, translated and redrawn content now
  observes measurement counts of 1, 0, 0 and 1 respectively.
- The final Render run passed 116 tests across six files. A separate seeded
  check compared retained and fresh queries for 1,500 batches of nested
  translations, rotation, skew, scale, dimension changes, drawing, reparenting,
  visibility and reversal. All 60,080 member extents matched, as did the
  returned order. The focused Pixi and Design source runs passed 56 and 31
  tests respectively. Design used its configured DOM environment for the
  five test files that require it.
- The 18,287-element drawing returned the same ordered identities over ten
  repeated lookups and a pan. The query inspected 311 candidates per lookup
  with zero new measurements. The document and the fit screenshot were
  unchanged after navigation. The frame-paced test moved all 8,407 selected
  elements over 120 updates in 2,000 ms with a 16.8 ms maximum slot interval.
- A separate frame-paced Chrome diagnostic moved 40,000 independently selected
  vectors and held 19 controls fixed. It completed 120 scheduled updates,
  with 4.8 million row applications, 9.6 million changed fields and 120 render
  submissions. No region measurement was needed during movement. The 60 Hz
  schedule had a 16.8 ms maximum slot interval. Input to completion reached
  42 ms. A scheduled slot does not guarantee physical presentation.
- At 40,303 indexed members the single-purpose retained heap estimate in
  isolated Node runs increased from 14.19 to 19.72 MiB. This compares the index
  plus workspace records with the same geometry and keys, excluding document,
  engine and browser memory. The estimate is the median of seven post-GC
  samples. Content and interaction measurements are created independently.

#### P2 isolated evaluation

The diagnostic used 40,303 real interaction rectangles. An initial cell could
move as one entry only after checking all members and reproducing all four
edges exactly. Partial groups expanded to individual records. Paired trials
used the same edit sequence, alternating execution order. All 2,282 comparisons
with a direct intersection scan matched identity sets and multiplicity. The
experiment does not certify ordering, dynamic hierarchy changes or the full
engine handoff.

| Index operation, median ms across 11 measured runs | Existing | Grouped experiment |
| -------------------------------------------------- | -------: | -----------------: |
| Initial construction                               |    9.834 |             25.248 |
| Small move, 40,000 members                         |    9.938 |              6.244 |
| Large move, 40,000 members                         |    8.131 |              6.788 |
| Large move, 39,999 members                         |    7.979 |              5.993 |
| Mixed motion                                       |    5.865 |              7.336 |
| One subsequent edit                                |    0.009 |              0.030 |

The small move grouped 36,520 members, the large move 13,078 and mixed motion 390. Index-only heap rose from 9.18 to 10.03 MiB including the experiment's
reference edges. This is a separate comparison from retained placement memory.
The mixed and isolated edit costs and startup overhead preclude a general
recommendation. No experimental routing or grouping was added to Render.
P3 remains pending review.

#### Browser comparison and limits

The reference was one run on the working tree before this change. The candidate
combines four runs of the retained placement implementation, including the
final clean-lookup counter fix. Each run moved 40,000 individual vectors in the
same 40,320-element drawing at 1728 by 915 CSS pixels and DPR 2. All 19 control
positions were unchanged. The 40,303 indexed entries matched their original
edges after restoration. Each edit and history transaction reported 80,000
field changes. Ordinary and deep selection returned 3 and 25,220 identities.

| Preparation inside the point query, ms | Reference median | Candidate median | Candidate range | Samples before and after |
| -------------------------------------- | ---------------: | ---------------: | --------------: | -----------------------: |
| First lookup after movement            |            64.40 |            25.30 |     22.8 - 81.1 |                  1 and 4 |
| First lookup after Undo                |            36.05 |            15.55 |    14.5 - 410.2 |                 4 and 16 |
| First lookup after Redo                |            34.40 |            15.85 |     14.6 - 18.6 |                 4 and 16 |
| Undo and Redo before lookup            |            28.40 |             4.60 |      3.1 - 81.9 |                  1 and 8 |

The first lookup needed zero fresh projections, down from 40,000. Distinct
placements still require individual index writes. Five consecutive reversals
without an intervening pick preserved every index entry by identity. In a
separate traced run, 253.0 ms of a 280.4 ms restoration lookup overlapped
main-thread garbage collection, counting overlapping events once. The largest
unprofiled sample has no trace establishing its cause.

| Trusted mouse input, median                    | Reference | Candidate |
| ---------------------------------------------- | --------: | --------: |
| First move to frame completion, ms             |    190.30 |    236.25 |
| Commit from pointer release, ms                |    308.40 |    236.55 |
| Next animation callback from release, ms       |    338.60 |    270.05 |
| Undo to commit, ms                             |    156.30 |    162.85 |
| Redo to commit, ms                             |    148.10 |    147.15 |
| Movement completions per second                |     55.29 |     58.09 |
| Ordinary area selection completions per second |     59.06 |     57.29 |
| Deep area selection completions per second     |     52.88 |     49.89 |

Each interaction delivered 121 inputs and 121 frame completions. History
medians use the first four paired operations per run. Point preparation occurs
on a subsequent pick. The transaction timings cannot be attributed to that
work. The single reference run and scheduling variation limit interpretation.
The editor did not sustain 60 completions per second across these interactions.

The dedicated 18,287-element navigation run delivered 295 pan and 299 zoom
inputs at DPR 1, with 54.36 and 58.59 camera updates per second. At DPR 2 it
delivered 300 and 299 inputs, with 59.81 and 59.42 updates per second. Each
case offered 300 inputs. These are browser observations, not display timings.

The focused browser runs passed 227 distinct cases across 32 files including
the opt-in full drawing and both navigation densities. One additional
endpoint-free startup case captured the development server's WebSocket.
Its assertion remains unchanged. A separate endpoint-free production build
completed creation, Undo, Redo and reset with no WebSocket or application API
request. The page still requests an external font stylesheet. The development
server and the endpoint-free build are distinct verification environments.

### Design drag preview and action settlement

Scope this follow-up to Design's drag actions, Core selection feedback, its
Preset consumers and ownership of values retained for replay. Keep the current
selection membership rules, channel registration, transaction ordering,
document filtering and immediate notification semantics. No index experiment,
other App migration, or unrelated rendering change is included.

1. Exercise the active session boundary with registered selection and a real
   Factory. Prove that local samples drive feedback without journal admission,
   that commit-current interruption records the last valid membership once,
   and that a rejected or unstarted gesture leaves no history. Preserve Shift,
   deep picks, locked targets, custom channels and independent editors.
2. Keep structural additions at press. Use existing local Computed updates for
   handles, vector points and paint edits. At release or interruption, submit
   the effective final fields through their canonical owner. Check coalesced
   input, no motion, returning to the original value, and forced rollback.
   Preserve the distinct deferred-drop and text draft lifecycles.
3. Test mutation of application values after commit, including nested records,
   selection arrays, immediate delivery, grouped actions and replay. Preserve
   the original channel order, inverse values and one Undo step per action.
4. Run the changed owner tests, scoped type checks and affected browser cases.
   Compare journal and publication counts for single and repeated input.
   Check formatting, names, lifecycle cleanup and the focused diff.

Review: an immediate structural addition must remain reversible. A selection
preview needs a pre-gesture membership and live feedback, with no second hit
query at settlement. Record edits must preserve identity and unrelated fields.
Use local delivery for transient feedback only. Verify before changing any
shared owner and keep ordinary non-drag actions on their existing path.

### Design area selection - mounted rows and selected input

Continue the Design editor verification on the current interaction candidate.
Limit changes to the Design layer and selected property consumers, Preset
selection relations and 2D UI subscriptions, and the shared UI Context
machinery they use. Preserve the selection command, history, input, drawing,
spatial expansion, registered property callbacks and file formats.

1. Use the published hierarchy and membership set directly. Resolve relations
   on demand for mounted rows. Share a descendant search budget across row
   requests for one membership and hierarchy. Bound sparse searches by the
   selection size and use parent paths once when the budget is exhausted.
   Keep offscreen and collapsed relatives in scope. Check deep trees and
   selection changes without retaining a second tree.
2. Trace the selection subject through registered property consumers. Reuse
   membership and Scene Tree computed inputs by ID. Avoid a second membership
   set or eager array of computed values for direct selection. Preserve custom
   array consumers, mixed values, group layout and parent transforms. Keep
   field invalidation, replay coalescing, replacement and disposal at their
   existing owners. No application-specific branch in shared code.
3. Require failing work counts first. Exercise dense, sparse and nested
   membership, offscreen selection, field changes, hierarchy edits and
   independent runtimes. Verify scoped tests, types, package builds, imports
   and lint. Compare the same 101 area sweeps at both scroll positions with
   the recorded input and frame counts. Check steady movement and replay.

Review the membership and hierarchy lifetimes separately. Invalidate on
either change. Check both extremes of selection density. Reject an apparent
speedup obtained by dropping subscriptions, excluding unseen descendants,
delaying UI updates or repeating work on each property edit. All names in
this slice are runtime concepts and do not change persisted identities.
Leave this slice for local review.

#### Re-evaluation of selected input reads

Independent per-field ID lookups preserved the reported values but repeated
Scene Tree access across fields. The first connected full sweep completed at
36.62 frames/s in the middle of the panel. Reject that implementation.
UI Context knows all registrations affected by the same notification. Resolve
each requested ID once, feed its current component to the pending aggregates,
retire conclusive mixed fields immediately, and publish in registration order.
Leave the existing compute callback and explicit element-array access available.
Test simultaneous properties, empty input, early exit, skipped fields, ordered
delivery, live updates and custom callbacks. Keep one shared invalidation
implementation and no per-row values beyond the current computation.

#### Re-evaluation of stable selection transforms

The combined traversal passed the joint-read regression but the connected
40,000-member movement regressed. In isolated replays, keeping component
lookups and removing repeated basis resolution reduced the median UI work
from 13.6 to 6.1 ms. The Preset owns transform dependencies. Within one
membership and hierarchy lifetime, retain the order of shared bases as runs
of matching parent and geometry type. Only completed traversals can supply
that order. Always read geometry from the current component. Invalidate on
selection replacement, hierarchy refresh and disposal. Verify work counts
for stable versus changed inputs, alternating parents, missing inputs,
group edits and transformed ancestor updates in the existing Preset tests.
Repeat the same Design movement, replay and area measurements. Preserve
direct UI registration and the existing spatial input contract.

#### Review of direct reads and group content

The full Design sweep reduced panel notifications but did not recover
connected frame throughput. Measure Scene Tree lookup, geometry reads and
the union separately. Inspect the remaining group input path in the same
2D subscription. Bind existing child components by ID at subscription.
Read their live fields only when content is dirty. Reuse the geometry
measurement without creating child records or retaining another child array.
The existing spatial UI Context regression also requires zero child
lookups on geometry changes through explicit array consumers. Preserve
the explicit live array callback contract and the existing group layout
semantics. Verify nested invalidation, clean group moves, leaf replacement,
empty groups and actual getter calls. Recheck the same browser inputs and
report throughput separately from the panel notification measurements.
Do not change Scene Tree, Selection or Render in this slice.

### Design interaction ownership review

The Design maintainer owns review and closeout. The starting candidate is
cfce6925a. This task covers the following six ordered stages in Design and
their directly affected tests. Use the existing Design feature definitions,
functional responsibility specification, BDD examples, the current App and
the Core, Preset and rendering calls reached from them. Limit source changes
to the paths below and measured, generally applicable work in their
Framework consumers. Keep App policy in Design. No changes to other Apps,
SDK types, generated templates, Input System, Feature System, wire formats,
history semantics or storage. Preserve existing local work. Stop a proposed
deletion if it removes a required receiver, lifecycle guarantee or authority.
Do not introduce another persistent model, index or feature switch.

| Stage | Work and existing owner | Required evidence |
| --- | --- | --- |
| 1 - Interaction eligibility | Use Preset path mode and active vector ID before general hits or object commands, including Contents and direct interactive APIs. Keep tool transitions, point priority, editing shortcuts, navigation and explicit session termination. Remove repeated mode and inactive hover writes. | Exercise a distinct vector, outside row, background, held pointer, active gradient, mode exit and re-entry. Count hit queries and inactive writes. Check active hover, cursor and selection. |
| 2 - Unused work | Trace the receivers of point drag state, layer source state and topology processing. Remove unused snapshots and precomputed results. Keep structural validation, transient record membership, cancel restoration and final history. | Verify point, segment, handle, continuation, create, interrupted drag, source order, undo and redo. Check excluded hit kinds and scoped topology reads. |
| 3 - Existing interaction data | Use canonical selection membership, hierarchy rows, ordered children, viewport and pointer samples. Check one-shot selection independently of ranked previews. Resolve target geometry once per relevant input. | Verify nested and root drops, moved siblings, rejection, collapse, stale input, grouping, zoom pivot, click and release-only creation. Count hierarchy work on unchanged targets. Do not keep stale results across input or hierarchy changes. |
| 4 - Read scope | Use Core metadata, selected fields and existing isolated snapshots for flags, type, geometry, paints, text and affected common queries. Reuse one result within the current operation. Keep property binding, host isolation, input checks and conflict detection. | Count broad reads and metadata calls for unrelated keys, single and batch updates. Verify text sizing, Group behavior, unavailable targets, material edits, user-defined fields and snapshot isolation. |
| 5 - Presentation | Trace visible rows, UI properties, subscriber disposal, vector thumbnails and active text. Keep the public vector icon map observable. Restrict reads to changed geometry and document replacement. Avoid rebuilding unchanged data on edit exit. | Check same-ID reloads, removal, late observation, remount, unaffected icons, offscreen changes, replay, selection and mixed properties. Compare active and idle notifications. |
| 6 - Framework decision | Reprofile first input, continuous interaction, settlement, replay and presentation after the App changes. Separate valid owner checks from repeated reads. Change a shared owner only for a reproduced redundancy with an existing general contract and a focused regression. | Compare work counts and timings. If no safe shared change is established, record the evidence and retain the implementation. Do not bypass validation, coalesce publications or assume a complete selection. |

#### Local verification and review

Use a failing focused regression before a production correction when existing
checks miss it. Compare admitted actions, identifiers, actual values, order
and work counts. Test normal input alongside interruption and replacement.
Use the existing Taipei 101 large fixture in isolated headless Chrome only.
Disable automatic browser opening for the App server. Repeat baseline and
candidate with identical backing size, camera, instrumentation, viewport and
input order. Include first and repeated use, ordinary and deep area selection,
40,000 independent moved elements, zoom, press, first move, release, history
and two-point path editing. Verify unaffected controls and actual undo and
redo. Record frame intervals, input latency, observations, counts and
transaction timing separately. Do not infer physical presentation from a
frame callback. Report hardware-sensitive results and missing measurements
without adding time limits to functional tests.

Run targeted source and browser checks, naming, Design type checking,
affected lint, build and final diff review. Scope review to the resulting
diff, affected contracts and these gates. Recheck the candidate after any
correction. Keep evidence local. No remote operations or plan closeout.

#### Feasibility review

Registration already provides path identity and edit mode. Registry disabling
also affects host commands, so it cannot substitute for target checks.
A mode observer runs independently of input admission. Its icon map also
serves external subscribers. Keep isolation and replacement semantics even
with no visible rows. Ordered membership matters to relocation. Snapshot
ownership matters to text conflict checks and replay. Do not suppress
legitimate settlement after a changed parent, an unobserved final pointer
sample or normalization. Diagnostics must distinguish ineligible work,
legitimate change, nested costs and browser scheduling.
