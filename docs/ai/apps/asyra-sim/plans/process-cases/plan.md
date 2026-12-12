# Asyra Sim - self-authored etching and lithography cases

## Status and task association

Created 2026-11-07. Revised 2026-12-02 against main at `c444e454a`.
Milestone E delivers the patterned wafer oxide experiment and the directional
section benchmark. Milestones L and B now have runnable workbenches for two-beam exposure, development and geometric transfer into the wafer case. Each case uses
self-authored MIT numerical code. The wafer spec records public measurement
comparisons and the terms for including data in the MIT project.

This plan owns the process experiments. The coordinating agent in this user-owned
chat owns closeout with user product acceptance. R0 and M6 retain their existing
release gates.

Authoritative behavior: [process-cases-v1.md](../../specs/process-cases-v1.md).
Task dependencies and current acceptance: [process-cases.flow.json](process-cases.flow.json).
No task is accepted merely because this document or its flow validates.

## Planning task contract

The revised specification, flow and [plan index](../../PLANS.md) define the
handoffs and acceptance cases for both experiments. Validate the flow and its
dependency graph, check each planned selector, document links and naming.
Implementation tasks publish their own numerical and product evidence.

## Delivery sequence

- Milestone E: Tasks 1-4 deliver the independently verified etching journey.
- Milestone L: a lithography feasibility gate followed by Tasks 5-8 deliver all four lithography stages and timed source motion.
- Milestone B: Task 9 connects compatible cleared openings to etching through a
  declared ideal geometric transfer. It depends on both standalone milestones.

Start each implementation task from a base containing its prerequisites and
follow the [task-context workflow](../../../../workflows/task-context.md).

## Current-source feasibility review

- `apps/asyra-sim/src/init/custom-renderer.ts` uses the supported CUSTOM profile.
  Existing public Preset spatial facilities may be reused; a new renderer or
  speculative Core/official-profile migration is not required by this plan.
- `src/analysis/contracts.ts`, `runner.ts` and `worker-protocol.ts` are built
  around rigid-body snapshots, trajectories and pair results. Their lifecycle
  concepts apply, but field payloads need an explicit process contract. Do not
  broaden collision semantics or fake pairs. No generic solver-plugin framework.
- `src/storage/project-format.ts` and `run-record.ts` assume mechanical run data.
  Reuse the existing storage publication/acknowledgement owner; add explicit
  process artifact admission and dispatch, with a supported schema/version
  transition and unchanged historical mechanical evidence. No second database.
- `src/domain/workcell.ts` has mechanical dimension limits. A material grid owns
  a separate numerical length scale and its validated local-to-scene transform.
- Framework owns intent, transactions, canonical state, subscriptions and render
  mechanics. Sim owns process physics, units, model versions and failure semantics.
- Sim uses the [Simulation SDK clock](../../../../../../sdk/simulation/src/runtime/playback-clock.ts)
  in its viewport controls. Use it to select retained time slices in both
  workbenches. The Worker owns the physical time grid and frozen input schedule.
- The project encoder measures UTF-8 JSON after serializing the full envelope.
  Sim's project session owns acknowledgement, recovery and portable export.
  Measure the two-run comparison through those same owners.
- Use self-authored TypeScript and typed arrays in a module Worker as the
  numerical baseline. Revisit acceleration only if measurements identify a
  limiting kernel at a required workload and an accelerated result can meet
  the same error bounds.

## Task 1 - Prove etching feasibility

Owner: Sim numerical model preparation. Inputs are the synthetic speed laws,
material section and App limits. Produce independent E01-E05 oracles, permanent
small proofs and an etching workload that fits the browser budget. Scope covers
process analysis and its adjacent numerical and browser tests, plan, spec and flow.

Derive the front sign, crystal-frame mapping, angular approximation and exact
constant-rate plane advance.
Measure plane displacement, circle shrinkage, and depth and undercut for one
isotropic opening against the [etching acceptance cases](../../specs/process-cases-v1.md#etching-acceptance).
Predeclare grid/time refinements and tolerances. Record errors and the measured
browser baseline specified below. Size representative paired outputs for export.
Freeze the shared geometry handoff as one ordered interval in metres on the
material surface, together with its frame and source identity.

Exit when the etching proof cases and budget have current evidence. Revisit the
etching model here if those measurements exceed its limits. Optical sampling,
reaction, scan and development are evaluated at the lithography feasibility gate.

## Task 2 - Own process definitions and detached execution

Depends on Task 1. Owners: Sim domain/common APIs, Feature and analysis lifecycle.
Input: validated material/mask definitions and numerical settings. Output: detached
snapshots and bounded completed/partial/failed process artifacts.
Allowed future scope: `src/domain`, `common-apis`, `features`, `init`, process-owned
`analysis` and their tests. Reuse existing framework mechanics through public APIs.

Add admission for units, domain, geometry, synthetic parameters, output schedule
and budgets. Extend the existing App analysis service with explicit process-job
routing while preserving mechanical protocols; no duplicate user-intent runtime.
Worker reads snapshots only. Cancellation, timeout, late callbacks, app replacement
and disposal settle exactly once. Progress cannot write canonical definitions.
Frozen arrays are transferred/copied with explicit ownership; observers cannot
mutate evidence. Invalid output stops at the producing stage.

Exit: invalid input allocates no worker; source edits cannot affect active input;
late/retired results are rejected; one bounded job lifecycle and declared byte
ceilings are proven; mechanical runner tests retain their behavior.

## Task 3 - Implement the etching kernel

Depends on Task 2. Owner: Sim etching numerical method. Input: admitted section,
mask, speed law and time schedule. Output: timed material interfaces and metrics.
Allowed future scope: process-owned `analysis`, pure domain validators and tests.

Implement isotropic then synthetic cubic front propagation, normal/frame mapping,
mask accessibility, exact-time plane offsets and contour extraction. Numerical results are authoritative; UI provides no patch geometry.
No side/bottom boundary bypass. Use separate analytic calculations for test
expectations. Failure belongs to the kernel, not storage or display.

Exit: E01-E05 pass, including independent space/time refinement, boundary failures
and material monotonicity. The mask case measures central depth and each edge's
undercut against the analytic travel distance. The workload fits Task 1's fixed
envelope or reports limits.

## Task 4 - Deliver the complete etching workbench

Depends on Task 3. Owners: Sim UI/projection and storage.
Input: definitions and immutable process artifacts. Output: ordinary configure,
run, inspect, compare, export and reopen journey with acknowledged persistence.
Allowed future scope: `src/ui`, `render-app`, `render-layers`, `common-apis`,
`features`, `storage`, `init`, `samples`, `e2e`, directly affected delivery scripts
and their tests. No numerical decisions in these consumers.

Reuse current automatic persistence and edit history. New process results have
explicit validated storage records, not modified historical collision records.
Source-space contour tests precede close-up browser evidence. Use the SDK clock
to select stored slices. Count zero solver invocations while changing playback
rate, seeking, pausing or moving the camera. Verify unchanged depth at the same
simulated time. Exercise write failure and retry through Sim's storage owner.

Exit when E06 passes, including comparison, export and reopen with two complete
representative runs, the encoded-size limit case, and existing mechanical
journeys. Compare recovered source identity, slices and measurements. Record
peak working bytes and encoded project bytes for the same fixture. This
completes Milestone E independently of the lithography proofs.

### Wafer-scale process delivery

Task 4 also owns the default wafer experiment. Start with a circular silicon wafer,
a thermal oxide film and an already patterned resist. Repeat a rectangular mask
layout at the centers of fully printable dies. Run buffered oxide etching, stop
the bath and remove the resist to inspect the transferred pattern. Use a single
saved rate field and 3D material removal law for wafer site endpoints, local
surface, and a transverse section. Validate center/edge breakthrough, protected
material, finite substrate stop, corner undercut and off-axis sections. Accept a
separate measured film-thickness witness for comparison. Explicitly identify
rate provenance and the limits of a transport-independent empirical model.

The wafer Feature freezes the recipe and mask, computes a bounded per-die
travel field in a module Worker, and retains it through project publications.
Selection, stage and time only project this field. Import checks the envelope,
layout and process evidence before replacing a document. The etching section
benchmark and robot retain their existing project identities. Deliver through the
normal default route, repeat a changed condition and reopen both runs.

## Lithography feasibility gate before Task 5

Depends on Task 4. Sim numerical model preparation owns the small analysis
proofs, adjacent tests and updates to this spec, plan and flow. Use the section
frame and opening contract from Task 1. Select the wavelength, beam widths,
layer dimensions, sample spacing and track that resolve a compatible opening.
Derive L01-L05 oracles for waves, absorption, reaction, developer travel time
and scan dose. Separate optical approximation error from discretization error.
Run a bounded coupled workload in a module Worker and measure its own cold/warm
cost, memory and cancellation latency under the same reporting protocol as
etching. Resolve failed accuracy or budget targets before starting Task 5.

## Task 5 - Implement source placement and scalar optical propagation

Depends on the lithography feasibility gate. Owners: Sim optical domain and numerical method.
Input: two source heads, coherence groups, phase, pose, finite-width beams and
index-matched stack. Output: normalized boundary and internal complex fields,
irradiance, absorbed-energy accounting and explicit approximation limits.
Allowed future scope: optical domain/analysis, pose Feature/API wiring and tests.

Use existing scene transforms and gesture transactions, not robot-joint tracks.
Reject out-of-plane/high-angle/undersampled fields. Implement small direct
transforms and boundary guards before optimizing. Source movement follows an
explicit frozen track; render timing is irrelevant. Only identical numerical
inputs permit field reuse. Mechanical collision semantics remain separate.

Exit: L01-L02 and source edit/undo cases pass; propagation and approximation
errors are distinguished. Every optical-to-material handoff declares frame/units.

## Task 6 - Couple exposure and material reaction

Depends on Task 5. Owner: Sim exposure integrator.
Input: optical field, synthetic reaction/absorption parameters and frozen track.
Output: concentration, dose and absorption at requested exposure times.
Allowed future scope: process-owned analysis/domain and adjacent formal tests.

Resolve source pose/shutter, solve optics using current absorption, advance
reaction and refresh absorption. This bounded iteration is internal to exposure,
not a cyclic task dependency. Maintain explicit static/feedback modes and time
alignment. Enforce physical bounds through stable integration, not result clipping.
Do not assume equal total dose makes different bleaching histories equivalent.

Exit: L03/L05 pass, including static/scan equivalence limits, shutter gating,
time refinement and changed absorption feeding the next optical step.

## Task 7 - Compute developer-accessible resist removal

Depends on Task 6. Owner: Sim development numerical method.
Input: final reaction fraction, initial resist/mask geometry and development time.
Output: arrival times, retained resist, connected cleared openings and metrics.
Allowed future scope: process-owned analysis/domain and tests.

Build the fixed dissolution-speed field and propagate from accessible developer
boundaries only. Distinguish development time from exposure time. Substrate and
hard mask remain protected. No buried voxel deletion based only on dose threshold.

Exit: L04 passes; constant/layered/blocked-domain oracles, refinement and residual
film checks establish usable geometry rather than just an image.

## Task 8 - Deliver the complete lithography workbench

Depends on Task 7. Owners: Sim UI/projection and storage.
Input: source setup, timed motion and four-stage artifacts. Output: inspectable,
comparable, reproducible end-to-end lithography experiments.
Allowed future scope: the same consumer owners as Task 4 plus optical controls.

Show propagation, material absorption, reaction and developed contour with units.
Support pose drag before run and prescribed constant-speed exposure motion.
Vary the presentation rate and seek to the same retained slice using the SDK
clock.
The shutter and source pose follow the frozen exposure timeline. Compare stationary/scanned
and phase/dose changes; export/reopen all required provenance and fields.

Exit: L06 and mechanical/etching regressions pass, including one undo per drag,
zero solve on playback, changed inputs creating new evidence and all failure paths.
Milestone L is complete only when the actual four-stage user journey passes.

## Task 9 - Connect developed openings to etching

Depends on Tasks 4 and 8. Owner: Sim process-to-process conversion.
Input: completed developed geometry and supported transfer settings. Output: a new
etch definition referencing the immutable source and declared ideal transfer.
Allowed future scope: process domain/common API/Feature, consumer UI/storage and
adjacent unit/integration/browser tests; no physical hard-mask etch/strip model.

Admit only one fully cleared connected opening in matching units and frames.
Do not drop residual films, merge openings or silently rescale. Reject unsupported
geometry. Both success and cancel/undo preserve source evidence.

Exit: B01 passes through normal actions, export/reopen and repeat execution;
combined artifacts remain traceable and distinguish ideal transfer from physics.

## Verification and preservation gates

Each automated criterion identifies one test by its file and full title under
the App's Vitest or Playwright configuration. Two cases exercise existing
mechanical behavior. Implement the planned cases at their owner task and publish
individual observations using the supported reporter. Bind evidence to the
tested model and production inputs when wiring the producer. A missing, skipped, interrupted or ambiguous case stays pending
or incomplete. Manual review uses the corresponding current automated evidence.

Use the [browser measurement protocol](../../specs/process-cases-v1.md#error-and-performance-criteria)
for each feasibility gate. Keep scientific error, Worker runtime and rendering
measurements identifiable on the same workload.

Use existing Sim supervised test entrypoints for applicable unit/integration and
browser cases; typecheck, lint and build at completed product slices. Naming
checks precede identifiers and run after their first slice. At final integration, retain applicable heavy and clean-consumer gates under
the repository rules for test scope, authorization and resource guards.
No new dependency or environment tool is selected.

Preservation scope: existing domain/trajectory admission, formal and live
analysis, init/disposal, transaction history, project publications, run records,
comparison and portable export/reopen. Select actual affected formal cases in each
Task Execution Card; shared changes retain existing obligations. Numerical tests
must establish field/contour behavior before screenshots. Resource evidence binds
to stated hardware, source, grid and time step; no unmeasured realtime promise.

Whole-plan completion requires E, L and B journeys on the same source, accepted
numerical/resource evidence, existing behavior preserved, and no required pending
flow criterion. Publication, push, merge and external physical validation remain
separate. The implemented lithography and wafer handoff are available for user product acceptance.
