# Rule: Computation Ownership and Data Reuse

## Scope and Failure Pattern

This project-wide rule applies to authorized framework, app, and tool work that
introduces or changes recurring execution paths, derived data, or shared results.
Apply it before the first relevant implementation slice and at its completion.
It does not require auditing untouched paths, adding caches, or moving ownership;
[bounded task scope](bounded-task-scope-and-closure.md) remains authoritative.

Reusing a function is not the same as reusing its computed result. A shared
helper may still rebuild an index, scan a document, clone admitted evidence, or
construct a report on every call. A cache inside a short-lived invocation does
not provide reuse across invocations. Correct output and isolated UI rendering
do not prove that the work behind them has the right lifetime.

## 1. Establish the Work Boundary Before Implementation

Start with one user action or caller request. Compare a change that must
affect the result with one that leaves its dependencies intact. Include the
transition that clears or retires a previous result when applicable. For each
case, identify the required output and effects, then decide which work to do.

- **Required.** Name the consumer or guarantee that needs the result at
  this point. Two reads of the same value may serve different purposes,
  such as initial admission and a stale-input check during apply.
- **Already covered.** Follow the public call on the receiving instance
  through the applied Preset defaults, actual registrations and consumers.
  Check the owner tests for what already runs and reuse valid output.
- **Unnecessary.** If no consumer or guarantee needs an operation for this
  change, skip it before its first expensive read or build. Include the
  cost of deciding to skip. For example, an edit can require validation
  while nobody has requested a report on the edited data.
- **Missing.** Name the first required effect still absent. Check the version,
  public signature and registered callback against the caller and a focused
  test. Supply a missing App binding through an available extension point.
  A gap in the public contract needs a specific unsupported operation. A
  supported call that fails its contract needs a regression test.

For example, [layer registration](../packages/render.md#layer-registration)
shows how an unchanged drawing can still involve coordinate projections.

Trace the affected normal caller path through its helpers, constructors,
getters, and adapters to the material operations they actually perform. Do not
infer cost or lifetime from a function name, return type, folder, or cache field.
For those operations, identify:

- the canonical producer, authoritative inputs, and consumers of its output;
- which inputs affect that output, which change frequently, and which changes
  actually require recomputation;
- the output's valid lifetime and existing reuse path, including where the
  producer or retained state is created and disposed;
- the required validation, isolation, and asynchronous handoff boundaries;
- the expected work count or bounded work growth over a representative sequence,
  and the permanent test that will check it.

Record this briefly in the existing bounded task contract, design or specification. Do not create a separate matrix,
ledger, or plan just for this rule. An unresolved dependency, owner, or lifetime
must be resolved before wiring consumers; adding a cache is not a substitute.

## 2. Consume Completed Work at Its Owning Boundary

- Prefer consuming an already-produced, valid artifact through its owner's
  approved API over reconstructing its meaning from raw inputs in each consumer.
  Do not create another authoritative or editable model to achieve reuse.
- Distinguish input ownership, computation ownership, and storage lifetime.
  One canonical document does not prevent several consumers from independently
  repeating the same projection or preparation.
- Separate invariant preparation, changing-input queries, and optional
  presentation/report work. For example, a changed pose requires a new spatial
  query, but does not itself change mesh topology. A display needing
  admitted evidence must not construct a full report merely to discard its
  other outputs.
- Inspect the full work of a reused helper before adopting it on a recurring
  path. If it combines responsibilities with different lifetimes, separate them
  at the authorized owner, preserving its contract rather than duplicating it
  downstream. If that requires out-of-scope changes, stop and request direction.
- Do not repeatedly scan, serialize, validate, or clone an accumulating result
  when the owner can safely consume an admitted delta. Preserve required final
  completeness and cross-item checks; incremental processing must prove the
  same result and bounded work growth.
- Coalesce or share in-flight work only when requests are semantically
  equivalent and the owner preserves each consumer's cancellation, delivery,
  and error contract. Dropping distinct required inputs is not deduplication.

## 3. Reuse Must Be Valid, Bounded, and Evidence-Driven

First remove unnecessary work or route consumers to existing completed output.
Introduce retained computation caches only when profiling identifies material
cost; caches are optional, not a requirement for every value or helper.

For retained data, define the owner, retained value, all semantic key inputs,
invalidation, bounds, disposal, and uncached/miss behavior. Verify the actual
construction/disposal path: the retained state must survive the intended reuse
sequence, but must not leak into a successor document, session, or configuration.

- Key validity follows semantic dependencies, not a convenient label or time to
  live. Include relevant source revisions, methods, settings, units, tolerances,
  and sampled inputs. A partial result is not a complete result, and evidence
  for one pose or interval does not prove another.
- Reuse follows the authoritative change contract covering every relevant write.
  Unchanged owner values may retain identity; identity alone does not establish
  that no dependency changed. Do not copy or freeze inputs to manufacture cache
  validity. Invalidate the dependent result from the owner's changes.
- Reuse preparation separately from dynamic query results. Reset per-invocation
  cancellation, deadline, work-budget, and error state as required by the owner;
  retained data must not bypass current checks or change numerical guarantees.
- Do not deep-compare or serialize an entire document or mesh on every event
  merely to discover that it is unchanged. Measure key/lookup cost as part of
  the normal path, not just the cached computation in isolation.
- Preserve validation at real trust boundaries, such as imports, plugins, or
  Worker messages. Revalidating untrusted data at a receiving boundary is not
  automatically redundant. Within the same admitted lifetime, consumers may use
  the owner's validated result without repeating admission solely
  for convenience. Do not replace validators with unchecked casts.

An ownership contract is not a requirement to copy, freeze or snapshot data.
For the Framework change path, use the owner's detail changes and their valid
lifetime. Apps submit intent and consume the supported projections; they do not
add defensive payload processing or independent history around those handoffs.
Prove field/value identity and work counts, including the public caller path,
instead of treating a frozen object or equivalent final output as evidence of
correct integration.
- If recomputation is intentionally safer or cheaper than retention, document
  the concrete constraint in the existing task/spec and test its work boundary.
  Never satisfy a reuse count by serving stale, lower-fidelity, incomplete, or
  silently repaired output.

UI component
memoization remains prohibited by
[App Optimization and Maintainability](app-optimization-and-maintainability.md).

## 4. Prove Work and Correctness Together

Before fixing an existing repetition bug, follow
[bugfix test-first](bugfix-test-first.md): prove a permanent test detects the
unnecessary work before changing production implementation. Output-only tests
are insufficient when repeated work is the reported failure.

Use focused tests of the actual owner operations, not just a cache mock, wrapper
call, render count, or the existence of a retained map. Cover the relevant cases:

- cold use establishes correct output and the required initial work;
- repeated use with unchanged semantic inputs performs no unnecessary rebuild,
  read, clone, request, or projection;
- changing only a high-frequency input refreshes its dependent work without
  rebuilding unaffected preparation;
- changing a real dependency invalidates affected output and matches a fresh
  execution, including applicable edits, Undo/Redo, and configuration changes;
- cancellation, failure, disposal, and replacement do not reuse invalid output
  or deliver late results into a successor lifetime;
- multiple consumers or accumulating partial results preserve required
  validation and completeness without redundant full-result processing.

Choose applicable cases and explain concrete exclusions; this is not a mandate
for a new test framework or a combinatorial suite. Add a bounded normal-caller
integration case when construction, scheduling, or adapter lifetime could hide
repetition that a helper-only test cannot detect.

Assert meaningful operation counts or bounded scaling alongside result
equivalence. Count builds, canonical reads, scans, clones, validations, or API
requests according to the contract, not arbitrary private function calls.
Check the same sequence against plausible failures. Repeating the computation
and discarding an unchanged result must fail the work assertion. Skipping a
required refresh must fail the output assertion.
Use representative input and respect existing test resource guards. Timings
supplement deterministic work evidence; machine-specific milliseconds are not
a universal performance guarantee.

## Completion Gate

Do not close the relevant slice solely because outputs, screenshots, or the
existing suite pass. Show that the defined work boundary is enforced along with
correctness and invalidation. Report before/after work evidence for an existing
regression, or the expected counts/bounds for new behavior.

If the test cannot distinguish the redundant path from the intended one, the
evidence is incomplete. Strengthen the owner-scoped test before claiming the
issue is resolved; do not leave the user to rediscover it through manual use.
