# Editor gesture, bounds and batch ownership

Status: Local revision in progress. The follow-up below supersedes the earlier requirement to keep separate final edits during movement.

## P0 through P7

```task-context
{
  "version": 1,
  "mode": "plan-task",
  "objective": "Unify gesture completion, demand-driven bounds and reusable change delivery in the three editors",
  "base": { "ref": "origin/main", "sha": "b77570a643d06c13a9fa4c267de7bf6b9811bb92" },
  "prerequisites": [],
  "plan": {
    "path": "docs/ai/framework/plans/editor-gesture-and-batch-ownership.md",
    "section": "## P0 through P7",
    "closeoutOwner": "Editor architecture maintainer"
  }
}
```

### Scope and invariants

Use [the edit and animation contracts](../ARCHITECTURE.md), the [previous measurement protocol](editor-frame-latency.md), the three App contracts and their formal tests. Investigate the feature input, movement, transform, group, property application, history, publication and render paths using their sources, direct callers, traces and test fixtures. Edit only those paths and their direct tests, benchmarks, BDD and contract docs. No SDK, CLI, release, unrelated services, dependency changes, remote delivery or new storage. All fixtures and measurements must use the selected checkout's own builds. Do not change public data formats, skip schema checks, synthesize edits, shift the workspace, delay commit, suppress events, maintain a shadow document or add a workload-dependent shortcut.

```mermaid
flowchart LR
    I[Input] --> F[Feature session]
    F --> U[One effective update per sample]
    U --> D[Latest authored intent relative to start]
    U --> C[Local Computed]
    C --> V[Render and UI]
    F --> E[End after last distinct sample]
    D --> E
    E --> P[Validated property edits]
    P --> J[One outer transaction commit]
    P -->|Effective differences| C
    J --> H[History and publication]
    F -->|Cancel| R[Retire preview and roll back]
```

### P0 - Establish evidence first

Add runnable regressions before each fix and verify failure on the affected owner. Maintain App-local scenarios with named test coverage. Current counterexamples include a 242-unit gap changing to 245 on release, a 320-wide selected outline with 420-wide content, repeated group scans and 39,999 reads of a distant frame. Preserve full-set position, selection, pointer transactions, route endpoints and replay checks. Generalize the permanent workload driver across both axes, isolated axes, mixed samples and unrelated frames. Separate cadence, synchronous work and frame delivery. Use registered custom keys and varied field counts to disprove field-specific solutions.

### P1 - Gesture ownership

Feature sessions retain one final edit per affected target, separate from the previous presentation sample. Move computes geometry, constraints and the latest change set. A distinct unsampled release must use the same update logic exactly once before finalization, including release without a move. Identical input must not replay preview. Preserve click thresholds, selection, camera conversion, axis returns, agreement of editable and visible positions between gestures, failure recovery, read-only, cancellation and disposal. Target Whiteboard interaction, Design move-elements and BIM modeling gestures. Reuse current session boundaries and Core rather than adding another transaction or global pointer dispatcher. Exercise same/different last sample, return to origin, partial reversal, no-op, cancellation, undo/redo and one successful publication.

### P2 - Whiteboard drop and movement

Eliminate per-object release rounding. If a grid is active and distinguishable at current scale, resolve a two-dimensional grid point during move using a shared selection displacement. No implicit axis snap, hidden grid, release jump or changed spacing. Keep rotation constraints and keyboard semantics separate. Retire the blanket frame restore. Reuse valid pose information and bound frame discovery to the current operation, including candidate containment, stacking, groups, transformed parents, cycle prevention and reparenting. Invalidate on real dependency changes. Check exact frame reads, off-grid offsets, release-only return, unaffected siblings, preview equivalence and inverse history. Audit handle, connector label, segment and creation settlement.

### P3 - Bounds on demand

Derive Group geometry from current child geometry, retaining separate semantic and visual bounds where stroke changes their meaning. Frame sizes are independent. Share valid results among consumers of the same meaning. Coalesce descendant invalidations through ancestors and rebuild once on demand. Prove nested selection, deselection, geometry and material changes, transforms, ordering, reparenting, history, camera, replacement and disposal. Reuse RenderObjectRuntime and Preset 2D group calculations. Check Whiteboard overlay, controls and geometry consumers. In BIM reuse member geometry and group reductions across UI axes, selection and queries without caching obsolete world values. Count reads and assert exact extents.

### P4 - Framework batches

Retain the Core facade, arbitrary component validation, effective changes, event order and atomic admission. Remove pair-count assumptions from generic preparation and property projection. Support arbitrary keys and widths, sparse rows, mixed value types, changed subsets, registered custom components, reverse order and repeated inputs. Storage optimized by value representation must not dictate semantics. Prove invalid rows cannot partially write, no-op fields are omitted, mutable inputs cannot corrupt retained state, and reentrant calls, membership changes and shared owners invalidate unsafe reuse. Exercise one, two, three, four and more fields and irregular per-element keys.

### P5 - Render delivery

Use registered strategy capabilities for homogeneous and heterogeneous changes. A single field must be eligible for bulk delivery. Avoid repeated instance resolution without skipping validation. Preserve per-property behavior of custom renderers, structural invalidation, renderer rejection and ordered updates. Resolve engine-specific details within the engine boundary. Omitted axes keep their actual displayed values without publishing false fields. Check live coordinates, partial partitions, dirty descendants, style, size, transformed ancestors, selection, camera, disposal and alternate strategy behavior.

### P6 - History and transaction review

Trace the synchronous action and reverse/forward paths through Core, PropsManager, SceneTree and Factory. Reuse validated work only for its proven lifetime. Preserve shared roots, rebinding, replay order, observer settlement, rollback and durable publication. No second journal. Verify one action, one history entry, net-zero gestures, observer-visible final state, undo/redo, rollback and one publication per successful transaction. Profile before promoting optimizations and retain evidence for work that cannot be safely shared.

### P7 - Qualification and review

Run impacted owner tests, three App functional suites and affected browser scenarios, type/build, naming, lint and worktree isolation. Test stock and adversarial cases on the same source. Use real Chrome, production Whiteboard, Design Taipei with its reference service, BIM hardware rendering and IndexedDB. Repeat controlled timing trials sequentially and report medians, worst runs, p95, slow frames and setup limitations separately. Preserve the original 40,000 and 39,999 member fixtures, 1,000 live connections over 600 moves, Design 8,407 and 4,512, BIM 40,000 independent members with stationary controls, five groups and 4,512. Include mixed input and an obstacle-routing correctness case. Use 60 Hz steady cadence (median at least 59 fps and p95 below 20 ms where measured), no stale or missing output, and compare press, first changed frame, commit, release to next callback, Undo and Redo separately. Do not double count commit. Target at least 10% lower median combined latency on the largest independent selection against the same protocol and investigate any repeatable stage regression over 5% and one display interval. Do not turn machine timings into functional test deadlines. Record exact evidence, retest after changes and flag unmet criteria. Stop for local owner review only after checking the diff and the above gates. Do not push.

### Iteration policy

If repeated implementations miss an oracle, revisit the first failing owner and record a bounded revised plan before another implementation. Retain failures and comparable controls. Changing a test to accept a bug, hiding a slow path or selecting only passing trials never closes a step.

### Self-review before implementation

The earlier paired trajectory cannot validate general reuse. Include mixed app inputs and non-position framework tests. Group UI layout and render ink are intentionally different, so using a public ink measurement as a geometric width would be incorrect. A real release-only sample must be processed without replaying the prior one. Preserve schema admission and undo evidence even when a presented sample already matches. Only the successful outer transaction can publish. Numeric field lists are an optimization of the general change contract, not the admission criterion for arbitrary object edits. Selection membership may include nested containers, with stable sibling order and no implicit workspace movement.

Evidence order: establish the direct checks in each App and package before its implementation, then verify integrated handoffs and rerun latency after all shared changes. Use current host baselines with the existing Taipei, multi-101 and Whiteboard fixtures. Count work separately from timing. A fresh renderer, rebind or failed batch must never inherit a prepared result that no longer applies.

### Iteration review - general batches

Two initial Chrome controls missed the cadence gate. The first generic implementation measured 37.3 fps for both axes and 21.6 for alternating changes. Keeping element order independent of field layout increased alternating changes to 46.8 fps, but both axes remained slow at 34.8 fps. The frame case settled in about 110 ms rather than the baseline near 696 ms. These are diagnostic runs, not acceptance evidence.

The synchronous CPU profiles identify field preparation, retained mirror writes, target traversal and history replay. Keep the same scope and oracles. Separate membership, admitted field layout and live absolute values. Test sparse inputs and mixed layouts against the ordinary path, including an external and reentrant recipient. Verify if repeated field evidence can be represented directly by the validated sample. Retire every proof on replacement, invalidation or failure. Use the same frame, partial-selection and real inverse controls. No generated code, field-name dispatch in the generic pipeline, workload filters, lost validation, or asynchronous completion. Recheck the direct consumers of any internal change, then remeasure all owners in isolation.

### Iteration review - membership and values

The general batch now preserves mixed values through factory replay. The fifth diagnostic reached 60 fps on one axis, 53.7 on two and 46.8 on alternating axes. It still performs a second read of a previously delivered key when the intervening sample changes a different key. A reversal also invalidates every order even when the verified membership has not changed. Current profiling points at numeric admission and mirror maintenance, with distinct costs at first motion and history replay.

Within P4–P6, scope evidence to the current live owner, store only the latest absolute fields for a validated member sequence and preserve the identities of the two proven traversal orders. A subsequent write outside that sequence must invalidate the evidence. A different input width or order must not mutate any earlier delivery. Keep ordinary updates and mutable external inputs correct. Measure actual reads, binding resolutions, retained event shape, stable control items and release cost before accepting this change. Keep P1–P3 checks for handles, cancellation and group offsets independent of cadence. No per-field generated setters or bypasses of validation.

### Iteration review - remaining motion cost

The sixth and seventh runs verified both traversal orders. Alternating samples sustained 60 fps. Paired runs still dropped 30 and 7 intervals. Profiles show that indexed writes and target traversal dominate the remaining steady cost. Reuse only validated field layouts, preserve private ownership of writable buffers, and reduce pointer chasing by keeping the authored and presentation inputs with each target. Reuse proven selection membership in the drop index and root translation. Continue to check invalidation after reparenting, omitted fields, distinct release, mixed origins, custom setters, retained events, direct updates and reversal. Keep the acceptance workload unchanged. Require successful functional checks for the affected Apps before the final benchmark matrix.

### Iteration review - spatial delivery

The eighth Whiteboard control met cadence for both full and partial selections. A first BIM check showed lower cadence even though the complete gesture and history were correct. Inspection found that mesh admission materializes the ordinary per-row event despite already receiving the numeric values. Use the declared numeric sample for homogeneous input and preserve ordered detail validation for ordinary rows. Exercise a getter counter, finite tail rejection, binding replacement, and reattachment. Profile the hardware run if this cost alone does not explain the difference. Also verify residual and zero displacements separately, and require a rerouted selected arrow to invalidate the selection extent while unrelated rerouting leaves it valid. Retain all original budgets.

### Iteration review - projection and replay boundaries

The first P7 Design matrix measured 60 fps in both scenes but changed 8,407-member Undo from 206.6 to 290.4 ms and Redo from 163.0 to 201.4 ms. A separate CPU capture traced this to progressive replay sending one property occurrence at a time, which now constructs a complete sequence for one owner. Use the existing canonical property projector for a single owner. A set of keys on one owner is distinct from a set of owners sharing a field layout. Never replace the proof for a different live sequence just to serve a scalar write.

A progressive request may contain a single recorded transaction-end publication with no intermediate boundaries. Check whether Factory can use its existing exclusive event owner for that exact case and preserve the original yield. Compare complete publications, deliveries, events and yields to the scalar owner in both directions. Require identical readiness and rollback in an enclosing transaction. Preserve scalar and window listeners, multiple slices, custom inverses and immediate delivery. No input-count threshold, app flag or changed history policy. Measure the normal Design gesture, including its real publication adapter, after any change.

The 3D projection must update the scene before dependent UI reads the current sample. The existing group-selection browser case detected a stale center after six moves. Check the original order and coordinates before and after replay. The quota case must exercise IndexedDB and prove that a failed journal append leaves both the live edit and the prior persisted document intact, respecting the existing rejected-queue contract. These checks use the same production paths as ordinary editing.

### Iteration review - consecutive delivery and admission

The first full browser matrix recorded 59.5 fps for independent Whiteboard members and 55.0 fps with a distant frame. The shared renderer checks each mirror value again even when that exact field's previous sample was accepted by this mirror. A member order alone cannot prove a value. Use separate field identities for active synchronous delivery. Reuse only the acknowledgement of a successful write to the same ordered entries. Discard the acknowledgement on other writes or entry replacement. Require live value comparisons after a gap, rejection, setter, invalidation or a different source. Prove the read count, former values, reversal and recovery. Keep complete input validation, strategy callbacks and writes. Verify cancellation of progressive replay before qualification. Inspect the distinct costs of preparing and committing the BIM selection with the same measurements. Do not optimize by removing the document codec or delaying publication.

### Iteration review - matching restoration and spatial membership

The owner probe confirmed two full filters and 256 redundant inversions for two directions of 64 two-field writes. The canonical replay acknowledgement already owns actual restoration. Keep normal journal evidence and admission for every occurrence. Only rely on existing restoration on the confirmed built-in replay path. Keep other journal inversions and split windows intact. The first hardware control with that change measured 541.3 ms for 40,000 BIM members, close to but outside the 536.49 ms target. The immutable graphics reverse order still rereads every member's linear bounds. Check matching geometry once and keep selection membership independent of axis order. On geometry replacement, invalidation or a distinct selection, discard that layout. Verify asymmetric bounds, axis subsets, reversed graphic identity, rejection of duplicate or missing members and history. A layout must never cache the world coordinates of a previous sample.

### Local review map

| Step | Owner and decision                                                                                                                                                                    | Evidence to inspect                                                                                                                                                                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0   | Use the App scenarios as the behavior authority. Capture both the first effective preview and the committed result.                                                                   | Whiteboard gesture ownership tests, Design movement feature, BIM movement and selection feedback tests.                                                                                                         |
| P1   | The session owns constraints and the last edit. A distinct release is one final input. An identical release ends the gesture.                                                         | No intermediate input, unchanged input, one returned axis, an effective presentation different from base, cancellation and one committed edit.                                                                  |
| P2   | Whiteboard shares one world displacement, gates the visible grid by pitch and limits frame tests to the active gesture.                                                               | Off-grid spacing, rotated containment, distant frame reads, selection, endpoint, segment and label interaction.                                                                                                 |
| P3   | The 2D preset supplies group content offsets. Geometric size and painted bounds remain distinct. BIM uses linear geometry for the current membership and fresh absolute positions.    | Dirty parent reads, group center after movement, reversal, transformed descendants, geometry replacement and replay.                                                                                            |
| P4   | Scene Tree admits ordered members separately from fields. Components own storage and access. Each retained numeric field has one latest absolute sample and an opaque identity.       | Non-position fields, different widths, mixed types, shared sources, getter/setter behavior, observers, reordered or replaced members, re-entry and mismatched input.                                            |
| P5   | A mirror acknowledges only successfully applied fields. Renderer binding lifetime follows the viewport. A registered strategy supplies its direct keys. The engine owns native slots. | One mirror read for two consecutive accepted samples. Recheck on lost or intervening writes. Verify partial coordinates, strategy changes, invalid tail values, reattachment and graphics replacement.          |
| P6   | Factory preserves occurrence order and one successful publication. The exclusive replay owner can settle one unsliced publication and supply actual restoration.                      | Compare ordinary and cooperative delivery with an additional scalar owner. Assert yields, full event and publication contents, repeated keys, unchanged writes, interrupted setters and cancelled transactions. |
| P7   | Independent browser runs use the same fixture sizes and original completion signals.                                                                                                  | Compare the complete per-trial sums and all cadence rows below. Keep UI, driver, engine and history assertions enabled.                                                                                         |

The reuse cost is extra live field storage proportional to active members and the fields they have received. Binding validity checks and schema validation remain synchronous. Scalar callbacks, heterogeneous owners and shared roots can require more work. No element-count branch or position-only dispatch is part of generic admission. Coordinate interpretation belongs to movement and mesh strategies. A hierarchy change retires membership. A direct field update invalidates previous value evidence. A rejected renderer cannot certify that sample.

### Measurement protocol

Use the same local Chrome host, sequential launches, one worker, each editor's normal integration path, and no CPU profiler during acceptance. The baseline revision is recorded in the task contract. Functional tests do not depend on these machine timings.

- Whiteboard uses the production drag driver with history enabled, 40,000 independent objects, 1,000 links, 120 measured moves, device pixel ratio 1 and inverse zoom 32. Run all, all except one, each axis, alternating field sets and all except one with a separate distant frame. The connections case moves only the 1,000 sources over 600 samples at inverse zoom 16. Verify endpoints and every final pose, stationary controls, field counts, history and per-frame probes. The isolated board does not attach durable storage. The connection fixture measures live refresh. Obstacle search, rerouting, containment and retracing have separate correctness tests.
- Design uses the Taipei area drag spec with the reference document service, first with the full fixture and then the comparison selection. The driver measures 120 samples, verifies 128 preview submissions including warmup, and checks the history and durable transaction path.
- BIM uses hardware rendering, IndexedDB, the multi-101 independent and grouped cases, the 4,512-member comparison and the current-delivery diagnostic. Reopen the saved model and check original, moved, stationary and replayed values. The comparison reports cadence only. Extract intervals from the existing animation timestamps after the timed loop.
- Press includes driver dispatch according to each editor's original fixture. First measures arrival of the first changed frame. Next is release to the next animation callback and includes synchronous commit. Undo and Redo use each driver's existing completion promises or callbacks. Total is the median of per-run sums of Press, First, Next, Undo and Redo. Do not add Commit again or sum medians. These are software signals and do not measure physical screen presentation. Compare each editor to its own baseline.

### Iteration review - inverse spatial binding

The integrated hardware trials reached 60 fps and 16.8 ms p95 for independent members, but the combined median was 545.3 ms against 596.1 ms. That 8.5% gain misses the independent-selection target. The engine resolves topology and instance slots again for a reverse traversal, even if no placement has changed. Use its existing placement lifetime for both orders. Verify each handle against the original sequence, validate every submitted coordinate and preserve occurrence order. Retire the proof on native writes and removal. Count binds and verify coordinates with different orders, invalid samples and an intervening native mutation. Only change the spatial owner and its direct tests. Do not change public engine signatures, reorder observable events or introduce a history-specific branch.

### Iteration review - spatial sample ownership

The inverse-order test measured six slot bindings for three unchanged placements before revision sharing and three afterwards. The first repeat matrix under concurrent host load still missed the latency target. Keep it in the evidence. Profile the initial movement separately and recheck the first owner that rematerializes values. The BIM gesture currently expands the numeric roots returned by Core into per-member records, retains presentation copies and reconstructs the numeric layout on preview. Cancellation constructs another array of row objects. Retain the original numeric roots and only detach axes with different presentation. Preserve all per-member lock, presence and schema checks, use the same absolute preview for cancellation, and keep public authored property requests unchanged. Verify ordered IDs, axis reuse and independence, exact cancellation and shared delivery. Repeat affected spatial tests and the three-run hardware matrix. Do not stop other processes, discard unfavorable runs or lower the threshold.

### Iteration review - retained spatial fields

The numeric target matrix retained 60 fps but measured 585.7 ms independent and 765.9 ms grouped. It missed the total and exposed a grouped regression. A second profile still attributes 46.9 ms to target acquisition under concurrent system activity. The native engine now recognizes reversed traversals, but the spatial strategy still resolves meshes again and the retained mesh owner detaches all its fields when the same members are visited in reverse or another key order.

Keep the general RenderMesh contract. Verify every identity before sharing a reversed mapping. Reuse an accepted field by its registered name, independent of order, and realign absolute values to the owning mesh. Refuse reuse after attachment changes and invalidate replaced fields on scalar updates. Keep corresponding manual or custom engine failures observable. Count actual handle resolutions, detach calls and hierarchy reads, verify every retained value, keep disposal tests and rerun the complete hardware matrix. The bounds owner can omit the separate group lookup only for the exact selected leaf sequence whose geometry was just verified. This affects mesh strategy execution only. The 2D path does not instantiate these objects. Use the original reference medians and report every earlier failed comparison.

### Iteration review - publication organization

The spatial change eliminated the measured rebinding. The 40,000-member matrix still took 606.3 ms end to end. An isolated reference built from the same base revision on this host at that time measured 674.8 ms over three independent trials. The original target remains 90% of 596.1 ms. The sampled publication path constructs two flattened arrays of frozen delivery wrappers, once per transaction and again per slice. No consumer uses either array. Check the internal organization and the emitted document separately. Retain source slices, batch indexing, nonempty validation, scene run splitting, occurrence order, action, history and durable wire content. Remove only the unnecessary traversals in the canonical codec. Use the App and Framework delivery tests and count reads with an instrumented delivery sequence before and after. No asynchronous handoff, skip policy, payload change or new API. Rebuild collaboration and verify all affected editors on the final revision.

### Iteration review - remove render lookup from model gestures

The cold publication test observed four unnecessary delivery reads for two fields and now observes zero. The three-run independent BIM median decreased to 549.7 ms but still exceeded 536.5 ms. Grouped members reached 627.4 ms. First movement took 130.3 ms in the independent case. Movement still asks the renderer for a graphic, looks up the geometry record and constructs a tuple only to reach the computed component. Use the existing public Core reader once per active element at gesture entry and query the registered keys in order. Use the reader's actual component type, preserve hierarchy locking, require finite presentation values and fail before preview on missing sources. Preserve authored admission through Core and release validation through the existing member commands. No new framework API or private component access. Test the read count and missing, wrong-type, locked and invalid members, original versus presented samples, reversal and cancellation. Rerun the BIM owner gates and complete hardware scenarios. Changes here cannot affect the other two editors.

### Outlier verification

The scheduled matrix had one 40,000-element Whiteboard run with a 33.3 ms p95 and one links run with 18 slow intervals. The Design 8,407-member minimum was 58.1 fps. Run three more independent trials for each of these three controls after the functional check. Keep the full scheduled matrix as the primary result, include every additional trial separately and review repeated outliers. A shared host makes causal attribution from timestamps alone unreliable. Do not change the hardware, fixture, browser, sampling or production path.

### Timing evidence before the routing revision

The 21 Whiteboard trials after removing redundant publication work recorded 60.0 fps for 40,000 members, 59.5 for 39,999 and 59.9 for 1,000 links. The respective combined medians were 426.5 ms, 440.1 ms and 122.6 ms. One 40,000-member trial measured 56.2 fps and eight slow intervals. This set and the additional controls are recorded under the local evidence prefixes `codec-` and `confirm-`. The additional 40,000-member case had one slow interval across three more trials. Design repeated 60.0 fps in all three additional runs with no slow intervals.

### Iteration review - continuous routing work

The independent controls measured 60.0 fps for 40,000 members, 60.0 fps for Design and 57.5 fps for 1,000 active connections. The latter recorded 102 slow intervals and a 33.3 ms worst p95. This repeat failed cadence. The steady movement CPU sample points to spatial bucket visits, repeated element reader acquisition and geometry delivery. Keep every route sample and every live endpoint check. The board's obstacle index owns stroke-aware world bounds before paint. The renderer's picking index has a different lifetime.

Use the same live entry in all occupied cells, check each influence once against the exact union of its old and new queries and keep entry ordering and large-object behavior. Carry live root readers across uninterrupted translations of the same selection. Invalidate on normal refresh, changed membership, workspace, hierarchy or disposal. Never retain computed values, projected child poses or route results in place of recalculation. Use the current live arrow reader for its derived label. Discard unrelated derived events before resolving board membership. Verify actual lookup counts, changed positions and labels, replacement, independent overlapping movements, exact old/new hits, large and translated cells, existing obstacle and frame membership tests. Re-run Whiteboard functional, browser and full timing cases, then repeat the high variance controls. Do not change Framework or the other App paths for this issue.

### Final owner review

- [Gesture input](../../../../apps/asyra-whiteboard/src/common-apis/interaction.ts) and [movement intent](../../../../apps/asyra-whiteboard/src/common-apis/movement.ts) handle each effective sample once. A distinct release position is the last input when the browser never delivered that movement. The finalizer does not snap or reconstruct a second displacement. A visible grid uses five world units, a minimum ten-pixel pitch (200% zoom) and a three-CSS-pixel radial tolerance. These are interaction choices, independent of the Framework.
- [Frame containment](../../../../apps/asyra-whiteboard/src/common-apis/frame-drop.ts) retains candidate bounds for the active operation. It excludes descendants of moving roots. The [obstacle index](../../../../apps/asyra-whiteboard/src/domain/bounds-index.ts) owns references to its entries. Two disjoint queries test the endpoints and preserve the gap. A large query still visits the entire index once. [Board geometry](../../../../apps/asyra-whiteboard/src/projections/board.ts) reuses root field readers across uninterrupted selection movement. The input values still come from the current components. Children of transformed parents require fresh world poses. The first reader access and the subsequent lack of reacquisition are asserted alongside actual route coordinates.
- [Computed admission](../../../../packages/scene-tree/src/computed-batch.ts) and [property projection](../../../../packages/scene-tree/src/property-batch.ts) use verified order, field layout and owner lifetime. Numeric representation does not change schema admission. Ordinary component and callback behavior remains necessary for unsupported value representations or custom behavior.
- [Render delivery](../../../../packages/render/src/stores/scene-tree.ts) keeps per-field evidence only for successful mirror writes. [Retained mesh data](../../../../packages/render/src/types/render-object.ts) uses attachment lifetime and checked ordering. The [BIM gesture](../../../../apps/asyra-bim/src/common-apis/member-movement.ts) samples authored roots and live presentation through Core. [Design](../../../../apps/asyra-design/src/features/move-elements/feature.ts) retains net authored intent independently of restored display axes.
- [History](../../../../packages/factory/src/data-transact.ts) uses the canonical owner's restoration only when the source, occurrence and replay contract qualify. [Publication organization](../../../../packages/collaboration/src/document/operations.ts) keeps source slice and batch boundaries. The internal duplicate lists were removed. Ordered wire deliveries, setters, notifications and the persistence queue remain in effect.
- The additional connection control on the corrected owner recorded 60 fps and zero intervals over 25 ms in all three trials. Each trial built 608,000 routes, including eight warmup samples, without an idle frame, stale endpoint or incorrect final position. The test scene exercises changing endpoints with no graph searches. Dense routing and obstacle changes use separate tests. These measurements do not establish 60 fps for arbitrary obstructed diagrams.

### Variance review before the extended sample

The final three-trial matrix recorded 60.0, 57.5 and 59.6 fps for live connections with one first frame at 220.1 ms. The distant-frame control reached a median of 59.5 fps with one p95 at 33.3 ms. Run exactly four more trials of both cases on unchanged code and use all seven trials for each median and worst case. Keep the original three measurements, the independent routing control, steady cadence thresholds and correctness oracles. Record contention as an observation only.

### Iteration review - rigid route coordinates

The extended connection case passed at 59.6 fps. The extended distant-frame case missed cadence at 57.15 fps, with a 52.2 fps minimum. Both seven-trial sets remain available under `last-*`. In the diagnostic build, four of 1,209 samples were attributed directly to route shifting. An instrumented run reported 38.6 ms in board translation over 128 updates. Component writes and renderer delivery were the largest contributors. Those writes belong to each element, including the elements in this selection. Removing an element write or observer to improve a control would violate ownership. The profile does not support blaming the frame or attributing a specific slowdown to another job. Record both profiles separately from production timings.

A distinct source of unnecessary work remains in the App's connection index. The obstacle and influence indexes already accept a common change of coordinates. Every rigid translation still walks every unaffected arrow and rebuilds its world endpoints, midpoint, points, preferences and influence even when its local rendered path and all constraints remain the same. Store each resolved pair and path together at the index origin that produced them. Advance only that origin for a proven rigid translation. Produce a current world record on demand, with stable repeated reads and independent previous snapshots. Continue to resolve dirty routes before presentation. A partial move must test both influence regions and preserve stationary arrows. Do not move a container or change any element write, solver, interaction, renderer or Framework behavior.

Self-review identified read iteration, successive rigid movements without a read, mixed sparse movements, new routes at a nonzero origin, stationary arrows, cancellation, removal, observer ordering, reset and history as validity boundaries. Require a failing access-count test first, then exact geometry and previously retained snapshots through lookup and iteration. Verify label, handle and obstacle behavior with the existing tests. Recheck all scoped Whiteboard functional and browser gates and the entire production timing matrix. Predeclare three trials per case and seven each for the two high-variance cases. Preserve the other two App results because their dependency graphs remain unchanged. No threshold change, CPU priority changes or filtering of trials. This is a reduction in eager work, not a claim that it alone explains host variability.

### Iteration review - movement input ownership

On the on-demand route revision, the independent Whiteboard total measured 482.2 ms, an 8.1% reduction, missing the 472.32 ms target. All three independent trials are retained in `placedPerf.log`. Their first frames were 114.7, 165.6 and 116.4 ms. Earlier first-sample profiles include input sampling and garbage collection. The App takes two independent numeric arrays already supplied by Core, expands every pair into a mutable target object along with repeated rotation and ID metadata, then extracts another ID array on first preview. Existing typed roots, live readers and the BIM session pattern can avoid that duplication without changing the actual property and Computed inputs.

Retain the ordered authored numeric arrays unmodified. A regular edit starts at the settled Property position. Retain no second presentation baseline. Capture a shared basis per parent during admission, sample world placement once per distinct parent and refresh it on independent invalidation. Retain the workspace bounds of initial origins during that same pass when needed for a frame. Keep actual drop decisions and property edits in the update sample. Reuse that order for keyboard movement. No release-time hydration or geometry pass. Leave existing transaction, board validators, public commands, renderer and other editors unchanged.

Self-review requires proving snapshot reuse, equal displayed and committed positions at handoff, no new field acquisition on an equivalent sample, shared parent identity, reversed membership, direct keyboard movement, rotation, drop, mutation and cancellation. Retain the existing count and last-value assertions when updating the internal target representation. Require the new ownership oracle to fail first. Repeat all 82 Whiteboard functional files, type and production build, browser, lint and full timing gates. Keep seven trials for each high-variance case and three for each remaining control. Include the same prior 40,000-element reference and unchanged other editor gates. Record all measurements.

### First-frame investigation

The final alternating control measured 129.8 ms to the first changed frame, up from the one exploratory reference of 109.3 ms. The same revision measured 110.1 ms for ordinary two-axis dragging. In [the driver](../../../../apps/asyra-whiteboard/scripts/drag-performance.mjs), only the driver sees the trajectory parameter. It sends the same first coordinates for both trajectories. The second sample is the first place they can diverge. The signal is the first rendered change in position after input, separate from the duration to the next browser callback. Investigate sequence effects with three additional paired controls in both/alternating, alternating/both and both/alternating order. Keep all fixed matrix medians unchanged and report both distributions. Check whether the difference persists, without adding a gesture-specific branch.

The paired first frames in milliseconds were 115.5 and 114.0, 116.8 and 112.7, then 111.0 and 110.7, listed as ordinary and alternating respectively. All six had 60 fps and no intervals over 25 ms. The alternating median of 112.7 ms was 3.4 ms above the exploratory reference, below the investigation threshold. The additional controls did not reproduce the initial difference. Its precise cause is unknown. See `startPairCheck.log` and `pair-*.log`. The qualification table retains 129.8 ms.

The source of truth for a movement remains the ordered [Core sample](../../../../packages/core/src/core.ts) at the first effective edit. Read live fields only for genuine invalidations during the gesture. The [movement tests](../../../../apps/asyra-whiteboard/src/performance/__tests__/movement-samples.test.ts) verify identity, consecutive edits, reversal, and no additional position reads for a stationary sample. The [connection index](../../../../apps/asyra-whiteboard/src/projections/board-translation.ts) materializes world coordinates on demand. The [projection work tests](../../../../apps/asyra-whiteboard/src/performance/__tests__/projection-work.test.ts) cover repeated reads, snapshots and sparse changes after rigid movement. All measured gestures changed actual individual elements.

### Qualification results

The local machine was an Apple M3 Max with 48 GiB RAM. Chrome reported 159.0.8154.110. The runs column gives reference and current sample counts. The early one-axis and alternating diagnostics have fewer reference samples. Use those for direction only. Each current case has three independent trials, except for the two seven-trial cases described above. FPS shows median and minimum. Use nearest rank over the 120-sample arrays and the driver p95 for Whiteboard. The p95 column shows the median and maximum of trial p95 intervals. Slow counts all measured intervals over 25 ms, including outliers.

| Selection                | Runs  | Prior fps |         fps |      p95 ms | Slow |
| ------------------------ | ----- | --------: | ----------: | ----------: | ---: |
| Whiteboard 40,000        | 6 / 3 |      56.5 | 60.0 / 55.4 | 16.8 / 33.3 |   10 |
| Whiteboard 39,999        | 6 / 3 |      58.5 | 59.0 / 57.6 | 16.8 / 16.8 |    7 |
| Whiteboard X             | 3 / 3 |       8.4 | 60.0 / 59.5 | 16.7 / 16.7 |    1 |
| Whiteboard Y             | 1 / 3 |       8.6 | 60.0 / 60.0 | 16.8 / 16.8 |    0 |
| Whiteboard alternating   | 1 / 3 |      14.0 | 59.0 / 58.5 | 16.8 / 16.8 |    6 |
| Whiteboard distant frame | 2 / 7 |      53.6 | 59.0 / 51.8 | 16.7 / 33.4 |   26 |
| Whiteboard 1,000 links   | 6 / 7 |      59.2 | 59.9 / 58.8 | 16.8 / 16.8 |   20 |
| Design 8,407             | 3 / 3 |      60.0 | 60.0 / 58.1 | 16.7 / 16.8 |    4 |
| Design 4,512             | 3 / 3 |      60.0 | 60.0 / 60.0 | 16.8 / 16.8 |    0 |
| BIM 40,000               | 3 / 3 |        60 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |
| BIM five groups          | 3 / 3 |      58.5 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |
| BIM 4,512                | 3 / 3 |      60.0 | 60.0 / 60.0 | 16.7 / 16.7 |    0 |

Each stage and current total shows the median and maximum in milliseconds. The prior total is the reference median. BIM's grouped case contains 45,625 members. The 4,512-member BIM control records cadence separately from the current-delivery check.

| Selection                |       Press |         First |        Commit |          Next |          Undo |          Redo | Prior total |         Total | Reduction |
| ------------------------ | ----------: | ------------: | ------------: | ------------: | ------------: | ------------: | ----------: | ------------: | --------: |
| Whiteboard 40,000        |   0.4 / 0.4 | 110.1 / 115.8 | 104.1 / 105.1 | 106.5 / 107.9 | 126.0 / 126.3 | 110.0 / 117.2 |       524.8 | 458.7 / 461.9 |     12.6% |
| Whiteboard 39,999        |   0.6 / 0.7 | 130.4 / 131.4 | 105.4 / 107.6 | 108.4 / 110.3 | 132.5 / 136.8 | 116.2 / 117.8 |       523.9 | 481.6 / 485.1 |      8.1% |
| Whiteboard X             |   0.5 / 0.6 | 106.9 / 110.9 |   77.6 / 97.2 |   78.9 / 98.6 | 101.8 / 193.7 |  83.0 / 102.5 |       797.5 | 369.4 / 502.3 |     53.7% |
| Whiteboard Y             |   0.4 / 0.5 | 110.0 / 111.1 |   93.3 / 95.9 |   94.6 / 97.4 | 116.3 / 117.8 |   81.0 / 81.1 |       780.3 | 399.6 / 399.9 |     48.8% |
| Whiteboard alternating   |   0.5 / 0.5 | 129.8 / 137.3 | 105.7 / 110.3 | 108.7 / 113.1 | 124.0 / 128.2 | 110.8 / 122.2 |       538.0 | 480.4 / 493.8 |     10.7% |
| Whiteboard distant frame |   0.7 / 0.8 | 143.0 / 151.3 | 110.8 / 116.7 | 113.2 / 119.4 | 176.3 / 184.3 | 121.1 / 124.6 |      1123.4 | 557.4 / 568.8 |     50.4% |
| Whiteboard 1,000 links   |   0.6 / 0.7 |   73.6 / 81.7 |     8.4 / 9.1 |     8.7 / 9.5 |   26.0 / 29.9 |   22.1 / 23.7 |       138.2 | 132.0 / 143.2 |      4.5% |
| Design 8,407             | 26.8 / 26.9 |   53.3 / 54.0 |   60.6 / 62.2 |   70.4 / 71.9 |   82.5 / 82.5 |   64.8 / 65.9 |       524.6 | 293.8 / 298.5 |     44.0% |
| Design 4,512             | 19.4 / 19.5 |   37.9 / 38.0 |   36.8 / 39.1 |   40.7 / 42.8 |   42.7 / 44.9 |   33.8 / 34.8 |       311.9 | 173.2 / 175.9 |     44.5% |
| BIM 40,000               |   2.6 / 2.8 | 119.1 / 120.4 | 143.1 / 144.9 | 145.3 / 147.2 | 134.0 / 138.8 | 113.7 / 114.0 |       596.1 | 517.8 / 518.1 |     13.1% |
| BIM five groups          |   3.3 / 3.4 | 139.9 / 146.2 | 161.0 / 166.9 | 166.4 / 174.4 | 158.7 / 167.5 | 130.5 / 141.6 |       714.6 | 595.1 / 633.1 |     16.7% |

The reference stage medians below use the same completion signals. A slower individual stage remains visible even where total latency fell.

| Selection                | Press | First | Commit |  Next |  Undo |  Redo |
| ------------------------ | ----: | ----: | -----: | ----: | ----: | ----: |
| Whiteboard 40,000        |   0.4 | 112.3 |  122.2 | 125.1 | 158.6 | 128.5 |
| Whiteboard 39,999        |   0.6 | 119.7 |  119.8 | 122.0 | 153.0 | 130.9 |
| Whiteboard X             |   0.4 | 228.9 |  174.7 | 177.3 | 222.0 | 168.6 |
| Whiteboard Y             |   0.3 | 236.4 |  159.9 | 161.2 | 215.8 | 166.6 |
| Whiteboard alternating   |   0.4 | 109.3 |  132.0 | 136.5 | 155.2 | 136.6 |
| Whiteboard distant frame |   0.6 | 128.4 |  693.8 | 696.1 | 161.5 | 136.9 |
| Whiteboard 1,000 links   |   0.6 |  66.3 |   16.9 |  17.1 |  24.9 |  23.2 |
| Design 8,407             |  22.0 |  75.4 |   52.5 |  59.2 | 206.6 | 163.0 |
| Design 4,512             |  16.9 |  42.6 |   32.6 |  36.3 | 125.3 |  93.4 |
| BIM 40,000               |   2.3 | 109.2 |  146.9 | 149.1 | 175.4 | 163.6 |
| BIM five groups          |   3.1 | 160.6 |  165.6 | 168.1 | 201.3 | 191.9 |

The median cadence and large independent selection criteria passed. A 60 Hz median does not guarantee one interval for the first change, the end of an edit or history operations. All three editors still have synchronous work beyond a single interval. First movement initializes ownership and delivers actual changes. Completion validates the authored values, settles their observers, records history and publishes one transaction. History applies registered setters in order, updates effective data and settles its publication. On the final matrix, Design 8,407 took 70.4 ms to the next callback after release, up from 59.2 ms. Its history improvements account for most of the total reduction. BIM 40,000 improved its history stages while its first changed frame increased from 109.2 to 119.1 ms. Whiteboard with the distant frame improved the same release signal from 696.1 to 113.2 ms. Its Undo increased from 161.5 to 176.3 ms. These are included in the comparisons. A separate driver dispatch of 181.2 ms in one Design 4,512 run remains unexplained. This was from the earlier qualification run. The other two dispatches in that run were under 18 ms. Compare that maximum with its median.

The earlier BIM independent results included 545.3 ms before shared native placement, 643.2 ms after native placement, and 585.7 ms after numeric targets. The numeric target run also recorded one grouped Redo of 329.6 ms. Other CPU-intensive processes were observed on the shared host. Timing alone does not identify their contribution. No concurrent process was stopped. The three initial binding regressions observed two handle resolutions instead of one, two redundant graphic resolutions and two hierarchy lookups for two proven leaves. The corrected tests require one resolution of the first handle and zero of the other two operations. The separate BIM 4,512 current-delivery probe ran three times on the 9,125-member fixture. Each completed 120 moves at 60 fps with unchanged topology, no geometry builds or captures, and a verified position change. First changed frame measured 28.7 ms median and 33.8 ms maximum. The reference median was 32.6 ms. This probe is separate from the cadence row.

### Local verification

- The focused Framework suite passed 667 tests across 48 files in Collaboration, Factory, Scene Tree, Core, Render, the Pixi engine and Preset. The Apps passed 400 Whiteboard, 262 Design and 236 BIM checks. Another focused run verified 121 App publication and persistence checks after the codec change, including overlapping tests. The browser runs passed 64 Whiteboard, 28 Design and 46 BIM cases. Scenario collection linked 256 distinct tests. Collection is separate from execution. The qualification matrix comprises 29 Whiteboard trials, six Design trials and twelve BIM trials, including three current-delivery controls. The six paired first-frame probes are separate.
- The changed package TypeScript builds, three App type checks and Vite builds, changed-source formatting, naming, diff whitespace, worktree isolation and targeted ESLint checks passed. The lint report includes six ignored browser paths and two existing console warnings. Some production bundles exceed Vite's size advisory. jsdom lacks a canvas implementation for one preset test environment. The real browser checks are separate. No dependency or deployment change was made.
- The local evidence directory is `tmp/whiteboard-latency-review/` under the main checkout. Review `fwEnd.log`, `functionalTarget.log`, `readerGreen.log`, `endPublication.log`, `finalUI.log`, `samplesChecks.log`, `finalGate.log` and the red and green regression logs. Match timing records by `sampled-*-*.log`, `codecDesign-*` and `readerBim-*`. The three editors were measured after the publication change. Whiteboard alone changed subsequently. Its final matrix includes the placement and movement changes. See the additional publication tests in `codecApp.log` and `publicationGreen.log`. Earlier BIM controls and sampled profiles remain alongside the successful runs. See `slotPerf.log` for the separate connection runs and `sampledPerf.log` for the final matrix. See `placedPerf.log` for the preceding on-demand placement trial set. The Whiteboard App tests, type check, production build and browser checks on the final revision are in `samplesChecks.log`. The evidence for input ownership and selective invalidation is in `samplesRed.log`, `recheckRed.log` and `samplesChecks.log`. The prior full and extended results are available in `lastWhiteboard.log` and `lastRepeat.log`. The on-demand path oracle failed with two eager reads before the change and passed with zero eager reads and one shared read on demand. See `rigidRed.log`, `rigidChecks2.log` and `rigidChecks3.log` for the unit, type, production build and browser checks. See `rigidCPU.log` and `rigidPhases.log` for the instrumented builds. No remote CI or full unrelated workspace suite was run.

## Review iteration - selection to movement

This iteration refines P1 and P2 in the same checkout. Only the three Apps,
their direct callers, focused tests and this evidence are in scope. Keep the
Framework, public formats, SDKs, releases and remote branch unchanged.

1. Reproduce duplicate picking, position reads and inconsistent zoom admission.
   Count calls and compare the same screen movement at different camera scales.
2. Reuse the current hover result until the pointer or its dependencies change.
   Keep hierarchy, selection gaps, locked members, hollow interiors and depth.
   A cold press uses the same picking policy. A click must read no movement
   position roots. Do not retain another document or selected object graph.
3. Use Input System admission in CSS pixels. Direct controller input and a
   previously undelivered final point must agree. Latch a drag through reversal.
   A move consumes one constrained displacement for the entire selection.
   Preserve the visible two-axis grid and allow a temporary modifier bypass.
4. The first effective edit samples ordered Property values once. The ordinary
   edit baseline is the authored position. Tests must reach a legal starting
   state through an actual edit, cancellation or replay. Do not seed an
   unowned Computed pose before a press. Preserve reversible previews, independent
   change invalidation and validation before mutation. An unchanged release
   submits the last net edit once without repeating movement.
5. Verify the App owners with focused regressions, type checks, naming, lint
   and review. Measure independent and partial selection drag, connected
   objects, Design and BIM using the existing browser workloads. Report the
   actual phase distribution and any unverified acceptance criteria.

Review boundary: selection resolves intent, Input System admits a drag,
constraints resolve displacement, Core owns the values and transaction.
Do not move a repeated scan to hover or add field-specific Framework paths.

### Selection and movement evidence

The three editors use the authored position for the first ordinary edit. A
press no longer captures a second Computed origin. The former tests entered
a drag by injecting an independent Computed pose. The replacement cases use
the editor's own previews, a reversal or cancellation, and a new drag. BIM
asserts zero new history entries and publications on return to the origin,
then exactly one of each on the next committed move. Whiteboard checks a
partial reversal and cancellation, a later move and the resulting Property.
Design checks unchanged releases, restoration and reuse of the preview buffers.
The Whiteboard grid uses one displacement, with Alt or Option for temporary
bypass. Releasing at the same point keeps the previewed position.

Focused Vitest results were 67 Design, 16 BIM and 69 Whiteboard tests.
Chromium functional checks passed 20 Design, 16 BIM and 25 Whiteboard cases.
All three App type checks passed. The Design timing probe counts batch IDs
and forwards the original arguments to Core and the renderer. Its separate
work-count run verified 128 full previews including warmup, 120 render batches
for 120 measured frames and 1,008,840 rendered rows. No position writes
occurred during the preview. Undo and Redo restored and repeated the edit.

The following are individual local Chromium runs. Times are milliseconds.
First measures the first frame with movement. Next starts at release and
includes commit. Whiteboard measures press dispatch inside the page, while
Design and BIM time the Playwright mouse-down call. Compare press times only
within the same harness. Steady FPS excludes startup and release.

| Workload                                  | Press | First | Steady FPS | Commit |  Next |  Undo |  Redo |
| ----------------------------------------- | ----: | ----: | ---------: | -----: | ----: | ----: | ----: |
| Design 8,407                              |  10.9 |  84.9 |       60.0 |   52.0 |  59.4 |  73.2 |  59.3 |
| BIM 40,000 independent members            |   2.2 | 109.7 |       60.0 |  157.4 | 159.8 | 143.3 | 127.4 |
| BIM five groups containing 45,625 members |   3.3 | 145.5 |       60.0 |  170.2 | 172.9 | 169.8 | 136.8 |
| Whiteboard 40,000                         |   0.4 |  94.0 |       60.0 |  105.1 | 107.5 | 114.8 | 109.6 |
| Whiteboard 39,999 of 40,000               |   0.5 | 103.8 |       60.0 |   98.9 | 101.3 | 116.6 | 111.4 |
| Whiteboard 1,000 moving endpoints         |   0.6 |  63.1 |       60.0 |    7.8 |   8.1 |  24.4 |  20.8 |

Whiteboard recorded zero stale positions, incorrect previews, stale routes,
incorrect links or intervals above 25 ms across the measured 120, 120 and
600 frames. The earlier same-workload control recorded 58.54, 56.69 and
59.60 FPS. Machine load can affect these single runs. First presentation and
large releases still exceed one display interval.

The local evidence in `tmp/whiteboard-latency-review/` includes
`gestureFinalUnits.log`, `gestureDesignUnit3.log`, `gestureTypes3.log`,
`finalDFun.log`, `finalBFun.log`, `finalWFun.log`, `gestureFinalBim/`,
`gestureDesignRecheck/`, `gestureDesignRecount/`, `baseline-gesture-*.log`
and `finalWB-*.log`. The first Design timing run exposed an obsolete probe
for a field called `columns`. Only the corrected timing and work-count runs
are used above.

## Computed delivery and gesture settlement - P0 through P7

```task-context
{
  "version": 1,
  "mode": "plan-task",
  "objective": "Remove duplicate computed, rendering and settlement work across Design, Whiteboard and BIM",
  "base": { "ref": "codex/whiteboard-latency-review", "sha": "5b2db4b9b1894d4162e4f44c4bf176438d7133b2" },
  "prerequisites": [],
  "plan": {
    "path": "docs/ai/framework/plans/editor-gesture-and-batch-ownership.md",
    "section": "## Computed delivery and gesture settlement - P0 through P7",
    "closeoutOwner": "Editor architecture maintainer"
  }
}
```

### Scope and stop conditions

Review the existing calls, owner contracts, direct tests and measurements on this base.
Limit changes to the gesture, Computed, Property, event subscription, Render, Preset
and three App owners listed below and their direct documentation and tests.
Preserve existing file, history, network and observer contracts, caller ownership of
inputs, gesture policies, public validation and synchronous completion. No SDK, CLI,
releases, new dependencies, special cases for benchmark shapes or sizes, changes
to unrelated tools, remote operations or new persistent data. Stop for local review
after the correctness, work and performance gates. Record failed trials and revisit
the responsible step before another implementation cycle.

### Steps and evidence

| Step | Change                                                                                                                                                                                               | Proof                                                                                                                                                                                                                                          |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0   | Pin the prior source and baseline measurements, trace both event paths, locate public read and write operations. Add formal tests before fixing each uncovered regression.                           | Prove an ordinary edit, effective preview, cancel, release, undo, redo and publication. Reproduce redundant work using counter assertions independent of timings.                                                                              |
| P1   | Keep Computed responsible for accepting fields and detecting changes. Batch multiple components with independent keys, preserve ordered before/after events and subscriber lifetimes.                | Test non-position fields, custom listeners, partial changes, unchanged values, new order, invalid fields, reentry and replacement. No second comparison by a built-in Setter or retained external input.                                       |
| P2   | Consume delivered changes directly in Render. Remove duplicate comparisons and related state where it has no remaining consumer. Preserve binding, raw override and partial update responsibilities. | Count field reads on the first and subsequent accepted samples. Test sparse changes, patch, rebind, stale graphics, hidden and transformed objects, selection, hit testing and renderer disposal.                                              |
| P3   | Use current Computed values for the fields edited by each gesture at settlement, via existing Core accessors and validated Property writes. Remove separately maintained final value sets.           | No preview history, one synchronous authored commit, no extra render of an identical result. Check independent axes, reverse, return to base, distinct last input, interruption, read-only, group and Frame reparenting in target coordinates. |
| P4   | Reuse resolved owners within a valid operation. Avoid rebuilding unchanged projections. Preserve changes, independent scene consumers and transaction ordering.                                      | Count property lookups and projection calls. Test replacement, custom validation, nested and shared owners, ordinary API edits, replay, rejection and rollback. No global observer switch or feature-specific fields.                          |
| P5   | Gate Design hover from press until termination. Narrow pointer and vector subscriptions and localize row state.                                                                                      | Check ordinary hover, press before threshold, drag, interrupted commit, wheel pan/zoom and release. Verify unrelated batches do not require per-event snapshots for these handlers. Check vector changes, selection, collapse and row updates. |
| P6   | Review Preset spatial and BIM geometry at the field boundary. Use component changes for editable parameters and avoid adapter-side diffing of delivered fields.                                      | Exercise distinct geometry and appearance changes, shape replacement, nested vector children, unchanged siblings, mesh resources, reload, undo and redo. Verify positions do not rebuild geometry. Preserve existing document decoding.        |
| P7   | Rebuild local dependencies, run affected package contracts and App tests, exercise the three real browser workloads and inspect the final diff.                                                      | Apply the original cadence, accuracy, history, comparison and regression gates above to the same source. Record timings separately from diagnostic counters. Review any unexplained regression before handoff.                                 |

### Measurement and review

Use Taipei 8,407 and 4,512, multi-101 40,000 independent, grouped and 4,512,
Whiteboard 40,000 and 39,999, mixed axes and the 1,000 endpoint workload.
Use at least three comparable runs of each primary workload, report medians,
steady p95 and actual errors. Measure press, first frame, commit, release to
next callback, Undo and Redo. Sum per run with commit counted only inside
release. Compare to the same drivers on the base and the original project
targets. No timing probes in acceptance runs. Verify the original stationary,
route, persistence and membership checks. Review failures against raw results.
Use explicit browser commands separately from source tests. Run naming,
type, formatting and lint checks on the affected owners. Leave the diff local.

### Pre-implementation review

- A drag can change parent space. Retain structural drop intent and derive
  target-local coordinates from the final pose before moving the node.
- A field that returned to its base must disappear from history. A field last
  changed earlier in the same gesture must survive a later unrelated axis.
  Compare through the Property owner and test both sequences.
- Use active component accessors at release. Reusable event payloads expire
  when delivery returns. No whole-Computed copy, inferred inverse of a derived
  field or assumption that every property has a single scene consumer.
- Wheel ends the active gesture under its existing cancel policy. Test it
  without changing its mapping. Keep ordinary event order, external listeners
  and feature isolation across editors.
- Retain separate spatial engine resource management and persisted geometry
  identity. A field-level improvement must be observable after reload and
  replay, including an update of one independently editable child.

### Local verification of P0 through P7

The follow-up uses the same input and completion signals as the original
comparison. The immediate control is the unmodified source at `5b2db4b9b`.
The change set is local. Timing and work-count runs use separate browser
sessions. No clock threshold was added to a functional test.

| Step | Result and remaining boundary                                                                                                                                                                                                                                                                                                                                                |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0   | Collected three uninstrumented controls for each main independent workload. Reproduced the extra reads and deliveries in owner tests before changing behavior.                                                                                                                                                                                                               |
| P1   | Computed admits numeric changes once. Its Setter still provides ordered before and after values. Partial samples use their accepted rows. The sparse test now observes nine reads for nine fields, down from eighteen. Prior samples become invalid on replacement, other writes or loss of component ownership.                                                             |
| P2   | Render consumes admitted fields without a second value comparison. A renderer that missed a write must restore its own bindings. Tests exercise failed delivery, a changed binding and independent readers.                                                                                                                                                                  |
| P3   | All three movement commands read the edited keys through Core at release. They send a validated Property update and keep ordinary history and publication. A different last pointer sample is processed once. Frame reparenting converts the final pose to destination coordinates.                                                                                          |
| P4   | Core resolves targets inside one PropsManager operation. Only that manager can lend the ordered component references. Membership changes invalidate the resolution. A matching effective projection can skip a redundant submission, while another scene, a divergent value or a changed membership still gets its update.                                                   |
| P5   | Design rejects hover from press through session termination. Wheel still interrupts the session. Live typed batch subscribers omit unrelated events. Visible layer rows observe their own selection relation and hover state. Vector consumers avoid scanning unrelated changes.                                                                                             |
| P6   | Spatial geometry and appearance retain their Property Component identities. Scalar delivery forwards the change. Replacing a whole structured value still requires finding changed or removed children without individual events. Mesh resources stay with Render. A rotation updates extents without the previous three geometry reads. Movement does not rebuild geometry. |
| P7   | Ran affected owner, interaction, work-count and real-browser performance checks. The timing matrix below uses the final runtime with all seven package builds.                                                                                                                                                                                                               |

#### Verification scope

- 566 passing Vitest cases in 55 files across 19 focused invocations. The
  input filter selected wheel and drag cases and excluded 26 unrelated cases.
- 103 passing browser interaction cases across Whiteboard (41), Design (30)
  and BIM (28 plus four zoom cases). The separate BIM handoff check sampled
  1, 211 and 4,512 selected members. Each case used one preview and one
  Property command, read one Computed owner per member and produced no
  snapshot loads, saves or Property rereads. For 4,512 members the initial
  resolution made 4,512 Property lookups. Preparation made zero more,
  down from 4,512. The replacement test rejects a changed owner.
- The first BIM diagnostic overlapped a dependency rebuild. The isolated
  rerun exposed a probe that expected old per-element preview rows. The
  updated probe checks every axis and member of the actual field batch.
  Two preliminary timing rounds preceded the sparse and owner-read fixes.
  Neither is mixed into the final matrix.
- Package builds, app type checks, 8,284 naming and delivery checks,
  changed TypeScript formatting and focused lint passed. The existing
  Feature System console warnings remain. The two normally ignored BIM
  probe files were also linted explicitly.

#### Steady movement

Each row reports median and worst per run. The slow column counts all
intervals over 25 ms across runs. Error counts include stale or incorrect
output and failed history checks where measured. The connection fixture
moves 1,000 endpoints over 600 measured samples and eight warmup samples.
Its 608,000 route builds per run use no obstacle graph search. Obstacle
correctness is checked separately. Cadence here cannot predict the cost
of arbitrary dense obstacle routing.

| Selection                | Runs |         FPS |      p95 ms | Slow | Errors |
| ------------------------ | ---: | ----------: | ----------: | ---: | -----: |
| Whiteboard 40,000        |    3 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |      0 |
| Whiteboard 39,999        |    3 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |      0 |
| Whiteboard X             |    3 | 60.0 / 60.0 | 16.8 / 16.8 |    0 |      0 |
| Whiteboard Y             |    3 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |      0 |
| Whiteboard alternating   |    3 | 60.0 / 60.0 | 16.7 / 16.7 |    0 |      0 |
| Whiteboard distant frame |    3 | 60.0 / 60.0 | 16.7 / 16.7 |    0 |      0 |
| Whiteboard 1,000 links   |    3 | 60.0 / 59.8 | 16.8 / 16.8 |    2 |      0 |
| Design 8,407             |    3 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |      0 |
| Design 4,512             |    3 | 60.0 / 60.0 | 16.7 / 16.8 |    0 |      0 |
| BIM 40,000               |    3 | 60.0 / 60.0 | 16.8 / 16.8 |    0 |      0 |
| BIM five groups          |    3 | 60.0 / 60.0 | 16.7 / 16.7 |    0 |      0 |
| BIM 4,512                |    3 | 60.0 / 60.0 | 16.7 / 16.7 |    0 |      0 |

#### Latency

All durations are milliseconds. Each pair gives the median and maximum.
Total is computed per trial from press, first changed frame, release to
next frame callback, Undo and Redo. The callback includes synchronous
commit. It does not measure display scanout. The BIM 4,512 control measures
cadence only in this driver. Five BIM groups contain 45,625 members.

| Selection                |       Press |         First |        Commit |          Next |          Undo |          Redo |         Total | Original | Reduction |
| ------------------------ | ----------: | ------------: | ------------: | ------------: | ------------: | ------------: | ------------: | -------: | --------: |
| Whiteboard 40,000        |   0.4 / 0.4 |   90.7 / 91.9 | 106.8 / 109.9 | 109.1 / 112.3 | 114.3 / 115.8 | 106.3 / 111.7 | 423.5 / 429.4 |    524.8 |     19.3% |
| Whiteboard 39,999        |   0.6 / 0.6 |  99.4 / 101.9 | 104.9 / 106.1 | 107.1 / 108.8 | 117.3 / 134.3 |  99.5 / 298.7 | 423.8 / 644.3 |    523.9 |     19.1% |
| Whiteboard X             |   0.4 / 0.4 |   85.0 / 88.1 |   80.9 / 86.5 |   82.3 / 87.7 |   82.0 / 84.8 |   73.7 / 79.3 | 329.0 / 332.5 |    797.5 |     58.7% |
| Whiteboard Y             |   0.5 / 0.5 |   87.6 / 92.0 |   84.8 / 90.2 |   86.1 / 91.6 |   88.4 / 89.2 |   71.5 / 73.8 | 334.8 / 339.3 |    780.3 |     57.1% |
| Whiteboard alternating   |   0.3 / 0.5 |   90.3 / 92.7 | 106.4 / 111.6 | 108.7 / 113.9 | 119.3 / 123.7 |  99.9 / 111.2 | 429.8 / 430.5 |    538.0 |     20.1% |
| Whiteboard distant frame |   0.5 / 0.6 | 131.9 / 135.7 | 108.3 / 116.0 | 113.2 / 118.6 | 158.9 / 159.2 |  96.9 / 103.4 | 507.2 / 511.7 |   1123.4 |     54.9% |
| Whiteboard 1,000 links   |   0.6 / 0.7 |   65.1 / 67.5 |     7.9 / 8.3 |     8.2 / 8.6 |   21.3 / 22.3 |   19.1 / 21.4 | 116.6 / 117.1 |    138.2 |     15.6% |
| Design 8,407             | 10.6 / 12.4 |   39.7 / 39.9 |  56.0 / 158.6 |  63.4 / 166.1 |   65.2 / 68.7 |   44.1 / 47.1 | 222.7 / 332.4 |    524.6 |     57.5% |
| Design 4,512             |  9.1 / 10.6 |   22.3 / 27.4 |   29.3 / 38.2 |   32.8 / 42.7 |   32.0 / 41.3 |   21.7 / 24.3 | 115.8 / 146.3 |    311.9 |     62.9% |
| BIM 40,000               |   1.9 / 2.4 |  98.9 / 131.9 | 148.6 / 188.7 | 150.7 / 191.1 | 138.0 / 139.0 | 115.9 / 117.9 | 498.6 / 582.3 |    596.1 |     16.4% |
| BIM five groups          |   2.8 / 3.0 | 122.7 / 128.0 | 154.0 / 172.3 | 158.4 / 174.7 | 148.7 / 154.7 | 123.9 / 132.2 | 559.1 / 584.3 |    714.6 |     21.8% |

#### Immediate comparison

Each cell gives the median on the immediate control followed by the local
result. The original 10% target applies to the original reference above.
The figures here isolate this follow-up. A negative reduction means an
increase. These samples describe this machine, browser and workload.

| Selection         |       Press |        First |        Commit |          Next |          Undo |          Redo |         Total | Reduction |
| ----------------- | ----------: | -----------: | ------------: | ------------: | ------------: | ------------: | ------------: | --------: |
| Whiteboard 40,000 |   0.4 → 0.4 |  95.3 → 90.7 | 100.6 → 106.8 | 103.0 → 109.1 | 115.9 → 114.3 | 102.7 → 106.3 | 423.2 → 423.5 |     -0.1% |
| Design 8,407      | 10.5 → 10.6 |  89.8 → 39.7 |   55.0 → 56.0 |   62.4 → 63.4 |   67.5 → 65.2 |   56.5 → 44.1 | 297.9 → 222.7 |     25.2% |
| BIM 40,000        |   2.6 → 1.9 | 114.9 → 98.9 | 146.8 → 148.6 | 149.3 → 150.7 | 144.2 → 138.0 | 123.9 → 115.9 | 529.1 → 498.6 |      5.8% |

#### Review findings

- The 36 runs meet the cadence and correctness gates. All three main
  workloads clear the original combined latency target. No median stage
  regression exceeded both 5% and one display interval against either
  available reference. This does not imply frame-length settlement.
- Whiteboard's overall 40,000-member latency is effectively unchanged
  from the immediate control. Its first frame improved by 4.6 ms while
  commit increased by 6.2 ms. At 39,999, Redo took 298.7, 99.5 and
  96.4 ms. Two slow intervals occurred in the first connection run.
- Design's first frame took 39.7, 39.9 and 39.2 ms. Its second commit took
  158.6 ms compared with 56.0 and 52.6 ms on the other trials. The
  instrumented run observed 120 submissions and 120 frame flushes for
  1,008,840 element updates. All 8,407 selected vectors moved. Authored
  writes during preview were zero. Release carried 16,814 fields.
- BIM's first independent release took 191.1 ms. The next two each
  took 150.7 ms. Each of three separate 4,512-member delivery checks
  recorded 120 submissions, 541,440 member updates, 1,624,320 field
  updates and no mesh builds or snapshot captures.
- Outliers remain in the reported maximums. The samples establish neither
  a bound on worst-case latency nor a cause for the isolated stalls.

Local evidence is under `tmp/whiteboard-latency-review/` in the primary
checkout. The control set uses `control483*`. The current series uses
`v483WB*`, `v483D*`, `v483comparisonD*` and `v483B*`. Separate counters
are in `v483workD/`, `v483bDelivery/` and `v483verifiedOwners/`. The run
logs are `v483units.log`, `v483functional.log` and `v483timing.log`.

## Core field synchronization and replay lookup reuse

```task-context
{
  "version": 1,
  "mode": "plan-task",
  "objective": "Resolve live fields during Core target admission and reuse valid adjacent replay owners",
  "base": { "ref": "codex/whiteboard-latency-review", "sha": "5b2db4b9b1894d4162e4f44c4bf176438d7133b2" },
  "prerequisites": [],
  "plan": {
    "path": "docs/ai/framework/plans/editor-gesture-and-batch-ownership.md",
    "section": "## Core field synchronization and replay lookup reuse",
    "closeoutOwner": "Editor architecture maintainer"
  }
}
```

### Scope and acceptance

The immediate control is the local P7 source measured in the v483 series above,
including the pending edits on this branch. Keep all unrelated work. Limit
discovery to the public element property API, target admission, the synchronous
property replay subscriber, the three movement callers and their direct
contracts, tests, documentation and measurements. Keep Observer, projection,
event formats, Computed setters, transaction boundaries and history semantics
unchanged. Exclude packaging, releases, SDK, CLI, dependencies and remote work.

1. Establish regression tests before changing production behavior. Count reads
   and lookups separately from timings. Exercise missing or invalid input,
   shared and multiple owners, unchanged fields, custom values, partial keys,
   ordered history, restoration on failure and distinct batches.
2. Expose syncComputedToProperty on Core for explicit element IDs and registered
   input keys. Resolve each requested element once for admission, read each
   requested field once through its live accessor and use the existing mutation,
   validation, options, receipt and transaction path. Remove the pending numeric
   reader helper once all callers and its tests have migrated.
3. Use this operation at ordinary release in Design, Whiteboard and BIM. Keep
   transformed Frame drops, membership validation, cancellation, independent
   axes, return to base and interruption behavior. Verify the final sample,
   actual committed fields, history, publication and absence of preview writes.
4. Limit owner reuse to adjacent field events within one synchronous replay
   delivery. Cover A,A,B,A, separate batches, membership changes, unavailable
   revisions, custom setters, per-event options, exceptions and cleanup.
   Preserve order, validation, accessor scope and applied notifications.
5. Rebuild affected packages. Check naming, types, formatting, lint, direct
   contracts and the three App functional browser suites. Repeat the P7 workload
   matrix in three rounds without concurrent measurements. Keep counters
   separate. Compare per-run medians against v483 with commit inside release.
   Report first frame, press, commit, release, Undo, Redo, steady FPS, p95,
   outliers and errors. Preserve P7 accuracy, cadence and combined latency gates.
   Investigate a median stage increase exceeding both 5% and one frame.
   Review only this delta and direct consumers. Stop for review without pushing.

### Review before implementation

SceneTree already resolves the active element and registered inputs. Read
requested values there using the existing field accessor, before the first
write, and reuse Core's prepared mutation path. Reject invalid live values and
unregistered inputs before applying anything. Retain the App conversion when
an edit changes coordinate spaces. For replay, the manager already exposes a
membership revision. Only reuse a successful lookup while that revision is
defined and unchanged. Verify replacement and nested execution independently
of speed. Leave the single-event path and unrelated consumers intact.

### Field synchronization and replay verification

In the BIM release probe, 1, 211 and 4,512 selected members used one
target resolution and zero separate Computed readers. For 4,512 members
the two steps together made 4,512 element lookups, down from 9,024.
Resolution still made 4,512 property lookups. Preparation made zero more.
The probe checks all selected identities and each of the three live axes.
With 64 two-field components, each history direction used 64 lookups,
down from 128, with all 128 field operations preserved.

#### Latency in milliseconds

Cells show control → candidate medians across three runs each. The final
column is the slowest candidate combined result. Positive reduction means
less time. The combined measure sums press, first changed frame, release
to next animation callback, Undo and Redo per trial before taking the median.
Commit is inside release. The first-frame interval starts with motion input.
Whiteboard and Design history timings include a frame callback. BIM history
timings stop on command completion. The 4,512-member BIM comparison records
cadence and verifies history without timing each command.

| Workload                 |       Press |   First frame |        Commit | Release to frame |          Undo |          Redo |      Combined | Reduction | Worst |
| ------------------------ | ----------: | ------------: | ------------: | ---------------: | ------------: | ------------: | ------------: | --------: | ----: |
| Whiteboard 40,000        |   0.4 → 0.4 |   90.7 → 89.7 |  106.8 → 89.3 |     109.1 → 92.4 | 114.3 → 104.4 |  106.3 → 93.9 | 423.5 → 385.5 |      9.0% | 388.2 |
| Whiteboard 39,999        |   0.6 → 0.6 |   99.4 → 99.8 |  104.9 → 93.5 |     107.1 → 96.5 | 117.3 → 106.0 |   99.5 → 98.9 | 423.8 → 399.3 |      5.8% | 419.7 |
| Whiteboard X             |   0.4 → 0.4 |   85.0 → 84.6 |   80.9 → 69.3 |      82.3 → 71.5 |   82.0 → 75.7 |   73.7 → 69.3 | 329.0 → 307.7 |      6.5% | 308.3 |
| Whiteboard Y             |   0.5 → 0.5 |   87.6 → 83.3 |   84.8 → 68.1 |      86.1 → 75.3 |   88.4 → 74.7 |   71.5 → 74.6 | 334.8 → 312.8 |      6.6% | 313.6 |
| Whiteboard alternating   |   0.3 → 0.4 |   90.3 → 89.2 |  106.4 → 96.0 |     108.7 → 99.0 | 119.3 → 104.7 |   99.9 → 97.7 | 429.8 → 387.1 |      9.9% | 458.7 |
| Whiteboard distant frame |   0.5 → 0.6 | 131.9 → 125.3 | 108.3 → 100.7 |    113.2 → 103.4 | 158.9 → 155.3 |   96.9 → 99.8 | 507.2 → 472.1 |      6.9% | 521.4 |
| Whiteboard 1,000 links   |   0.6 → 0.6 |   65.1 → 66.7 |     7.9 → 7.3 |        8.2 → 7.6 |   21.3 → 22.3 |   19.1 → 20.1 | 116.6 → 119.1 |     -2.1% | 127.9 |
| Design 8,407             | 10.6 → 10.2 |   39.7 → 38.5 |   56.0 → 51.2 |      63.4 → 57.8 |   65.2 → 61.3 |   44.1 → 39.1 | 222.7 → 206.3 |      7.4% | 217.7 |
| Design 4,512             |   9.1 → 9.9 |   22.3 → 23.2 |   29.3 → 32.6 |      32.8 → 36.6 |   32.0 → 36.5 |   21.7 → 24.4 | 115.8 → 133.9 |    -15.7% | 136.5 |
| BIM 40,000               |   1.9 → 1.8 |   98.9 → 89.9 | 148.6 → 127.0 |    150.7 → 129.1 | 138.0 → 120.7 | 115.9 → 105.0 | 498.6 → 444.7 |     10.8% | 469.7 |
| BIM five groups          |   2.8 → 2.5 | 122.7 → 113.3 | 154.0 → 144.9 |    158.4 → 147.4 | 148.7 → 138.4 | 123.9 → 116.0 | 559.1 → 516.4 |      7.6% | 523.1 |

#### Movement cadence

FPS and p95 show the median of three runs. Slow frames are the sum of
intervals over 25 ms. The link case exercises 1,000 moving endpoints with
no obstacle search. The interaction suite separately checks obstacle routing.

| Workload                 |         FPS |      p95 ms | Slow frames | Candidate errors |
| ------------------------ | ----------: | ----------: | ----------: | ---------------: |
| Whiteboard 40,000        | 60.0 → 60.0 | 16.7 → 16.7 |       0 → 0 |                0 |
| Whiteboard 39,999        | 60.0 → 60.0 | 16.7 → 16.7 |       0 → 0 |                0 |
| Whiteboard X             | 60.0 → 60.0 | 16.8 → 16.8 |       0 → 0 |                0 |
| Whiteboard Y             | 60.0 → 60.0 | 16.7 → 16.8 |       0 → 0 |                0 |
| Whiteboard alternating   | 60.0 → 60.0 | 16.7 → 16.7 |       0 → 1 |                0 |
| Whiteboard distant frame | 60.0 → 60.0 | 16.7 → 16.7 |       0 → 0 |                0 |
| Whiteboard 1,000 links   | 60.0 → 60.0 | 16.8 → 16.8 |       2 → 2 |                0 |
| Design 8,407             | 60.0 → 60.0 | 16.7 → 16.7 |       0 → 0 |                0 |
| Design 4,512             | 60.0 → 60.0 | 16.7 → 16.7 |       0 → 0 |                0 |
| BIM 40,000               | 60.0 → 60.0 | 16.8 → 16.7 |       0 → 0 |                0 |
| BIM five groups          | 60.0 → 60.0 | 16.7 → 16.8 |       0 → 0 |                0 |
| BIM 4,512                | 60.0 → 60.0 | 16.7 → 16.7 |       0 → 0 |                0 |

Local measurements use the same drivers as P7. The control prefix is
`v483` and the candidate prefix is `sync483` under
`tmp/whiteboard-latency-review/` in the main checkout. See
`core-field-sync-runs.csv` and `core-field-sync-review.html` for the 72
individual trials. Instrumented checks are separate. The two changes were
measured together. These samples do not isolate each change's effect on
wall time or establish worst-case latency.

#### Review and checks

- The three largest independent selections cleared the original combined
  latency target. Relative to P7, the reductions were 9.0% for Whiteboard,
  7.4% for Design and 10.8% for BIM. No median stage increased by both 5%
  and a frame interval. At 60 Hz, releases and history commands still take
  multiple frames.
- Design 4,512 was 15.7% slower in the primary series. In the additional
  comparison below the median was 4.1% faster, with a slower third
  candidate run. These trials do not establish a consistent improvement or
  regression for that size.
- The 1,000-link combined measure increased 2.5 ms. The median release
  improved 0.6 ms, with a 1.6 ms longer first frame and 1 ms increases in
  both history directions. Two movement intervals exceeded 25 ms across
  the three link trials. One more occurred in alternating movement.
- The isolated Design counter run delivered 120 submissions for 1,008,840
  element updates with no authored preview writes. Release committed 16,814
  fields. Each BIM delivery trial recorded 541,440 member updates, 1,624,320
  field updates, no mesh builds and no snapshot captures.
- All 450 focused source tests in 43 files passed. The Design DOM result
  checks require the declared jsdom environment. Browser checks passed for
  Whiteboard (41), Design (30) and BIM (44), plus the separate BIM handoff
  probe. The primary comparison used 36 control and 36 candidate measurements.
- Built Props Manager, Scene Tree, Core and Preset. App type checks and three
  production builds passed. Naming, formatting and focused lint passed with
  one existing Core deprecation warning. Vite reported large chunks. The
  jsdom run reported its unavailable canvas context. Actual presentation
  checks ran in Chrome.
- Local logs use `sync483final.log`, `sync483functional.log`,
  `sync483timing.log`, `sync483pairs.log` and `sync483production.log`.
  Additional Design results use `syncPairA*` and `syncPairB*`.

#### Additional Design comparison

Three additional pairs used the same Design driver in A-B, B-A, A-B order. A
is the pre-change source and B is the candidate. Both used the same Vite
measurement harness. The control modules were loaded in memory after verifying
their source against the pre-edit hashes or the unchanged base. These samples
stay separate from the primary comparison.

| Design 4,512  | Press | First frame | Commit | Release to frame | Undo | Redo | Combined |
| ------------- | ----: | ----------: | -----: | ---------------: | ---: | ---: | -------: |
| Before 1      |   9.7 |        24.7 |   27.9 |             33.0 | 31.2 | 22.0 |    120.6 |
| Before 2      |   9.5 |        22.7 |   25.9 |             31.4 | 33.9 | 22.7 |    120.2 |
| Before 3      |  10.0 |        23.0 |   30.7 |             34.1 | 34.0 | 20.3 |    121.4 |
| Before median |   9.7 |        23.0 |   27.9 |             33.0 | 33.9 | 22.0 |    120.6 |
| After 1       |   9.0 |        22.1 |   24.8 |             28.4 | 30.8 | 22.4 |    112.7 |
| After 2       |   9.1 |        21.9 |   28.5 |             32.2 | 32.9 | 19.5 |    115.6 |
| After 3       |  10.1 |        23.6 |   32.6 |             36.4 | 36.2 | 25.0 |    131.3 |
| After median  |   9.1 |        22.1 |   28.5 |             32.2 | 32.9 | 22.4 |    115.6 |

## Interaction cost review across the three editors

Local follow-up to the gesture and batch plan. The editor architecture maintainer owns review. The starting source is 5b2db4b9b with the existing field synchronization work. Only change the following paths, their immediate consumers, regression tests and owner documentation. Keep public storage, field validation, event ordering, synchronous commit, permissions, keyboard commands and undo semantics intact. No SDK, publishing, independent scene mirror or benchmark-specific path.

### Ordered tasks and evidence

1. P0 - Keep the separate first and repeated marquee, stationary membership, prior selection, mixed scene, dense text, 39,999 and 40,000 target cases. Check scale changes separately from edits after zoom. Use the real Taipei 101 design, connected whiteboard sample and multi-tower model for comparisons. Distinguish active CPU samples from input-to-frame time. Capture work counts separately from timings. Add a failing owner regression before each behavior change.
2. P5 - Localize Design selection subscriptions to consumers. Verify closed and open command menus, mounted rows, range selection, scrolling, disclosure, reordering and the selection slot. A selection-only update must not remeasure the entire layer list.
3. P1 - Use existing computed readers for Whiteboard area geometry. Check exact shapes, unfilled interiors, connections, nested transforms, hidden and locked ancestors, toggling and cancellation. Count snapshot requests.
4. P2 - Inspect text density changes in the Pixi adapter. Avoid repeated raster work for reusable text while preserving crisp output, texture limits, content changes and export. Camera changes alone must not author object edits.
5. P3 - Preserve common movement information through generic numeric delivery where provable. Test fractional scales, genuinely distinct motion, sparse edits, transforms, cancellations and history. Never round document values to classify movement.
6. P4 - Consume hover on press. Count pointer queries separately from engine dispatch. Retain selection enclosure semantics, modifier scopes and modifier-only changes. Live area selection owns the last accepted sample. Check release, cancellation and no movement.
7. P6 - Preview BIM marquee membership during motion. Preserve groups, camera projection, lock and visibility, rollback and one final selection. Bound projection work for unchanged geometry and camera.
8. P7 - Review repeated field, clipboard, alignment, frame, drawing, structure, tree and camera work from the audit. Test batch counts, live geometry, world transforms, invalidation and single history entries.
9. P8 - Recheck affected source tests, types, lint and focused three-editor browser workflows. Compare identical trajectories and operations, cold versus warm, input versus frame intervals, with and without selection. Report the 16.7 ms frame target separately from functional integrity. Record gaps and stop before remote changes.

### Feasibility review

Use the existing editor selection subjects, Core computed readers and transactional commands first. Review input admission against the current render event bridge, including a known empty target. Data changes invalidate geometry and visibility independently of camera changes. Retained outputs require explicit scope and invalidation. No change may trade a faster case for stale selection, altered geometry, disabled validation or inconsistent history. Reassess any missing general contract before extending an owner. Stop for review if preserving an existing public behavior requires a conflicting product decision.
