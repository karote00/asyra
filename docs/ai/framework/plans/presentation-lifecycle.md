# Local presentation and committed transactions

PR #457. Framework and App development. Base 656a5f9df964f0e0906233d58fe45cb7337fc372
includes the atomic property replay checkpoint. The PR owner owns closeout.
The [lifecycle](../ARCHITECTURE.md#required-edit-and-presentation-lifecycle)
and [mode diagrams](../ARCHITECTURE.md#edit-mode-and-animation-mode) are
normative. This replaces the checkpoint's assumption that late subscribers
receive historical computed samples.

## Task - unify presentation and commit

Scope includes Reactive Events, Factory, Scene Tree, property, selection and
UI owners, Core wiring, all Preset installation paths, directly affected
contracts, consumers and tests, Design, BIM and Whiteboard. Keep public
property entry points, reversible occurrence order, synchronous atomic
completion and independent element identity. No delivery switch for an App,
synthetic group, prewarming, deferred final writes, new animation engine,
network preview service, dependency, release or merge.

1. Trace every Preset module from exports and installation through registrations,
   input, schema, features, state, channels, rendering, UI and teardown. Record
   owner, duplicated work, lifetime and disposition for both profiles, including
   optional capabilities and injected cores. Check against public Framework
   facilities before changing ownership. Inspect active consumers and tests.
2. Separate local consumption from committed observation. A computed batch
   expires after application. Preserve canonical order and rollback with the
   Factory journal. Check nesting, no owner, replay, custom events and errors.
   A listener joining during a drag cannot receive earlier samples.
3. Install Scene Tree and UI projection per instance. Bind UI Context to applied
   data for both profiles without a live option. Verify dependent group bounds,
   hierarchy, list metadata, selection and field invalidation. Restore on
   cancel and rollback. Coalesce batch work within a dispatch or replay.
4. Separate history and shared document publication from display. Check
   ordinary, staged, progressive, grouped, failed and nested replay paths.
   Preserve shared channel payload order and identity after success. No
   pre-commit publication, including microtasks or slice completion. Review
   transport failure and retry independently from mutation failure.
5. Align App gestures. Preview locally regardless of peers. Finalize only
   actual changed edit fields through the existing owner, including an unseen
   last sample, snapping, rotated parents and group constraints. Distinguish
   creation, removal, binding and vector topology from scalar preview.
6. Review direct consumer docs, tests, generated references and the final
   diff. Run scoped checks and delivery gates on clean candidates. Stop for
   discussion on a conflicting behavioral contract or an unresolvable blocker.

## Verification and evidence

- Prove the old failure with focused tests first. Inspect dispatch and retained
  work at 10, 100 and 1,000 samples. Require zero queued preview occurrences,
  zero authored writes during movement, no extra presentation on equal commit,
  and zero history or document activity on cancellation, playback or no-op.
- Count affected fields, invalidations and deliveries. Width-only edits write
  width only. Test sparse changes, repeated writes, return to origin, late
  subscription, exceptions and disposal. Compare default and injected cores,
  two simultaneous editors, no UI, 2D and 3D, load, Undo and Redo. During
  atomic replay an observer reading B from A sees the completed batch.
- Use formal browser journeys and scoped unit tests for selection, manipulation,
  resize, cancellation, history, persistence, shared documents and dependent
  rendering. Include Design vector editing, BIM geometry and Whiteboard routing.
  Verify local-only previews with and without peers and commit-only publication.
- Run production Chrome serially on the same hardware. Whiteboard moves
  40,000 independent nodes, 39,999 with a stationary control, and a subset
  updating 1,000 actual connectors. Design uses the Taipei workload and BIM
  the multi-member workload. Verify moved IDs, unmoved controls, link endpoints
  and history values. Report setup, input, release through presentation, Undo,
  Redo, FPS, frame distribution and slow intervals. Separate instrumented
  phases from hardware cadence. Compare the atomic checkpoint on matched
  workloads. Report remaining gaps to sustained 60 Hz without lowering the bar.
- Record source, commands, test counts and measurements with each result.
  Distinguish development evidence from delivery evidence. Close only after
  checking the same candidate and reviewing all handoffs.

## Delivery review - generated inputs

The first candidate exposed independent omissions before any new runtime
edits. The browser selector could not classify two new Whiteboard probe
helpers. The public example count, source digests after the architecture
edit, Turbo edge for Reactive Events and bundled developer guides were stale.
Keep both helpers on the existing four Whiteboard browser proofs. Verify
the typed example count against the actual new block. Run the Turbo graph,
public documentation and developer bundle checks together after every
contract edit. Rebuild generated outputs through their owners only. Recheck
the affected browser run, including Design backend startup, and all routing
dimensions on the clean candidate. Neither an individual green workspace nor
a failed aggregate is a delivery receipt. Do not reuse a failed run.

## Implementation review

The source inventory covers 128 production TypeScript modules under
`packages/preset/src`. Group counts refer to this candidate. Review covered
the declaration, installation, consumer, lifetime and cleanup of each group.

| Modules | Count | Decision and lifetime |
| --- | ---: | --- |
| Entry points, catalog, batch actions, runtime and registration | 15 | Keep composition and reversible registration per Core. Batch actions still express one action. They do not schedule animation or transport. Remove the second UI mode. |
| Composition and defaults | 17 | Resolve 2D and 3D to the same applied-data contract. Acquire prerequisites once per installation. Remove the live UI switch from request resolution, installation and teardown. |
| Components and property definitions | 31 | Keep shape, layout, style, vector and shared field semantics on registered components. Route property results to the matching Scene Tree by manager identity. Release the registration with Core. |
| Events and selection | 8 | Retain current event contracts, selection channels and removal reconciliation. A local sample must not enter history through a selection subscription. |
| Subscriptions | 11 | Replace the committed-scene adapter with applied batches. Scope the adapted result to a tree and dispatch. Separate hierarchy, list fields and element maps. Cache excluded field decisions only at matching column keys in one batch. Flush dependent UI once on replay, independently of unrelated transactions. |
| UI and vector | 2 | Keep UI property registration and topology definitions. Track selected inputs and dependent group bounds in UI Context. Invalidate only dependent values, including membership changes. |
| Render layers | 3 | Keep render ownership and detailed changes. A local projection already consumed by Render does not run again from committed evidence. |
| Spatial | 41 | Keep 3D registration, field ownership, editing, pose, camera, assets, material, geometry, sampling and engine resources with their current owners. Consume field batches in the scene projection. Retain bounds and mesh lifetimes. No second history queue, per-frame full scene reconstruction or App-specific transport. |

An independent transaction overlapping another editor's group replay left
the first editor showing X = 52 instead of 48. The permanent group test
now keeps an unrelated transaction open across Undo and Redo. Projection
settlement waits only for owners whose changes reached that projection.
The default installation test supplies the real projection dependencies.

The old event backlog retained local samples for the transaction lifetime.
On a 48-sample diagnostic with eight warm-up updates, 40,000 rows per
update and 80,000 final fields, the largest release batch fell from
2,360,000 events to 80,000 canonical field events. The journal now keeps canonical occurrences
for successful notification. Local sample delivery has no transaction
backlog or replay slot. Local ordering for structural edits is still
necessary. The immediate option determines when local dependencies are
available, with no permission to publish an unfinished document.

## Verification record

Scoped Vitest runs with one worker passed 615 tests across Factory (231),
Reactive Events (44), Core (68), Preset (103), Scene Tree (15), UI Context
(8), Props Manager (13), Design (53), Whiteboard (72) and BIM (8).
The suites cover publication, replay, rollback, owner isolation, component
writes, projection work, selection, hierarchy, gestures and history.
TypeScript compiled the seven affected packages and checked the three Apps.
The Design collaboration journey used two Chrome windows for four cases
covering creation and movement, pen edits, partial fill and failed edits.
BIM passed seven creation and interruption cases in editor-completion.
The collaboration inventory includes the opt-in high-detail suite on list
only. Its shell contract checks the current E2E report, exit code and
absence of Inspector writers. The source and inventory run passed 37
checks with 11 opt-in evidence scenarios skipped.

### Reproduction

Run the App probes serially with Chrome. Use the authentic development
fixture entry points for Design and BIM and the production benchmark build
for Whiteboard. Keep traced samples separate from natural frame cadence.

- Design - `DESIGN_AREA_DRAG=1 DESIGN_DRAG_WORK=0` with
  `e2e/taipei-area-drag-performance.spec.ts` and the local document backend.
- BIM - `MODEL_HARDWARE_RENDER=1 MODEL_DRAG_DELIVERY=current` with
  `e2e/multi-drag-performance.spec.ts`. Run the delivery diagnostic and
  hardware area selection separately.
- Whiteboard - `MEASURE_HISTORY=1 node scripts/drag-performance.mjs` with
  `all 40000 1000 120 1 32`, `except-one 40000 1000 120 1 32` and
  `connections 40000 1000 600 2 16`. The excluded node must stay fixed.
  The connection run moves 1,000 sources against stationary peers.
  Check actual link geometry, preview freshness, saved positions, Undo
  and Redo. Use `PROFILE_DRAG=1` and 48 measured samples for attribution.

### Local Chrome observations

All times are milliseconds. The first three rows use the prior property
checkpoint. The next three rows use the reviewed source including the
overlapping-editor correction. Setup is press through the ensuing frame.
Commit measures transaction status. RAF measures release through the next
frame. History columns include presentation. No fixed elapsed-time assertion
is inferred from this machine.

| Whiteboard | Setup | FPS | P95 | Slow samples | Commit | RAF | Undo | Redo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Prior 40,000 | 81.1 | 17.65 | 66.7 | 120/120 | 178.8 | 353.9 | 250.6 | 200.3 |
| Prior 39,999 | 108.3 | 18.14 | 66.7 | 120/120 | 177.2 | 349.4 | 242.9 | 194.6 |
| Prior 1,000 links | 15.8 | 59.61 | 16.7 | 4/600 | 18.1 | 62.2 | 29.2 | 28.1 |
| 40,000 | 111.6 | 17.96 | 66.7 | 120/120 | 187.9 | 190.3 | 230.3 | 180.6 |
| 39,999 | 112.7 | 18.00 | 66.7 | 120/120 | 186.7 | 189.4 | 228.6 | 182.0 |
| 1,000 links | 14.6 | 60.00 | 16.7 | 0/600 | 18.6 | 18.9 | 30.0 | 29.8 |

Each case produced one history entry and exactly 80,000, 79,998 or 2,000
changed fields respectively. No stale frames, wrong positions, bad previews,
stale routes or broken links were reported. Two earlier runs of this refactor
measured 275.6 and 301.5 ms to the next frame for all 40,000. The last
190.3 ms result is a sample, not a latency guarantee. All three connection
runs reached 60 FPS over 600 samples.

Design moved all 8,407 selected Taipei elements for 120 samples. The last
two runs recorded 56.25 and 60.00 FPS, P95 33.3 and 16.7 ms, eight and zero
intervals above 25 ms, commit 57.6 and 54.9 ms and next frame 63.5 and
60.6 ms. Both largest release batches contained 16,814 fields. Earlier
iterations ranged from 54.14 to 58.54 FPS against checkpoint runs at
59.51 and 60.00 FPS. Sustained 60 Hz remains unproven for Design.

BIM moved 4,512 of 9,125 members. The hardware path presented 120 frames
at approximately 60 FPS on all three runs. The final traced run reported
120 field submissions, successful commit, Undo, Redo and cancellation.
Its history oracle checks outcomes and does not time individual commands.

### Remaining work to discuss

The standalone 56-update profile attributes 79.8 ms of press time to reading
the initial targets. Each update averaged 55.1 ms including 50.8 ms in local
computed application. Board projection and render flush account for about
6.3 and 5.2 ms per sample within the measured pipeline. Release took 208.5
ms including 183.1 ms for the final property operation. These are inclusive
measurements. Summing nested phases would double count work.

The release backlog has been removed. The current API still processes
2.24 million individual row updates in that diagnostic. A follow-up should
measure field extraction, per-row dispatch and retained scene application
separately before changing any public contract. Preserve the unselected
control, individual identities, immediate local feedback, history semantics
and synchronous final writes. The large-selection drag misses the 16.7 ms
frame target. Recheck Design variance before claiming performance parity.

### Delivery review - creation replay

The packed Design container test caught a transient 0.1 by 0.1 rectangle
when saving immediately after Undo. A later read saw the removal. Creation
requested separate publications for a former stream of drag samples and
its last bounds used a different local delivery policy. Remove that opt-out
and apply final bounds with the same local timing as creation and selection.
The document still waits for successful settlement. The consumer keeps
its immediate Undo assertion and now also checks the 80 by 60 dimensions,
selection identity and Redo values. The rebuilt package passed the focused
consumer case four consecutive times. The 53 Design tests and four real
collaboration journeys passed again. Repeat the clean delivery checks.

### Delivery iteration - distinguish author and peer observations

The held-anchor journey expected the peer to move by 48 while the author
was dragging. The local creation journey expected a non-empty outbound
publication before release. Both assumptions predate commit-only transport.
Review the selected Design journeys at their observation points. Keep
immediate local selection and render assertions. Check that the author sees
the effective anchor and handle positions while the peer document stays
unchanged. Retain the capture from pointer-down through release, require zero
outbound publications while held, then verify final field payloads and peer
convergence. Preserve Undo, Redo, rollback and durable state assertions.
Repeat collaboration, functional, render and discovery checks on the same
candidate. No production change is justified by these obsolete expectations.
