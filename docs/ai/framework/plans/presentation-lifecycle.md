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
