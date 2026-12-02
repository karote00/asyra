# Self-authored process experiments

## Status and authority

Product contract, revised 2026-12-02. The process flow records accepted
implementation evidence for individual steps. The numerical implementations are original Asyra code under MIT. Public
measurements may be used for comparison. Before distributing any external
data file with Asyra, verify that its source grants redistribution, modification
and commercial use consistent with the project's MIT distribution, and retain
its provenance and applicable notices. Keep the original license of external
material explicit. The wafer case ships original example inputs and has no
third-party solver or bundled experimental dataset.

The first case transfers patterned resist openings into silicon dioxide on a
silicon wafer. A separate synthetic section benchmark verifies directional
front evolution. The second case follows two-beam illumination through developed positive resist and transfers one resolved opening to the wafer experiment.
These cases are independent of the R0 release decision. The existing mechanical
experiment remains supported. See [the plan](../plans/process-cases/plan.md).

## Shared user journey

Choose an etching or lithography example, edit its valid inputs, inspect the
explicit model assumptions, run, inspect computed time slices and measurements,
duplicate and change one condition, compare, export, and reopen. Completed edits
use the existing Feature/API/transaction and automatic persistence route. There
is no second Apply/Save requirement for ordinary edits. Export is explicit.
Invalid input stays an editable draft and prevents execution; it never becomes a
substitute valid result. Run freezes committed input. Later edits affect only a
future run. One drag gesture creates one undoable edit. The Simulation SDK
PlaybackClock selects existing slices for display. Seeking, changing playback
rate or pausing must select the same field and metrics at the same simulated
time with zero additional solves. Each slice displays its actual simulated time.

The synthetic section and optical benchmarks display "Synthetic material - model verification".
The wafer experiment identifies the physical stack, its rate provenance and ideal stops. A successful
run means complete execution under the stated model, not verified real-world
accuracy. No KOH concentration/temperature controls, commercial resist names,
yield claims, ASML-equivalence claims or calibrated-material badges are present.

Progress, cancellation, deadline, numerical failure and storage failure have
separate outcomes. Partial slices remain labelled partial; cancellation never
creates a completed result. A failed save remains unacknowledged and retryable.
Reopening retained evidence does not require rerunning a solver. Editing a source
never rewrites an earlier run. Unknown method versions may remain readable where
already supported, but cannot execute with silently substituted behavior.

## Units and evidence

Use SI quantities at computation boundaries and explicit display units (um/nm,
seconds, irradiance and dose). Crystal orientation, local material frame and
scene placement are separate values. A placement transform does not rotate the
crystal relative to its own material unless explicitly edited. Do not reuse the
mechanical minimum body size as the material-grid admission limit.

A detached process snapshot includes domain dimensions, materials, boundaries,
initial masks, parameter provenance (self-authored synthetic), method/version,
resolution, integration settings, output times and resource bounds. Lithography
adds source coherence groups, poses, phase, irradiance and a timed shutter/track.
Immutable evidence includes that snapshot, actual simulated times, field and
contour artifacts with units/frames, metrics, completion/failure and measured
resource use. Derived images do not replace numerical artifacts. Content identity
must cover all numerical dependencies. Results with different units, domains or
models require an explicit comparison alignment or are rejected as incomparable.

Proposed initial ceilings: one active process job, at most 256 x 128 cells,
32 retained slices, 30 s default / 120 s maximum wall deadline and 32 MiB of
process result bytes. Combined portable projects retain their existing 64 MiB
ceiling for the complete UTF-8 JSON envelope. Measure Worker working arrays,
retained result bytes and encoded project bytes separately. For each case, size
two representative results with their snapshots and project metadata at its
feasibility gate. Confirm actual encoded bytes through the production exporter
at workbench acceptance. Specify both the working-memory ceiling and workload
before implementing the corresponding solver.
These are limits, not a promise that every admitted workload finishes. Invalid
outputs, budgets and elapsed deadlines stop computation without fabricated data.

## Wafer oxide pattern transfer

The default process starts after resist development. Die centers form a square
lattice inside a circular edge exclusion. A complete square die must fit inside
the printable radius. Each carries the same mask cell, described by rectangles
in micrometres in the local wafer plane. The saved method fixes the silicon
substrate, thermal silicon dioxide and ideal adherent resist. The bath removes
accessible oxide isotropically; rinse stops etching and an ideal strip exposes
the resulting topography. No metal deposition is included.

Measure a blanket oxide etch rate under matching bath conditions or enter an
engineering assumption. A center and edge rate define a quadratic radial rate
field sampled at die centers. Within each small mask cell the speed is constant.
For lateral distance d to the union of mask openings, a material point at depth z
is accessible at time t when d² + z² ≤ (v t)². Limit removal to the initial
oxide thickness. Separate protected oxide, recessed oxide and exposed silicon.
The continuous geometry includes rounded corners and merging fronts. The UI
samples it for visualization. A reference measurement used to set a rate is
calibration evidence; an independent measured remaining thickness checks the
prediction. The two-coupon fit requires partial film loss at distinct radii;
retain its reference and readings with the recipe. Export holdout residuals,
bias and RMS under their own measurement reference. The stripped-wafer export
contains the complete continuous-field run, material stack, units and method.
Neither comparison certifies a production bath or across-wafer uniformity.

Both process routes use the robot workcell brand bar, operating-system or saved
light/dark preference, compact controls and dark plotting surface. Material colors
retain the same meaning in either theme.

The wafer workspace opens with one process viewer. At desktop widths a compact
playback column beside it holds stage selection, exposure and its readings.
On smaller screens the controls follow the viewer. The section timeline and
workspace width are bounded on ultrawide displays. Recipe,
saved run tools, wafer map and section measurements are available on demand.
The wafer and the step list share the same displayed frame. The viewer shows
the current step, its numeric reading and the condition for the next transition.
Seconds and wafer oxide thickness use two decimal places. A positive oxide
residue below the readout resolution stays distinct from a cleared opening.
Section benchmark lengths use three decimal places in micrometers. The material
field, retained evidence and editable source values keep their numerical precision.
Wet etch ends at the recipe exposure time even when oxide remains on the
selected die. Playback is continuous by default. Pause at each step holds the
first frame of the next stage until the user continues.
A fresh recipe opens paused at zero wet exposure on the center die. Play etch,
newly retained playback and primary replay start at that instant. Play full
process starts the full sequence with a patterned wafer above the prepared bath.
Both entries use the same recipe and clock. The wafer map shades each printable
die by remaining opening oxide and marks cleared openings in green. At a fixed
time it compares the selected die with the center. Equal radii have equal
rates in this empirical model; immersion does not perturb the rate field. The holder
lowers the wafer beneath the surface. The view then moves continuously toward
the selected die with a fixed orientation. The local material field resolves in
place. Model exposure begins once the approach is complete and follows wet
etch exposure and rinse, to the stripped surface. The die cutaway exposes the
oxide interface under the mask. Bath exposure determines removal. Rinse holds
the endpoint and strip reveals it. Pause, scrub, resume, change speed or replay
using the saved field. The die inspection starts at an oblique cutaway. Pointer
drag and arrow keys orbit the die through a full turn and lower the viewing
angle toward the cut. Zoom at the wheel pointer, or use the zoom buttons and
plus/minus keys at the view center (50–800%). Shift-drag and Shift-arrow keys
pan the projected scene. On touch, two fingers pan and pinch about their
midpoint. End the gesture on contact loss or scale handoff. User framing
applies to the entire bath and die scene and stays fixed throughout playback.
Reset view or Home restores both original framing and orbit. The wafer map,
selected cut, exposure and saved field are independent of the inspection camera.
The playback controls also preview the current recipe before its first retained
run. Preview uses the same per-die rate field and leaves the saved history alone.
While an explicit save is pending, its playback controls show the saving state.
They accept input once the retained result owns playback. A recipe edit switches inspection to the current recipe. The bath and die share one inspection camera. Active gestures end at the scale handoff. A fixed legend
identifies the etchant. Its switch controls visibility in the bath, die and section.
The viewer keeps that choice through stage changes, replay and source selection.
During rinse the liquid fades, then during strip the resist fades. Both follow the
playback clock, including pause and speed, at the final modeled oxide thickness.
Playback holds the stripped surface at the current angle until the next user action. Reopened runs start paused at their endpoint.

The time study evaluates whole seconds in the supported recipe range using
the inspected wafer's field extrema across all printable dies. At the slow
rate bound every opening must clear. At the fast rate bound the top lateral
travel per mask edge must satisfy the entered limit. With no lateral limit,
show the first possible clearance time. Show conflicting bounds explicitly.
Rate variation is an assumed envelope, and the displayed source belongs to
the inspected recipe. This read-only study is independent of the playback
fraction, and does not create retained results or dispatch the Worker.

### Coordinate measurement study

Import local CSV under Recipe and saved runs. Coordinates are in millimetres
from the wafer center in the orientation of the die map. Each labeled wafer
and coordinate has one row. The row declares fit or check, initial and final
oxide thickness in nm, exposure in seconds and optional top lateral recession
per mask edge in nm from an independent patterned cross-section. A wafer ID
override reserves every site of that wafer. Other rows keep their assigned roles.
Fit partial film losses only. Predict remaining film at each check row using
its own starting film and time, including fully cleared endpoints. Lateral
measurements are used only for comparison. Report signed prediction minus
measurement, bias, RMS and maximum absolute residual separately for each
observable. Compare the held-out oxide RMS to a radial-only fit on the same
training rows. Plot signed oxide errors by wafer in the original XY frame.
Show the checked locations, measured and predicted values, and
export the split, field coefficients, inputs and residuals together.

Fit the empirical rate in nm/min by equal-weight least squares on
[1, (x²+y²)/R², x/R, y/R], with R equal to the wafer radius less 2 mm.
Require four independent fit directions in this basis, at least one held-out
observation and supported positive rates across the usable disk. Refuse invalid
or ill-conditioned inputs before altering the recipe. Applying publishes one
undoable recipe edit. The raw map and split travel with the recipe, retained
runs and portable projects. Playback, material geometry and exposure screening
read the same fitted field. Manual rate, provenance or diameter changes detach
the map. Demonstration measurements are explicitly synthetic. The field
describes spatial variation under the measured conditions and does not resolve
transient bath flow.

### External check of vertical oxide removal

At implementation revision `f34aeaed1`, run the default wafer for 60 s and
select the center die after strip. The opening retains 400 nm of the original
500 nm film, giving a modeled vertical rate of 100 nm/min. The two reported
measurements below were checked after fixing that input. Differences are model
minus measurement.

- Liang et al. measured 85 nm/min for thermally oxidized silicon dioxide in
  their room-temperature buffered bath. The model is 15 nm/min higher
  (17.6%). The comparison uses the thermal control in Table 2.
  <a href="https://doi.org/10.3390/coatings12101411" target="_blank" rel="noopener noreferrer">Liang et al., Coatings (2022), section 3.2.3</a>.
- Kirchner et al. measured a vertical rate of 1.8 ± 0.2 nm/s for wet thermal
  oxide in their buffered bath across multiple sites and samples. Converted to
  nm/min, this is 108 ± 12. The model is 8 nm/min lower, within that reported
  range. Their Ti/Au mask enhanced lateral etching. This comparison uses only
  vertical removal in the opening.
  <a href="https://doi.org/10.1002/smll.202002290" target="_blank" rel="noopener noreferrer">Kirchner et al., Small (2020), Table 1 and accompanying measurements</a>.

The studies used different baths. Each comparison checks the scale of an assumed
rate; neither supplies a radial rate map or a resist-masked profile for this
recipe. A facility-specific accuracy claim requires matched material, bath and
independent measurements. The publications are © their respective authors and
carry <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>.
This document cites individual measured facts and gives Asyra's own conversions
and comparisons. The articles, tables, images and raw datasets remain external.

## Etching case

### User operation and scope

Show a 2D section through a synthetic cubic material, a fixed ideal hard mask and
one long opening; the out-of-plane direction is invariant. Users edit opening
width, layer thickness, duration and fast/slow speed parameters. The initial
case fixes a (100) surface and a documented section orientation. Arbitrary 3D
geometry, arbitrary crystal rotation, liquid transport, heating, defects, mask
consumption and measured chemistry are outside this case.

The mask is immutable, but exposed material may recede sideways beneath it.
Material removal starts only at the bath-accessible interface. Restrict the
initial geometry to the supported connected bath and reject unsupported enclosed
cavities; do not pretend an inaccessible internal void is an etchant reservoir.
Reject runs that reach an unspecified lateral/bottom domain boundary rather than
silently wrapping or clipping the physical shape.

### Independently authored numerical model

The fixed homogeneous section admits a directional discretization of the
front equation `phi_t - v(n)*|grad(phi)| = 0` with negative phi in solid.
For each unit normal `n` store a plane bounding the exposed segment. Its offset
starts at the segment support `opening*abs(nx)/2` and advances by `v(n)*t`.
The signed slack of each plane solves planar motion exactly. Their minimum is
an implicit field whose nonnegative set gives the convex bath section. Clip it
against the physical half-space and report its material-facing polygon.
Increasing any offset can only enlarge the intersection. Time integration of
each constant rate is exact and has no CFL or reinitialization step. Spatial
error comes from directional sampling. Refine 32, 64 and 128 angle intervals,
including exact principal axes and slow crystal diagonals. Check identical
contours at shared times under independent output-schedule refinement.
This construction requires the specified straight opening, homogeneous
time-independent rates and mirror symmetry at the mask underside.

First prove constant isotropic speed. Then use an explicitly synthetic cubic law:
`v(n) = vSlow + (vFast - vSlow) * (3 * sum(n_i^4) - 1) / 2`,
where the crystal-frame normal is unit length and `0 <= vSlow <= vFast`.
This supplies cubic symmetry and slow diagonal directions; it is not a measured
silicon rate law and does not promise exact crystallographic facets. Map section
normals into the crystal frame explicitly. The first section uses outward surface-normal
axis [100] and lateral axis [011]/sqrt(2), with consistent signed coordinates.
Other laws require their own version and evidence, not extra hidden fixtures.

Report maximum depth, remaining thickness, and left/right undercut relative to
the original mask edges. Report sidewall slope only over a defined resolvable
segment. Measure the angle to the mask plane when a single right-wall facet spans
25% to 75% of maximum depth. Other slices report the angle as unavailable.

### Etching acceptance

- E01: zero duration/speed preserves the initial interface; flat and tilted
  unmasked planes move by the independently calculated `v(n) * t`.
- E02: a freely etched circular solid shrinks with `r(t) = r0 - v*t` before
  extinction; test translation and grid orientation to expose mesh bias.
- E03: the synthetic law preserves cubic permutations/sign symmetry and its
  independently derived axis/diagonal speeds; changing frame placement preserves
  local results. These checks do not call the production speed helper as oracle.
- E04: take an initially flat half-space with one opening from a to b on the
  surface and an ideal fixed mask elsewhere. At constant isotropic speed v,
  the front reaches every point at depth z (positive into the material) whose
  distance from the exposed segment equals `v*t` at time t. Its central depth
  is `v*t`, and each end is a quarter circle of radius `v*t` below the mask. Before any side or bottom boundary is reached,
  independently compare central depth, left undercut from a and right undercut
  from b to v times t at multiple positive times, using E05's contour tolerance.
  Measure lateral extremes at the underside of the intact mask. Separately test
  rejection of inaccessible initial geometry and arrival at a finite-domain edge.
- E05: angular refinement reduces contour error, and independently subdividing time
  preserves depth, contour and undercut at shared times.
- E06: the normal App journey supports rerun, comparison, export/reopen,
  invalid input, undo/redo, cancellation and immutable earlier evidence.
  Export one project containing two distinct, complete representative runs and
  reopen it. Compare both snapshots, times, contours and metrics to the originals.
  Record the peak working bytes and the full UTF-8 export size. Exercise an
  over-limit export, preserve both saved runs, and verify a subsequent supported
  export succeeds. Verify zero solver calls during playback and reopen.

### Etching verification baseline

The 2026-11-30 reference run used the local Vite build, headless Chrome
158.0.8127.37 on macOS with SwiftShader, an Apple M3 Max and 48 GiB RAM.
The front kernel has Git blob `e5abd11e1054ecde5f0781892632fbb899172b9f`. At 128 angular intervals
and nine slices from 0 to 12 s, the 32 µm by 10 µm section with an 8 µm
opening and equal 0.3 µm/s rates has 3.6 µm analytic travel.
Maximum sampled radial error was 0.271 nm. Cold and warm module Worker
round trips took 24.3 ms and 2.7 ms. Request to runner cancellation settlement
took 0.5 ms. Times are individual observations on this machine.

The plane and two clipping buffers totaled 8,544 bytes. Packed numerical
output (Float64 coordinates plus six scalar slots per slice) totaled
17,360 bytes for the isotropic run and 7,376 bytes for the
synthetic cubic run with a 0.15 µm/s slow rate. The complete two-run
portable project was 74,405 UTF-8 bytes. Browser object overhead is outside
the numerical buffer count. CI rechecks numerical accuracy, export size
and stored evidence on its own hardware.

## Lithography case

### User operation and scope

After etching acceptance, provide two adjustable optical output heads above a
flat synthetic positive resist and ideal hard mask/substrate. The heads may
share one coherent source; head count is not coherence-group count. Users drag
and rotate heads before exposure within the supported 2D plane, set irradiance,
relative phase, duration and development time, then run the four stages:
propagation, material optical interaction, reaction, development.

Support stationary exposure first and one prescribed constant-speed translation
track with timed shutter second. Dragging edits a pose/track; wall-clock pointer
samples and render frames never define exposure time. Sources may move during
simulated exposure only through the frozen track. Restrict directions to a
paraxial bound (proposed absolute angle <= 0.1 rad relative to the material
normal), resolve fringes on the grid and reject unsupported configurations.
Two incoherent sources add intensities; coherent sources add complex fields.
Translation can have no effect in an invariant ideal field; never force a visual
change just because a head moved.

This is interference lithography, not a mask-projection scanner or full machine.
No EUV, vector Maxwell solve, high numerical aperture, standing-wave reflection,
chemical amplification, stochastic electrons, heating, flow or real resist
calibration is claimed. Material interfaces are index-matched and nonreflecting
in this version. The hard mask exists in the initial optical stack; its ideal
optical properties are declared, not inserted after exposure.

### Independently authored four-stage model

1. Propagation: normalized 2D paraxial beams produce complex boundary fields at
   the resist entrance, with source phase, direction, finite width and position.
   Irradiance normalization is explicit; no conversion from 2D power to 3D watts.
2. Material interaction: advance a scalar complex field in x/z using a bounded
   split-step method for `U_z = i/(2*k) U_xx + i*k0*deltaN*U - alpha*U/2`.
   Begin with a directly implemented small-grid discrete Fourier transform,
   with no external FFT dependency. Pad/guard the computational domain to prevent
   periodic wraparound entering the measurement region. Loss and outgoing energy
   are tracked. This is a forward-wave approximation, not general thin-film optics.
3. Reaction: synthetic unreacted fraction m starts at 1 and evolves as
   `dm/dt = -kappa*I*m`, with `alpha = alphaBase + alphaReactive*m`.
   Specify compatible SI units so the exponent is dimensionless. Irradiance I,
   accumulated dose and absorbed power density `alpha*I` remain distinct.
   For each exposure interval, resolve poses and shutter, propagate through the
   current absorption field, update m, then update absorption for the next interval.
   A frozen-absorption mode is explicit; feedback cannot be silently skipped.
4. Development: freeze post-exposure m and use
   `R(m) = RDark + (RClear - RDark)*(1-m)^p`, with 0 < RDark <= RClear and p >= 1.
   Independently implement a monotone arrival-time solver for this fixed scalar
   speed field, starting only at developer-accessible resist surfaces. Mask and
   substrate block the front. Points with arrival time <= development time dissolve.
   No developer depletion, swelling or evolving dissolution chemistry is included.

The supplied recipe uses a 365 nm vacuum wavelength, a 2.2 µm beam waist and
an index-matched stack. The 24 µm wide domain has 96 columns and eight 0.1 µm
depth intervals. Two equal 4 W/m² heads start 8 µm above the resist, at lateral
positions −0.48 and +0.48 µm and angles +0.06 and −0.06 rad. The default
shutter stays open for 3 s. Synthetic base and reactive absorption are 0.18
and 0.50 µm⁻¹, sensitivity is 0.065 m²/J, and the dark and clear dissolution
rates are 0.008 and 0.34 µm/s with exponent 2. After 4 s of development,
the default bottom opening is approximately 1.27 µm wide. The view enlarges
the depth axis. Default playback keeps the heads and film in one cross-section.
The amber-to-rust tint follows the retained concentration during exposure and
stays on the surviving film during development. Blend between recorded frames
for presentation and hold the reaction once the shutter closes. Intensity and
absorption maps are opt-in. The optional developed plan view marks its section
with a dashed line.

The Worker advances 24 exposure intervals and retains seven physical-time
frames plus the developer arrival field. Only a single substrate-reaching
interval inside the lateral field transfers. The wafer receives ordered metre
endpoints in the die frame and extrudes the interval into an 18 µm line,
repeated on each printable die. Changing a mask manually detaches its origin.
An exported version-4 project retains the source run, wafer recipe, material
units and both process histories. These coefficients are synthetic and require
experimental calibration for a specific resist and exposure tool.

The default recipe was measured on 2026-12-02 using the source inputs bound
to the lithography feasibility criteria, macOS on an Apple M3 Max with 48 GiB
RAM, and local Chrome 158.0.8127.37 with SwiftShader for display. The CPU module
Worker completed its first round trip in 32.0 ms and its next in 17.7 ms.
Cancellation settled in 0.2 ms. The maximum sampled reaction identity residual
was 1.34 × 10⁻¹⁵ or less. The JSON run used 456,314 bytes. The feasibility
test counts 257,376 bytes for live numeric values and scratch buffers, assuming
eight bytes per number and one byte per front-state flag. Browser heap and
engine object overhead are outside this estimate.

### Lithography acceptance

- L01: single-beam propagation and power normalization match independently
  derived solutions; coherent symmetric-angle plane-wave fringe pitch equals
  `lambda/(2*sin(theta))` in air, with documented paraxial error bounds.
  A phase shift moves fringes; incoherent groups do not produce fixed cross terms.
- L02: uniform absorption obeys exponential intensity decay; zero absorption
  conserves energy within the numerical/domain tolerance. Boundary padding,
  spatial step, direct-transform and propagation-step checks are independent.
- L03: zero exposure preserves m; prescribed constant I yields
  `m = m0*exp(-kappa*I*t)`; m stays in [0,1]. Absorption feedback converges under
  exposure time refinement and differs from explicitly frozen absorption when
  reactive absorption is nonzero. No clipping hides unstable integration.
- L04: constant dissolution speed yields depth `R*t`; layered rates yield summed
  travel times; only accessible regions dissolve and the substrate stops removal.
- L05: zero-speed scan matches stationary exposure; shutter-off motion adds no
  dose; subdivision of the same trajectory converges to the same result. A simple
  moving uniform illumination window has an independently derived dwell-dose
  oracle. Equivalent total dose does not imply arbitrary bleaching histories agree.
- L06: the ordinary App shows all four stage results, developed profile, remaining
  resist, cleared openings and top/middle/bottom widths where defined; changes
  to poses, time, phase and development produce explainable comparisons.
  Seeking or changing playback rate must preserve dose and developed geometry
  at the same recorded times. Reopen and compare stationary and scanned results
  through the same paired-export size checks as E06.

## Connecting the two cases

After both standalone journeys pass, an explicit user action derives a new
etching experiment from a completed development result. Use developer-connected,
fully cleared-through resist openings; residual resist blocks the opening.
Apply a declared ideal vertical transfer to the already-present hard mask and
ideal resist removal, then run the etch kernel. This is a geometric handoff,
not a physical hard-mask transfer/strip simulation. Keep the source run immutable
and retain its identity, transforms, units and transfer assumptions in the child.

Represent a single long opening by two ordered lateral endpoints in metres at
the hard-mask surface, its material frame and the immutable source run identity. Multiple disconnected
openings or incompatible scales must be rejected, not merged, dropped or resized.
No silent nanometer-to-micrometer rescaling: choose synthetic optical parameters
that give a resolved opening in the existing etch domain and numerical limits.
Transfer and its cancel/undo have one normal transaction boundary. Validate
through-cleared, residual-film, unit/frame, unsupported-opening, source-lifetime,
export/reopen and two-stage replay cases (B01). Physical process validation is
outside acceptance of B01.

## Error and performance criteria

Each case fixes independent oracle tolerances at its own feasibility gate
before running numerical experiments. Initial targets are 1% relative error
for nonzero analytic bulk measurements and
contour distance within two fine-grid cells on three declared nested grids;
small/zero quantities use a declared absolute scale. Require decreasing error,
not just a passing coarse picture. Refine space and time independently and test
mask corners separately. No fitting a tolerance after seeing a failed output.
If a target cannot be justified or met, revise the declared numerical model in
this plan before production work; never weaken a scientific claim implicitly.

Scalar optics acceptance includes a separate approximation error budget. Numerical
convergence cannot establish accuracy of paraxial physics outside its domain.
Benchmark the TypeScript module Worker on a fixed grid, time-step rule, output
schedule and parameter set for each case. Record the source revision, full browser
version and channel, OS, CPU, installed memory and execution mode. Report cold
and warm elapsed time, peak live buffer bytes (state the accounting method),
time from a cancel request to Worker retirement and maximum numerical error.
Bind values to the workload and machine used. Record rendering backend separately
for UI measurements. The current Sim browser suite uses Chrome with SwiftShader.
Use the measured CPU baseline to decide whether a specific kernel needs GPU work.

## Existing behavior to preserve

Preserve mechanical source geometry, trajectory semantics, collision evidence,
method versions, live feedback, history, automatic persistence, unavailable-method
reading, comparison, export/reopen and runtime cleanup. Never encode a material
field as colliders or a light track as robot-joint motion just to reuse a schema.
Use existing Core/Feature/Factory and supported spatial APIs; keep physics and
numerical result interpretation App-owned. Existing release gates remain open.
