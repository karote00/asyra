# Editor gesture, bounds and batch ownership

Status: Implemented locally and ready for review. No remote delivery.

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

| Step | Owner and decision | Evidence to inspect |
| --- | --- | --- |
| P0 | Use the App scenarios as the behavior authority. Capture both the first effective preview and the committed result. | Whiteboard gesture ownership tests, Design movement feature, BIM movement and selection feedback tests. |
| P1 | The session owns constraints and the last edit. A distinct release is one final input. An identical release ends the gesture. | No intermediate input, unchanged input, one returned axis, an effective presentation different from base, cancellation and one committed edit. |
| P2 | Whiteboard shares one world displacement, gates the visible grid by pitch and limits frame tests to the active gesture. | Off-grid spacing, rotated containment, distant frame reads, selection, endpoint, segment and label interaction. |
| P3 | The 2D preset supplies group content offsets. Geometric size and painted bounds remain distinct. BIM uses linear geometry for the current membership and fresh absolute positions. | Dirty parent reads, group center after movement, reversal, transformed descendants, geometry replacement and replay. |
| P4 | Scene Tree admits ordered members separately from fields. Components own storage and access. Each retained numeric field has one latest absolute sample and an opaque identity. | Non-position fields, different widths, mixed types, shared sources, getter/setter behavior, observers, reordered or replaced members, re-entry and mismatched input. |
| P5 | A mirror acknowledges only successfully applied fields. Renderer binding lifetime follows the viewport. A registered strategy supplies its direct keys. The engine owns native slots. | One mirror read for two consecutive accepted samples. Recheck on lost or intervening writes. Verify partial coordinates, strategy changes, invalid tail values, reattachment and graphics replacement. |
| P6 | Factory preserves occurrence order and one successful publication. The exclusive replay owner can settle one unsliced publication and supply actual restoration. | Compare ordinary and cooperative delivery with an additional scalar owner. Assert yields, full event and publication contents, repeated keys, unchanged writes, interrupted setters and cancelled transactions. |
| P7 | Independent browser runs use the same fixture sizes and original completion signals. | Compare the complete per-trial sums and all cadence rows below. Keep UI, driver, engine and history assertions enabled. |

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

| Selection | Runs | Prior fps | fps | p95 ms | Slow |
| --- | --- | ---: | ---: | ---: | ---: |
| Whiteboard 40,000 | 6 / 3 | 56.5 | 60.0 / 55.4 | 16.8 / 33.3 | 10 |
| Whiteboard 39,999 | 6 / 3 | 58.5 | 59.0 / 57.6 | 16.8 / 16.8 | 7 |
| Whiteboard X | 3 / 3 | 8.4 | 60.0 / 59.5 | 16.7 / 16.7 | 1 |
| Whiteboard Y | 1 / 3 | 8.6 | 60.0 / 60.0 | 16.8 / 16.8 | 0 |
| Whiteboard alternating | 1 / 3 | 14.0 | 59.0 / 58.5 | 16.8 / 16.8 | 6 |
| Whiteboard distant frame | 2 / 7 | 53.6 | 59.0 / 51.8 | 16.7 / 33.4 | 26 |
| Whiteboard 1,000 links | 6 / 7 | 59.2 | 59.9 / 58.8 | 16.8 / 16.8 | 20 |
| Design 8,407 | 3 / 3 | 60.0 | 60.0 / 58.1 | 16.7 / 16.8 | 4 |
| Design 4,512 | 3 / 3 | 60.0 | 60.0 / 60.0 | 16.8 / 16.8 | 0 |
| BIM 40,000 | 3 / 3 | 60 | 60.0 / 60.0 | 16.7 / 16.8 | 0 |
| BIM five groups | 3 / 3 | 58.5 | 60.0 / 60.0 | 16.7 / 16.8 | 0 |
| BIM 4,512 | 3 / 3 | 60.0 | 60.0 / 60.0 | 16.7 / 16.7 | 0 |

Each stage and current total shows the median and maximum in milliseconds. The prior total is the reference median. BIM's grouped case contains 45,625 members. The 4,512-member BIM control records cadence separately from the current-delivery check.

| Selection | Press | First | Commit | Next | Undo | Redo | Prior total | Total | Reduction |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Whiteboard 40,000 | 0.4 / 0.4 | 110.1 / 115.8 | 104.1 / 105.1 | 106.5 / 107.9 | 126.0 / 126.3 | 110.0 / 117.2 | 524.8 | 458.7 / 461.9 | 12.6% |
| Whiteboard 39,999 | 0.6 / 0.7 | 130.4 / 131.4 | 105.4 / 107.6 | 108.4 / 110.3 | 132.5 / 136.8 | 116.2 / 117.8 | 523.9 | 481.6 / 485.1 | 8.1% |
| Whiteboard X | 0.5 / 0.6 | 106.9 / 110.9 | 77.6 / 97.2 | 78.9 / 98.6 | 101.8 / 193.7 | 83.0 / 102.5 | 797.5 | 369.4 / 502.3 | 53.7% |
| Whiteboard Y | 0.4 / 0.5 | 110.0 / 111.1 | 93.3 / 95.9 | 94.6 / 97.4 | 116.3 / 117.8 | 81.0 / 81.1 | 780.3 | 399.6 / 399.9 | 48.8% |
| Whiteboard alternating | 0.5 / 0.5 | 129.8 / 137.3 | 105.7 / 110.3 | 108.7 / 113.1 | 124.0 / 128.2 | 110.8 / 122.2 | 538.0 | 480.4 / 493.8 | 10.7% |
| Whiteboard distant frame | 0.7 / 0.8 | 143.0 / 151.3 | 110.8 / 116.7 | 113.2 / 119.4 | 176.3 / 184.3 | 121.1 / 124.6 | 1123.4 | 557.4 / 568.8 | 50.4% |
| Whiteboard 1,000 links | 0.6 / 0.7 | 73.6 / 81.7 | 8.4 / 9.1 | 8.7 / 9.5 | 26.0 / 29.9 | 22.1 / 23.7 | 138.2 | 132.0 / 143.2 | 4.5% |
| Design 8,407 | 26.8 / 26.9 | 53.3 / 54.0 | 60.6 / 62.2 | 70.4 / 71.9 | 82.5 / 82.5 | 64.8 / 65.9 | 524.6 | 293.8 / 298.5 | 44.0% |
| Design 4,512 | 19.4 / 19.5 | 37.9 / 38.0 | 36.8 / 39.1 | 40.7 / 42.8 | 42.7 / 44.9 | 33.8 / 34.8 | 311.9 | 173.2 / 175.9 | 44.5% |
| BIM 40,000 | 2.6 / 2.8 | 119.1 / 120.4 | 143.1 / 144.9 | 145.3 / 147.2 | 134.0 / 138.8 | 113.7 / 114.0 | 596.1 | 517.8 / 518.1 | 13.1% |
| BIM five groups | 3.3 / 3.4 | 139.9 / 146.2 | 161.0 / 166.9 | 166.4 / 174.4 | 158.7 / 167.5 | 130.5 / 141.6 | 714.6 | 595.1 / 633.1 | 16.7% |

The reference stage medians below use the same completion signals. A slower individual stage remains visible even where total latency fell.

| Selection | Press | First | Commit | Next | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Whiteboard 40,000 | 0.4 | 112.3 | 122.2 | 125.1 | 158.6 | 128.5 |
| Whiteboard 39,999 | 0.6 | 119.7 | 119.8 | 122.0 | 153.0 | 130.9 |
| Whiteboard X | 0.4 | 228.9 | 174.7 | 177.3 | 222.0 | 168.6 |
| Whiteboard Y | 0.3 | 236.4 | 159.9 | 161.2 | 215.8 | 166.6 |
| Whiteboard alternating | 0.4 | 109.3 | 132.0 | 136.5 | 155.2 | 136.6 |
| Whiteboard distant frame | 0.6 | 128.4 | 693.8 | 696.1 | 161.5 | 136.9 |
| Whiteboard 1,000 links | 0.6 | 66.3 | 16.9 | 17.1 | 24.9 | 23.2 |
| Design 8,407 | 22.0 | 75.4 | 52.5 | 59.2 | 206.6 | 163.0 |
| Design 4,512 | 16.9 | 42.6 | 32.6 | 36.3 | 125.3 | 93.4 |
| BIM 40,000 | 2.3 | 109.2 | 146.9 | 149.1 | 175.4 | 163.6 |
| BIM five groups | 3.1 | 160.6 | 165.6 | 168.1 | 201.3 | 191.9 |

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

| Workload | Press | First | Steady FPS | Commit | Next | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Design 8,407 | 10.9 | 84.9 | 60.0 | 52.0 | 59.4 | 73.2 | 59.3 |
| BIM 40,000 independent members | 2.2 | 109.7 | 60.0 | 157.4 | 159.8 | 143.3 | 127.4 |
| BIM five groups containing 45,625 members | 3.3 | 145.5 | 60.0 | 170.2 | 172.9 | 169.8 | 136.8 |
| Whiteboard 40,000 | 0.4 | 94.0 | 60.0 | 105.1 | 107.5 | 114.8 | 109.6 |
| Whiteboard 39,999 of 40,000 | 0.5 | 103.8 | 60.0 | 98.9 | 101.3 | 116.6 | 111.4 |
| Whiteboard 1,000 moving endpoints | 0.6 | 63.1 | 60.0 | 7.8 | 8.1 | 24.4 | 20.8 |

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
