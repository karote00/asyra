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

### Part 2 implementation boundary

Rebased onto ac1281660 after PR 417. Design applies Preset during composition.
BIM registers its own spatial model. Sim already composes a CUSTOM Core with
Preset SpatialLayer, ThreeEngine, camera controls and native picking. Preserve
that single composition and use its real host. A nanometre material field is
not a generic BIM object. Sim owns mask subgeometry, line equipment and mesh
generation. Put the bounded mask and equipment in a registered Core property,
one edit transaction per gesture and one child per saved search. Version 5
uses existing project controls, session and storage. Inspect before recovery.
Use a registered view, native field controls, Preset camera navigation,
framework geometry utilities and the Simulation playback clock.

On the studio route use one graphite scene with a fixed stage caption,
transport and a single adjacent inspector. Use the existing Sim type and
teal accents. Keep trial selection separate from authoring. Show a plan view
for physical mask gestures and a persistent camera for process inspection.
Use one panel at a time. Keep the specimen and transport above the inspector
on compact screens. Provide consistent navigation across the existing
examples. No change to other packages, legacy project meanings or solvers.
Gates are the studio and usability cases plus the directly affected example,
project, build, naming, lint and visual checks. Remote CI and user review
remain separate.

### Admission review

The first real Core round trip rejected the workspace container, then a
non-container report. Only containers own child membership. Inspect the
workspace-to-root link and the exact set of result children on the study.
Validate each leaf by its parent, identity, component and referenced property.
Keep rejection of foreign or corrupted evidence. Use the studio test to
verify actual save, load, undo and redo before starting the UI slice.

### Playback and compact layout review

The first journey found a valid search but a blocked initial preview.
Preview the known clearing trial first without changing the set of tested
times. The current export, import and cancellation journeys pass. The stage
test detects two active steps at the end and the narrow capture shows a
legend covering the heads. Reserve space for the camera and legend, make
the endpoint exclusive and verify the rendered positions on the actual
viewport. Keep the same tests, widths and stage meaning. Check the neighboring
workbenches with their existing playback and linked navigation tests.

### Final interaction review

The restored Core history starts at zero. Bind the undo floor to each runtime
generation, keep the selected illumination through edits and reject apertures
that miss every sample center before accepting them. Check both edit paths,
unresolved shapes and application of a stored candidate after reimport.
Two narrow layout attempts still left the title clipped. At 320 px the
secondary wafer link used 88 px while the 71 px title received 70 px.
Reserve the link's actual wrapped content width and remove duplicate headings
at phone width. Keep the title, link, action and undo control accessible and
verify with the same full-visibility assertions. Apply stage selection
immediately so seek cannot show a previous stage during a color transition.

### Local verification and review handoff

Start the Sim development server from this checkout using
`yarn workspace @asyra/asyra-sim dev`. Open `/?example=pattern`.
The existing default wafer experiment and the optical and mechanical
examples remain available. The menu in the header selects the experiment.

1. Play the default design with Pause at each step. Read the cause under
   each stage. Seek to wet etch and switch between the section and wafer.
   The 100 mm example has 57 sites. The enlarged mask is a location aid.
   The map color reports oxide clearance at the selected probe on each die.
2. In Mask, draw an opening, move the probe and undo. In Recipe, move a
   light, change the oxide thickness and inspect the model limits.
   A plan-view SVG uses framework geometry and Core selection and edit
   transactions. Preset owns the spatial scene and camera. These views
   share the same sampled field.
3. Search the original 27 recipes. Five meet the example limits. Compare
   candidates, then apply one and repeat. Only neighbors actually tested
   count toward sensitivity. Export a project, import, reopen and inspect
   the saved metrics. The single-recipe repeat has no sampled neighbors.

The independent numerical and search checks passed again after the polygon
admission fix. The final 1,000-trial reference Worker run on the same machine
took 49.00 ms cold, 6.70 ms after changing etch times and 0.20 ms to cancel.
The allocation bound and encoded size were unchanged. These measurements
exclude display, user interaction, browser startup and physical validation.

To reproduce the studio journey from the repository root, run
`yarn workspace @asyra/asyra-sim exec playwright test e2e/__tests__/pattern-studio.spec.ts e2e/__tests__/pattern-calibration.spec.ts`.
The test captures setup, wet etch, result, selection by die and cut at
1728 × 905 and 390 × 844, plus mask and comparison views. The local review
used the main checkout's `tmp/sim-process-design/` directory. The current
captures are under `map-studio-results` and `map-visual-results`. The
320 × 568 optical page is recorded in `current320.png`.

All six development nodes passed on the rebased app. The targeted checks
include 12 new Vitest cases, six new browser cases, 18 numerical and
delivery regressions, 28 runtime and storage cases, and eight existing example
journeys. The naming, browser inventory, plan admission, scoped lint,
type check and Sim production build passed. The build reports large chunks.
The dependency audit reports indirect findings only. No new dependency was
added. Whole-feature user acceptance and PR checks are still pending.

### Calibration and wafer coordinate handoff

Two browser regressions failed after the initial review. A die at positive
20 mm Y was drawn below the center and an invalid replacement CSV retained
the previous error summary. Check the shared wafer measurement editor and
its report, then bind the applied field to the active Core study. Preserve
separate pending and applied data, the reference, reserved wafer, lateral
and oxide errors and the route back to manual rates. Keep local mask Y down
in micrometres and display wafer Y up in millimetres. Test mean and
directional rates at mirrored sites and confirm the applied result survives
search, history and reload. Recheck the original wafer calibration, the
studio and compact layouts. No solver, project format or package change.

The calibration tests now pass. In the 100 mm synthetic example with wafer B
reserved, five sites determine the fit and two independent checks give an
oxide RMS error of 2.00 nm and a lateral RMS error of 1.58 nm. At 350.00 s,
the die at (-20, 20) mm has 7.41 nm of oxide at the probe. At (20, -20) mm
silicon is exposed. The scene, report and imported study agree. Chrome
captures at 1380 and 390 px are in the calibration test output directory.
The two existing wafer map journeys also passed after sharing the editor.
Use Recipe, Calibrate from a wafer map, Load synthetic example, Analyze
measurements and Apply field to recipe to inspect the same fitted field.
Use Result and Wafer to compare dies. The example is synthetic.

### Process playback review

The section control and the view selector must agree on one cut plane.
Returning to Process restores the full die without discarding the user's
camera. Both illumination guides end on the visible mask. Sectioning changes
only the view. During Strip the unexposed and converted resist become thin
and fade together so the existing undercut appears continuously. This is a
presentation convention shared with wafer playback, not a new material law.
Verify off-center cuts, the view round trip, both colors through the last
strip frame and an unchanged oxide mesh. Check compact and wide layouts,
runtime ownership and the current neutral project type inventory.

### Preserving keyboard and compact playback after integration

The full Sim CI run exposed two gaps in the usability review. The new
simulation menu precedes the existing wafer link in keyboard order. A
variable-length explanation above the wafer controls pushes the timeline
below a 552 px viewport. The focused local tests reproduce both failures.

Keep the shared menu first, with native keyboard access and Escape focus
return. Extend the lithography workbench keyboard tests to exercise the
menu and then the original link, action, stage and slider. Place a stable
explanation of the two playback choices below the wafer transport and use
the shared compact title on phones. Keep the entire timeline visible and
preserve all measured positions across both playback journeys. Check the
wafer workbench and the two browser test files through the usability node
at all seven existing viewports. Recheck the four linked usability cases,
the Sim build and the focused delivery gates. This replaces the earlier
reliance on a single narrow lithography smoke test and two wafer journeys.

Self-review against Interaction and reading, the shared header, wafer
playback owner and the failing browser assertions found no need to change
the simulation, camera, framework, shared shortcuts or test thresholds.

### Part 3 - Wet resist removal in Process design

Replace the earlier fade-only strip handoff. From a selected inspection,
reuse developed column heights and through-opening distances. Pass a
normalized solvent front through the exposed top, the walls of openings
and the underside over etched oxide. Sample the surviving interval for
each column on the same die. Feed that geometry to Process and Section
and the same thickness to the probe. Playback, liquid visibility and
camera changes do not mutate recipes, rerun search or etch more oxide.

Review against the transfer and reading contracts found that the previous
strip sample scaled all columns until the last frame. That cannot clear
a hole wall early. Use independent thickness, side coverage, exposure
of the lower face, no-opening, reuse and final-clearance checks in the
linked inspection step. Verify the existing search and Worker bounds, then
compare triangle coverage and frozen oxide at several instants in both
views. Inspect narrow and wide playback, the liquid toggle and backward
seeks with the current usability checks. Keep the legacy examples, saved
evidence, search metrics and framework owners unchanged. Stop at local
review. Fabrication time, chemistry calibration, swelling, fluid transport
and dry stripping are outside this model.

## Editable process experiments - 2026-12-13

Roadmap sections 9 and 10 extend the merged patterned study. Keep the existing
mask, field, history, transaction, Worker, calibration, motion and result owners.
Only Sim source, local extension samples, focused tests, this flow and Sim
delivery documentation are in scope. No CLI, SDK, external publishing, data
collection, real equipment connection or change to shared runtime contracts.

1. Resolve trusted versioned equipment, materials, steps, rate solvers and
   measurement methods in the same App and Worker builds. Admit data only.
   Keep historical measurements readable when a dependency is absent.
2. Compile an ordered recipe into cumulative exposure, development and bath
   durations. Reuse the existing field and transfer solvers, including the
   selected die. Use synthetic cases with hand-computed travel, interruption,
   invalid order, unavailable methods and calibration held back from fitting.
3. Compose the sequence editor, target selection and results in Process design.
   Commit one valid sequence per Feature. Test history, missing methods,
   search, inspection, replay, persistence and compact keyboard layout.
4. Check the M6 local distribution path against a clean source candidate.
   External numerical review, pilot sign-off and M1 hardware remain open.

### Design review

A fixed five-position presentation would replay the wrong state between two
etch passes. Compile a timeline once per admitted recipe and pass the same
cumulative fractions to the scene, wafer and probe. Since illumination and
the isotropic rate are static, contiguous passes of the same chemistry add.
Between baths a rinse pauses travel. Changes of chemistry, redevelopment after
etching and additional layers need new state transitions and remain outside
this model. A saved identifier cannot authorize code. Step ordering, finite
outputs and exact versions are checked before execution. Preserve ranked
evidence and disable dependent execution on missing methods. Existing search
bounds, Worker cancellation, camera and playback tests remain regression gates.

### Local verification

Reviewed the eight development owners using 20 Vitest and 17 Playwright
criteria plus two developer reviews. The integrated user decision is pending.
The application tests use the public edit Feature to reject an invalid
sequence without changing history. A retained recipe restores its own method
selection. The production browser checks cover a missing version, a signed
held-out error that survives reopening, a TSV adapter and narrow controls.
See the [local extension checks](../../specs/process-extensions.md) and
[distribution status](../../release/LOCAL_CANDIDATE.md). The developer
checks do not close the independent M6 or R0 gates.
