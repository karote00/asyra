# Two-mask wafer workbench

Approved 2026-12-14 under [roadmap section 10](../asyra-sim-roadmap.md).
Started on 6e8e72b1f and rebased onto 81eee3ed9. The coordinating Sim chat
retains user acceptance and closeout.
The [specification](../../specs/wafer-stack.md) and focused Sim tests define
acceptance. The [earlier Inspector record](wafer-stack.flow.json) is historical.

## Task contract and design review

Deliver the following three outcomes together in the existing pattern route.
Only Sim analysis, render projection, pattern UI, their focused tests, browser
registration and Sim docs are in scope. Use the existing public Preset, Core
transactions, history, Worker, local project and playback mechanisms. No new
dependencies, SDK, CLI, publication, real recipes or factory claims.

1. Compare a grid of exposure and etch settings. Inspect width errors along
   multiple sections, a die map, rate and dose sensitivity, weighted sample
   pass fraction and automatic selection with explicit failure cases.
2. Carry the material state through oxidation, mask A, deposition, overlay
   and mask B. Preserve the first relief, account for selectivity and strip
   only the resist. Make layer order, thickness, rates and alignment editable.
3. Deliver one reproducible contact opening example. Connect both stages to
   3D playback, selected probe and die, recipe comparison and local recovery.

Build in dependency order. First verify film conservation with analytic
columns. Extend the existing PatternStudy contract for a bounded second
cycle and Trial for compact statistics. The current search already owns
cancellation, enumeration and snapshots. The stack is an alternative to
the single-cycle program, so never silently apply one to the other.
Verify exhaustive low-resolution results and invalidation before the view.
Reuse the spatial projection and camera. Verify endpoints against solver
columns and handoffs before wiring the inspector. Run the registered browser
journeys including the original study and editable flow. Review dark desktop
and phone captures. Finish with scoped lint, type checking, a Sim build
and the focused unit and browser tests. Leave the local App running for
user testing.
Independent reviewer, hardware and release gates remain open.

## Local review - 2026-12-14

The contact case reuses the Sim pattern route and Core edits, the existing
mask editor, Worker, project records, simulation clock, Preset spatial layer
and camera controls. Sim owns the film budget, sampled conditions, probe
measurements and material geometry. Both masks share the same source setting.
The second mask uses translation only. The time axis interpolates operations
for inspection and displays the physical exposure, development and etch clocks.

The default 128-column case samples 57 complete dies, two probes, 12 recipes
and nine weighted conditions per recipe. At 6.00 s exposure, increasing the
second etch from 160.00 s to 180.00 s changes the modeled pass fraction from
77.19% to 100.00%. This result describes just the synthetic conditions above.

Review caught two problems. Applying a saved single-mask study could retain
a draft stack. Applying a recipe now replaces the design in one history edit.
Changing only the contact etch time recomputed the two off-nominal exposures.
The selected inspection now retains those fields until a dose or upstream
input changes. Formal tests cover the two paths.

The Sim unit and browser tests cover the solver, transfer,
spatial continuity, playback, retained evidence and original editor. Dark UI
review includes 1440 × 960 desktop and 390 × 844 and 360 × 740 mobile layouts.
The Sim build retains the existing Preset dynamic import and chunk-size warnings.
User acceptance and reference-hardware validation remain open.
