# Patterned process design contract

## Inputs and authority

A design contains a local, centered 8 × 4 µm field with positive X right and
positive Y down, 64, 128 or 256 columns and square cells. Admit a bounded union
of rectangles, circles and simple polygons. Require resolved shapes inside the
field. Reject invalid dimensions, self-intersections and out-of-domain equipment.
A static pair of 365 nm line sources uses the existing head pose, irradiance,
phase and coherence semantics. A separate wafer substrate input uses the
existing thermal oxide, wafer diameter, pitch, engineering rates or validated
measurement map with its calibration and held-out readings. A transferred
opening belongs to its own exposure and development history.

## G0-G1 - Forward model and independent checks

This synthetic contact exposure model samples the complex line illumination
at the mask plane using the existing Gaussian beam law. Apply binary mask
transmission and a separable normalized Gaussian intensity spread with
0.125 µm standard deviation, truncated at four standard deviations, zero
outside the mask. It is an effective image model with fixed absorption, distinct
from the original section's diffraction and bleaching. At depth z the dose is
surface intensity times shutter-open seconds times exp(-baseLoss z).
Reaction and positive dissolution use the section's sensitivity, dark and
clear rates and quadratic conversion. Integrate reciprocal speed down each
column by midpoint quadrature. No lateral developer motion. Only a connected
vertical path reaching the substrate transfers through the ideal mask.
Time is analytic for this static law. Verify independent exposure subdivision,
depth refinement and spatial convergence.

Use three nested image grids. Check nonzero analytical bulk values to 1%,
zero and symmetry to 1e-9 in the stated unit and reference contour positions
within two fine cells with decreasing error. Use an independent direct 2D
convolution, uniform dissolution, a straight feature, corners, parallel lines,
a circular aperture and blocked areas. A width tolerance below two pitches
is unresolved. Tighter claims require new evidence.

## G2-G4 - Transfer, search and tolerances

The rectangular cells of all through-openings form the ideal mask. Compute
distance from each sample center to the union of closed cell squares in µm.
The isotropic oxide law samples that distance and travel at each die. Rinse
freezes travel and strip removes the mask. Two fronts can merge. The measured
width is the contiguous silicon opening at a user-selected probe on a specified
row, counted in cell pitches. Report field clipping, no opening and no clearance.
Require cleared oxide at openings on all printable dies, a measured width
within tolerance and top lateral travel within the per-edge limit. Rate
uncertainty expands the slow and fast bounds. Width and lateral travel
increase monotonically with travel, so check both endpoints, including
merges. Preserve signed independent residuals through the existing calibration
owner. Synthetic comparisons cannot establish equipment accuracy.

Enumerate up to 1,000 combinations of head settings, exposure, development and
etch durations. Per job prepare the mask, die rates and each illumination once,
integrate each distinct exposure once per illumination and transfer once per
development. Rank feasible trials by worst width error and then deterministic
input order. Distinguish no feasible sampled candidate from cancellation,
deadline, unsupported resolution and invalid data. Keep completed trials on
cooperative cancellation. Rerun a selected trial through the same model for
inspection. Compare a small grid to independent brute force and a 10 × 10 × 10
run to known counts, including cancellation and invalidation.

## G5-G6 - Operations and integration

One active Worker per study, 30 s search deadline. Benchmark a 128 × 64
multi-opening field on 1,000 timing combinations, recording machine, cold and
warm times, cancellation, numeric array storage and encoded result size.
Require cancellation under 1 s on the reference workload, live solver arrays
below 32 MiB and two encoded runs below the 64 MiB project ceiling. Account
for browser overhead separately. Bind measurements to the tested workload.
Worker inputs are immutable copies. Save model identity, units, grids, recipe,
stop cause and candidate evidence. A timed-out or cancelled study cannot report
an exhaustive optimum.

After the 3D integration gate, edit a mask, set equipment, goals and process
times, execute, compare and replay the linked stages. Changes invalidate
dependent previews and preserve retained experiments. Use normal Framework
transactions, storage admission and replay. Verify line, multiple openings,
corners, cuts, zoom, pan, pause, history, export and reopen. Confirm the
original wafer, lithography and mechanical paths. User review of the entire
journey is required for final acceptance.

## Wet stripping during inspection

Wet stripping starts at the rinsed profile. This idealized solvent removes
only resist. Use the maximum developed thickness times the normalized strip
fraction as the common removal distance d. This is illustrative travel,
without a calibrated dissolution time. Lower each exposed top by d. Raise
the underside by d where the etched oxide no longer supports the film.
For each column with developed height h, the residual vertical span is
max(0, h - d - underside rise). Use the through-opening distance r and grid
pitch p for a locally planar wall front. The fraction of the cell still
covered is clamp(0.5 + (r - d) / p, 0, 1). An intact field has full lateral
coverage. Multiply the span by this fraction to preserve its volume in
a single sampled column, based at the receding lower face.

Use these heights for the probe, full die and section. View cuts are never
solvent entry points. Thin-film fading is a display cue only. Toggling
liquids cannot change the sample. Rinse and Strip preserve the same oxide
and silicon opening. Replaying a retained inspection must reproduce the
same geometry at any fraction without advancing a chemical clock. This
model omits transport, swelling, delamination and material-specific rates.

## Interaction and reading

Give the current process and specimen first priority. Keep the next action,
stage and cause of the next transition legible. Keep playback and numerical
units anchored. Use progressive disclosure for tools, calibration and reports,
with a direct route back to the same run and camera. Avoid duplicate passive
progress bars. Distinguish estimates, unresolved constraints, no solution and
interrupted work. Inspect the actual first visit, edit, playback and comparison
on narrow and desktop screens, with keyboard navigation and both themes.

For a completed study, report sensitivity to the nearest lower and higher
sampled exposure, development and etch time, one variable at a time, plus
each alternate head configuration at identical times. Count successful
and tested changes separately. Missing samples provide no evidence.
These finite differences do not certify continuous process windows.
For repeat studies, retain at most 8 MiB of intermediate arrays per live
Worker. A changed pattern invalidates all fields. An optical change
invalidates its downstream layers. Etch-only edits can reuse resident
illumination, arrival and opening geometry. Discard the cache on interruption.

## Editable experiment

The prepared specimen starts with a wafer and oxide. An optional uniform coat
builds the existing 800 nm resist. Without this step the input is pre-coated.
Each timed pass specifies a percentage of its recipe duration. Passes accumulate
in physical order. A measurement reads the preceding specimen without changing
it. Rinsing stops the current bath. A subsequent wet etch resumes at the frozen
travel. Stripping requires a rinse. A readout after strip preserves the result.
Keep the input grid, field bounds and solver time limits. Search uses total
effective durations. Feasibility precedes any objective. Ties use input order.
Report the number of sampled neighbors and signed physical changes. A rate
envelope is a bound under the selected assumptions, not a confidence level.
Versions, authored settings and retained trials travel with the local project.
A missing method blocks recomputation while leaving the numerical record
available. Private code is installed at build time and never imported from data.
