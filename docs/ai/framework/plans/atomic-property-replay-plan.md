# Atomic property commits and replay

Standalone follow-up to PR 457. The Framework owns the runtime. Whiteboard owns the interaction probe. Keep the element API, synchronous completion, shared format, ordered occurrences and one history entry. A field observer of a completed atomic batch may read the whole applied batch, including its later fields. Do not change the boundaries of explicitly staged, progressive, grouped or custom replay.

## Evidence and decision

Both Apps use `core.updateElementProperties`. Scene Tree resolves field owners. PropsManager already prepares plural changes and Factory stages the reversible fields. Switching to component or shared-source writes would change ownership. No second movement API is needed.

**Superseded baseline.** The initial Whiteboard probe accepted a translated workspace as movement of its children. These historical numbers describe container movement and are invalid as evidence of individual element performance.

On Chrome 159, three paired runs at the PR runtime measured median first release of 341.7 ms and subsequent release of 202.1 ms. First Undo and Redo took 934.2 and 763.2 ms. Each replay dispatched 80,000 direct Render property updates and 80,000 shared inverse preparations for 40,000 elements. A subsequent ordinary inverse move took 204.1 ms but added an entry. It is a cost control only. Selecting progressive replay for this same atomic source produced zero intermediate paint callbacks. Scheduling alone cannot remove the work.

## Task - preserve a complete batch through settlement

- Keep the existing Core, Preset and Factory boundaries. Reuse admitted order, before and after evidence and actual owner changes. Admit only complete, delivered, ordinary reversible batches with the built-in inverse and compatible owner. Use one readiness decision for a whole synchronous source. Preserve every publication ID, occurrence, forward and inverse value, rollback and compensation. Retain scalar semantics for other owners and incompatible evidence.
- Use the existing synchronous event batch mechanism. Add an optional `atomic` registration scope to distinguish complete sources from existing replay windows. An owner registered for replay windows must still receive its original windows. The default stays unchanged. Keep the actual setter and its validation, including no-ops. Capture restoration from actual writes before publishing. Inspect changes as a batch in Scene Tree and Render. Never rebuild independent shared evidence for a suppressed replay entry. Exercise failure before and after mutation, invalidation, repeated fields, custom owners, multiple instances and subsequent individual edits.
- Measure release independently. Inspect initial projection, retained row writes, App readback and admission. Reuse data only when identity, field and effective state are proven. Preserve typed position strategies, current snapshots, per-element snapping, hit testing and live links. Do not prewarm with synthetic edits, replace computed values with authored ones or defer settlement.
- Preserve presentation separately. A later assembly animation can sequence local computed transforms after a complete edit. Its timing, dependencies and interruption belong to the presentation owner. Restore the current base on cancellation or Undo. For actual incremental creation, keep finite commits under a History Group. No timer, animation feature or BIM change belongs to this task.

## Acceptance

Use `MEASURE_HISTORY=1 REPEAT_DRAG=1 node scripts/drag-performance.mjs all 40000 1000 120 1 32` in Whiteboard. Repeat with `except-one 40000 1000 120 1 32` to leave one stationary element. Compare ordinary and instrumented runs separately. The selected roots must move independently. A selected parent covers its descendants without selecting them or changing their local positions. In the flat workload verify local computed and projected positions against each live render position before release. Check the stationary object throughout. Reusing translation-invariant route geometry is valid only after the individual movements have been applied. Do not translate the workspace or create a temporary group for a large selection. Use `PROFILE_DRAG=1` for counts and `COMPARE_PROGRESSIVE=1` for the idle cooperative control. Compare the 600-frame connections fixture at DPR 2, and the Design Taipei area drag over 120 frames. Check every saved and displayed position, selected identities, link endpoints, history depths, loaded, selected and moved pixels, error arrays and first movement. Check atomic observer order, no-op behavior and rollback in permanent owner tests.

Compare multiple same-host samples. Target about one third less first release latency and at least half less replay latency without a slower next gesture or a Design regression. These are local review goals, never functional test timeouts. If the combined change cannot achieve the goal, report the limiting owner before further changes. Do not ship a partial performance claim.

## Revised measurement boundary

Use both the Factory committed status and the first animation frame callback after mouse release. The latter is a browser scheduling boundary and does not establish scanout. For Design and BIM, record the pointer-up origin and the mouse-up offset in their existing Taipei diagnostics. Subtract the offset for mouse-up comparisons. Keep screenshot capture outside this interval. Use each App's real selection and report scene size, selected count and build mode separately.

The corrected browser probe rejects the previous implementation before release. In separate instrumented Whiteboard runs the largest batch observed at release grew from 920,000 events for 12 measured inputs to 5,240,000 for 120. Both include warmup and commit the same 80,000 fields. Inspect deferred local projection delivery separately from authored writes, transaction history and shared delivery. Preserve actual per-element projection and the promised ordered event stream. Stop for review before changing Framework delivery semantics.

## Committed observer review

Keep every public event, identity, order, rollback boundary, synchronous completion and latest-value replay. Add no API or drag flag. Check existing applied and committed subscriptions in all three Apps. Measure the largest committed batch and callback time alongside the release probe before changing delivery. Profile Whiteboard with real individual targets. Separate the cost of routing from derived work. Only optimize work that existing subscriptions can prove redundant. Keep direct API updates, mixed fields, replay and ordinary subscribers observable.

Limit edits to the event publisher, redundant consumers identified by the profile and their focused tests and diagnostics. Require a failing work-count test before implementation, observer ordering and late subscription checks, then repeat the same three browser workloads. Compare selected identities, unchanged exclusions, history, publications and frame timings. Keep hardware timing descriptive. Do not change rendering, selection policy or delivery semantics to improve the numbers.

### Observer results

Keep the existing applied and committed subscriptions. The outer transaction detaches its pending evidence and filters previously delivered projections only when an explicit immediate delivery took place. The bus shares type routing within one observer snapshot. Every raw, matching and batch subscriber keeps the original ordered occurrences. Only subscribers with the built-in type filter first qualify for type routing. Design tests vector dependencies before reading identity. No drag flag, change to the public observer contract or BIM runtime change was required.

Same-host medians for three 120-sample runs, measured from mouse-up to the next animation frame callback, were 393.2 ms for all 40,000 Whiteboard elements, 425.2 ms with one excluded, 177 ms for 8,407 Design elements and 247 ms for 4,512 BIM members. Earlier medians were 1,182.1, 1,218, 679 and 302.8 ms respectively. The largest measured batches kept all 5,240,000, 1,092,910 and 595,584 occurrences in the all-target Whiteboard, Design and BIM probes. The direct API, repeated field, nested transaction, rollback, raw subscriber, late subscription and replay checks passed.

Release latency improved. The per-frame work remains significant. Whiteboard sustained only 14.66 and 7.75 FPS for the two dense selections. Moving 1,000 connected sources averaged 59.51 FPS over 600 samples with five slow frames. Design and BIM work counts and reference pixels matched, while the instrumented FPS medians fell from 57.6 to 55.82 and from 60 to 56.25. A separate BIM hardware test without delivery instrumentation presented all 120 frames in 2,000 ms. Keep the drag performance goal open. The cost of retaining the full ordered stream remains proportional to the number of events.

## Task - local options and observer work

Preserve original mutation options through local property projection, computed listeners, event batches and Preset adapters. Keep existing data-only calls valid. Preserve distinct options when a batch combines fields. Keep projection-only metadata out of the shared payload and inverse policy. Exercise value and record patches, a mixed transaction, a newer release point, equal values, rollback and history. No global drag state. No new command, observer registration surface or App-specific routing.

Keep all committed evidence. Reduce redundant recipient and replay checks without changing scalar order, immediate delivery, finalization failure, replay or list metadata. Test observable work before changing each hot path. Use the existing Taipei and individual Whiteboard fixtures and compare identical selection, movement, committed fields, history and observer counts. Report hardware results separately from correctness. Limit changes to the existing Framework owners, directly affected adapters, tests and documentation. No publishing.

A transaction-wide stop would discard the only committed evidence for listeners that did not consume the preview, including listeners added before commit. A gesture can contain a new snapped endpoint, dimensions, structural edits and unrelated commands. A final flag cannot retroactively classify all prior samples. Immediate deliveries also require exact rollback accounting. A silent transaction therefore conflicts with the current contract. Do not implement that mode.

### Verification - observer delivery

- Verified the event envelope on direct values, patches, property restoration,
  binding replacement and canonical field projections. Adjacent equivalent
  options preserve the existing computed batch. Distinct contexts retain
  their own field order. One frozen default policy per preparation replaced
  64 separate default objects in each direction of the replay test.
- A subscriber attached after the first preview but before outer commit
  received the preview, a nested dimension change and the final position in
  order. Dropping the batch would lose all three. Consumers that read already
  applied fields can avoid local work while other subscribers see every event.
- With only batch subscribers, the scalar dispatcher performed zero event type
  reads and retained the final event for a late subscription. For a repeated
  non-list column, the live UI consumer reduced dependency classification from
  258 calls to one while retaining list changes, structure, patches and replay.
- Chrome diagnostics added a marker independently at preview and commit.
  Design received all 10 marked preview updates and BIM received one. Supplying
  it only on commit left earlier events unmarked. Whiteboard emitted one
  computed update for an equal position and a second update for a corrected
  position and width. The marker was absent from shared publications and
  Undo/Redo. The marker was diagnostic input, not a new control flag.

### Same-host browser checks

Times are milliseconds from mouse-up to the next animation frame callback.
Both final runs are retained in execution order. Other work on the same
machine overlapped the first run. The range is too wide to infer a reliable
end-to-end speedup from these samples.

| Workload | Prior ms | Final ms | Final FPS | Final Undo ms | Final Redo ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Design | 179.8 | 188.9, 166.6 | 59.51, 60.00 | N/A | N/A |
| BIM | 266.2 | 253.5, 267.8 | 52.56, 54.14 | N/A | N/A |
| Whiteboard 40,000 | 390.3 | 403.6, 349.7 | 12.61, 14.69 | 335.4, 288.9 | 275.3, 220.6 |
| Whiteboard 39,999 | 423.0 | 404.6, 399.6 | 7.51, 7.90 | 431.9, 373.1 | 287.4, 294.5 |
| Whiteboard 1,000 connections | 70.7 | 63.5, 67.7 | 59.21, 59.21 | 33.1, 35.9 | 26.1, 27.0 |

Design moved 8,407 elements and matched the loaded, selected and moved
reference images. BIM moved 4,512 members. The delivery probe includes
instrumentation. Its FPS must be reported separately from hardware testing.
Whiteboard committed 80,000 and 79,998 position fields respectively, with
zero stale or incorrect results. The connection runs had 8 and 8 slow
frames out of 600. Stable 60 FPS and low synchronous release latency remain
open. The next investigation should separate retained preview data, rendering
work per input and ordered delivery at commit.

Both standalone BIM hardware runs passed the 120-frame 60 Hz check. The
focused Framework checks passed 302 tests across 22 files. Interaction
checks passed 45 Design, 21 Whiteboard and 3 BIM cases. After default policy
reuse, eight directly affected App checks passed again.
