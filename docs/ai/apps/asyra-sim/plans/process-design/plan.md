# Patterned process design and search

Approved 2026-12-12. Starting source 10440e626. This extends the
[process cases](../process-cases/plan.md) with a distinct patterned experiment.
The coordinating agent in the user-owned Sim chat retains closeout with the user.
The [specification](../../specs/process-design.md) and
[process design flow](process-design.flow.json) own the checks.

## Part 1 - Validate the numerical chain

G0-G4 and the computational portion of G5. Sim analysis owns the mask-plane
field, exposure, accessible vertical development, wafer transfer and bounded
search. Reuse the two-beam field, wafer rate calibration, die sampling and
oxide law. Inputs and outputs cross a module Worker as detached values.
Use only Sim process analysis, its focused tests, browser group registration
and the Sim plan, spec, flow and index. No shared runtime, installed dependency,
older experiment format or unrelated worktree change.

The original 24 µm section has 0.25 µm sampling. Its single interval cannot
represent separated rows. Start from a smaller explicit physical field and
verify masks, numerical resolution and column integration against independent
solutions before consuming raster results. Check transferred material and
the slowest and fastest die against independent samples before searching.
Then compare the search to exhaustive isolated trials and test actual Worker
capacity, cancellation and retained size. If any model or resource limit fails,
stop the dependent step and review its owner. Keep failures visible.
Use exact Vitest and Playwright cases, scoped lint, naming and Sim build.

## Part 2 - Compose the studio after PR 417

Wait for the GitHub merge and rebase onto current main. Review actual public
Preset composition, camera, property and selection contracts against Design
and BIM before choosing the adapters. Sim UI, Features, common APIs, registered
properties and project storage own this slice. Use 2D editing and a spatial
inspection view with a shared physical frame. The editable mask and source
recipe produce immutable runs. Compute each derived field at its owner,
use the SDK clock for inspection and retire work on replacement. Preserve the
workcell and both original process routes. Test real editing, cancellation,
undo, redo, changed inputs, comparison, export, rejection and reopen.

## Part 3 - Verify the complete product

G5-G6. Inspect desktop and compact layouts and verify the entire path through
normal controls on the same build. Prove that camera motion and replay have
zero solver invocations. Check affected existing Sim journeys. Map current
formal results through Flow Inspector and keep user acceptance separate.
External delivery requires its own authorization. Real equipment certification,
transient bath CFD and new deposition or implantation modules are outside scope.

### Part 1 review - downstream edits and sensitivity

The first 27-trial comparison found no feasible result in the proposed
example. The two openings joined at high travel. Retain this physics and
the original constraints, space the demonstration features farther apart
and keep the merger regression. The per-job counts also leave an unproven
boundary when repeating a study with only etch times changed. Before closing
this step, bound reusable fields to one live Worker with an 8 MiB cache,
invalidate them with their physical inputs and retire them on cancellation,
failure or disposal. Check the search owner with a known unique optimum
among 1,000 isolated combinations, adjacent measured settings, and timing
and geometry changes. Recheck the Worker including storage, cold and warm
execution. Keep the scope, numeric thresholds and owner gates unchanged.

### Part 1 evidence

The registered Vitest cases cover the sampled mask and developed contour,
direct convolution, dark and saturated rates, time subdivision, depth
refinement, rectangular cell distance, rate calibration and held-out error,
multi-opening transfer and stage continuity. The 27-trial grid was checked
at every die against independent circle intersections. Of 1,000 combinations
in the separate single-solution case, only index 990 passed. None of its
three sampled neighbors passed. A short exposure of 0.80 s opened the
center without meeting width, while 0.40 s could not clear the resist.
Tests preserve both cases.

Chrome 158.0.8127.108 on macOS, Apple M3 Max with 48 GiB, ran the two-opening
128 × 64 grid and 10 × 10 × 10 timing sweep in 44.20 ms cold and 6.20 ms
warm. The interruption after three replies took 0.40 ms from the request
to resolution. The restarted result matched. Two serialized reports used
174,041 bytes. A conservative typed-array allocation bound including the
8 MiB cache was 8,727,588 bytes. The bound excludes browser heap, objects,
messaging and graphics. These are reference measurements, not device
guarantees. The study is synthetic. No fabrication accuracy is claimed.

The first four Flow Inspector nodes passed 11 Vitest criteria and one
Playwright criterion. The directly affected wafer, measurement map, optical
feasibility and Worker delivery files passed 18 regression cases. Sim build,
scoped lint, naming, plan admission and browser inventory checks passed.
User review, integration and remote checks remain open.

Publish the required nodes in prerequisite order and verify the evaluated
status after each run. Publishing every Vitest selector in one batch passed
the individual cases but changed the upstream evidence binding in that batch.
Rerunning transfer, search and Worker in sequence resolved the stale evidence.
All four numerical nodes evaluate as done with passing evidence.

### Interaction review before integration

Review at 1410 × 840 and 390 × 844 found the wafer starting at step three,
playback controls on different sides and the optical recipe action competing
with preview. Keep an explicit way to skip to etching. Put process selection
in a shared location and keep the current process visible at phone width.
Group each editable recipe separately from replaying saved results. Give
the main view one primary action per mode and keep its dimensions and
transport stable through stage and result changes. Verify at both sizes
plus a wide desktop. Include keyboard focus, dark and light presentation,
reduced motion, the meaning of empty searches and the next action on
interrupted or unresolved studies. Preserve the direct route to each example.
