# Harvest robot product contract

## Installed robot

Opening the greenhouse places one four-legged harvester beside the planted rows. The normal inside camera frames the installed robot and the crop. Four independent three-link arms carry interchangeable shears and padded grippers. The whole-robot console provides walking, individual joint commands, tool exchange and a supported cut on a source fruit. The arm bench isolates the same wrist and tools. The greenhouse configuration, layers and farm coordinate system own the scene in all field views.

The [articulated harvester plan](../../../../../apps/asyra-fieldscope/design/arm-study/PLAN.md) and [selected component drawings](../references/robot-components/README.md) define the installation. The field and console use the same assembly. At rest the greenhouse batches repeated visible meshes by geometry and material with their original transforms. The following mathematical studies concern assumptions and potential capabilities beyond manual operation.

The [product roadmap](../PLANS.md) uses the running greenhouse assembly.
Confirm the [rig](../../../../../apps/asyra-fieldscope/src/engine/harvester-rig.ts),
[session](../../../../../apps/asyra-fieldscope/src/domain/harvester-session.ts),
[arm asset](../../../../../apps/asyra-fieldscope/design/arm-study/arm.glb)
and [mounted assembly tests](../../../../../apps/asyra-fieldscope/src/engine/__tests__/harvester-rig.test.ts)
before accepting a design or motion change. The four stations are `leftFront`,
`leftRear`, `rightFront` and `rightRear`. Each has one leg and one arm.
The default front tools are padded grippers and the rear tools are shears.
The commissioned single-fruit path uses the left pair, the in-bay soil lane
and the installed basket. Each tool remains independently exchangeable.

For a proposed research transfer, identify its assumptions about geometry,
frames, joints, contacts, load and units. Compare them with this assembly and
recompute affected evidence using the actual mounted parts and greenhouse.
Reject incompatible station counts, unattached tool geometry, unsupported
poses or missing source identity. Never import old robot dimensions, saved
poses, clearance results or stability verdicts as product defaults. A change
of robot type requires an explicit product decision and a new acceptance scope.

## Continuous harvest acceptance

The [continuous harvest stage](../plans/completed/continuous-harvest/plan.md) provides an
automatic mode. One start collects three different ripe tomatoes in one
basket without moving the chassis or resetting the planted scene. Count stable
deposits, retain partial results, expose the reason for deferral or stop and
require fresh clearance before resuming. Before cutting, reserve a checked fall and rolling path
to stable support on the liner. Never stack fruit or risk rolling over the rim.
When no safe landing remains, keep the crop attached and request a basket
change. If the load is already detached, stop with support intact on loss of
clearance. Existing guided controls remain an independent use case.

The default pass uses the commissioned in-bay stance (25.43, 0, 17.02) in
metres, with the left-front gripper and left-rear shears. Select the lowest
exposed ripe fruit on the aisle side of each forward plant, far to near.
The far-only sector ends one upper link ahead of the front shoulder. A
deferred target stays attached. No repeated attempts on unchanged evidence.
An exhausted search reports the number actually collected.

Sample elapsed motion through every verified waypoint in the current stage.
A slow frame must still publish the support, cut, release and withdrawal
boundaries in order. Exclude planning, pauses and rechecks from elapsed motion.

The operator may start with an empty liner or a single layer of 20 or 21
previously settled model instances. Identify the fixed stance and single
layer in the console. Report exhaustion of verified single-layer paths
without claiming that the tray is physically full. These fixtures are independent of both the pick
count and the capacity decision. The solver screens a finite set of tray
goals, checks the solved release, the entire inward roll and the transfer
with prior fruit present. No stacking or displacement is permitted. There
is no calibrated impact, rebound or bruising model. The basket diagram
uses the actual resting centres. The camera remains under operator control.

## Zone harvest acceptance

The [open review](../plans/moving-harvest/plan.md) extends the baseline
to adjacent zones. Walk between zones. Confirm foot support and a settled
base and load before scanning. Keep the base still from approach through
withdrawal. A body length is an initial scan window. Eligibility requires
comfortable reach by both tools through the whole sequence with measured
joint and clearance reserve. Reassess local candidates after each pick.
Finish the reachable ripe set before moving. Reconsider deferred sources
in overlapping observations and count each deposit once. Target at most
ten seconds per fruit including planning, retries and settling. Report
inter-zone time and end-to-end throughput as well.

### Observation by crop

Use the active crop's rule to control detailed observation of motion
inside the container. Keep lightweight height, mount, clearance and
escape checks active at every fill level. Use measured load height
above the liner relative to the usable rim height at that location.
Fixed dimensions, saved drops and counts cannot establish containment.

- Yu-Nu tomatoes use basic checks through exactly 50 percent. Start
  real-time internal motion tracking when the load exceeds half height.
  Check the transition after placement and after movement.
- Cucumbers require detailed checks before every harvest and immediately
  before every release, including the first. Check the observed length,
  diameter, orientation, end clearances and contact with other produce.

Basic checks verify a known clear release region without continually
tracking individual tomatoes. When detailed checks apply, reserve a
supported candidate before cutting and validate it from a fresh observation
before opening. A changed load invalidates the reservation. With either
rule, hold on uncertainty, tool interference, unstable support or escape risk.
Reobserve before proceeding and confirm retention after release.

### Escapes and pickup

Monitor the container through walking and braking. A confirmed escape
inhibits cuts and normal travel immediately. Stop under control, identify
the loss and require a verified empty replacement even if space remains.
An internal shift invalidates the old landing without implying loss.
Resolve occlusion or an ambiguous disappearance by stopping and rescanning.
Keep the exchange requirement through pause, rescan and restart of the
operation. A successful pickup does not cancel the exchange.

After stopping, observe the dropped fruit until its position settles.
Evaluate the full reach, grasp and withdrawal path from the stopped stance.
Permit pickup only within verified reach with a suitable tool and a separate
destination. Otherwise skip and flag the location or last sighting for the
operator. Never chase a bouncing fruit, walk to retrieve it or cross rows.
Keep the source identity and distinguish recovered and unrecovered items.
Resume only after verifying the empty replacement and a fresh zone scan.

## Standalone walking feasibility studies

The sections below retain research requirements and historical status, including
references to an active W route within the study. Product work follows the
[installed robot](#installed-robot) above.

The study target is a compact multi-legged walking harvester for the
existing Asyra FieldScope farm. Its body is at most 0.80 m wide. That limit applies to
the body schema, not the complete stowed or moving envelope formed by legs,
tools, crate and load, and it is never a substitute for current route admission.
There is no user-imposed fixed height cap; actual high-target reach, moment,
centre-of-mass and swept-clearance evidence still governs each configuration.
For this contract, body width is the lateral extent of the non-articulated
central chassis and its permanently fixed housings in the canonical body frame.
Articulated legs/arms, tools and removable crate/load are excluded from that
schema field but included in the derived total envelopes. Legacy definitions
retain and display their original width; active walking admission rejects an
over-limit value without resizing or rewriting it.

The implemented prerequisite keeps historical readers unchanged and exposes a
separate active-definition reader. Its declared-assembly check is completed by
the stowed-envelope owner's actual root/fixed material bounds, including fixed
source housings. The complete cuboid includes every original robot, mounted
crate and declared load vertex. It publishes immutable per-contributor bounds
and their union; the current source's roughly 0.94625 m stowed total width is
valid envelope evidence, not a violation of the distinct body limit.
The versioned authority completes canonical stowed FK once, then applies one
outer base transform conservatively. Unknown attachment geometry or stale
source/mount identity makes the product unavailable. Same admitted input reuses
the product without geometry work; changed pose/load/source requires preparation.
Neither a cuboid overlap nor completeness establishes collision, route clearance,
runtime connectivity, combined-arm capability or latch strength.

The preferred light baseline has two independent harvest groups, one on each
side. Each group has one combined foliage-opening and fruit-holding arm plus one
cutter arm, for four arms total. Opening foliage and holding fruit remain
separate contact functions on that combined arm and must be proved compatible in
one source, pose and interval. The currently implemented soft support patch does
not by itself prove both functions. A six-arm, three-per-side candidate is
considered only if the four-arm geometry cannot perform the combined action; it
is not silently added or treated as implemented.

The first comparison baseline is explicitly synthetic: a low-centre-of-mass
six-legged base, a bounded vertical shoulder carriage and four medium-short arm
chains. Six legs, link dimensions, masses, joint ranges, foot size and actuator
capability are simulation assumptions until replaced by measured or selected
hardware evidence. The scheduler uses both independent left/right groups
concurrently when current space, stance, load and support evidence permits. It
serializes only an actual shared-source, shared-space, support or load conflict.
Concurrent work binds one current whole-robot state and evaluates affected
cross-group interactions; independent single-side receipts cannot excuse a
shared conflict.

Compact size and low mass are required comparison objectives. Apart from the
0.80 m body-width limit, no numeric maximum mass, total envelope, foot pressure
or working-height limit has been measured yet, so the product exposes these
values and their provenance instead of declaring a candidate acceptable by
adjective. Current-scene geometry can block an oversized candidate; missing
real-field size/load limits remain `unknown`.

The robot walks on feet. Wheels, tire tread support, vehicle contact track and a
trailing or carrying vehicle are excluded from the active target. The currently
implemented four-wheel, single-arm M2 projection and its single five-axis M3
source remain historical implementation evidence only. They are not acceptance
evidence for this target. Existing saved definitions must remain identifiable as
that legacy topology and must never be silently reinterpreted as a six-legged,
four-arm definition. Before the first source implementation slice, the new
configuration must define a versioned topology discriminator, exact schema and
an explicit compatibility path. Loading a legacy definition keeps its historical
projection available but does not admit it to the new walking simulation;
creating a new topology is an explicit user action, not an automatic migration.

### Active operating contract for W1-W6

Normal travel, same-round return and crate exchange use one conservative cuboid
derived from the actual complete stowed configuration, including legs, tools,
mounted crate and declared load. A strict sweep of that cuboid against current
hard structure and route exclusions is sufficient for the ordinary fast path.
An overlapping bound is only a candidate: W3 evaluates a bounded local step,
avoidance or hold/help action with the affected source and moving bodies. It does
not rerun all original-region pairs on every update, declare an AABB overlap a
collision or choose another farm lane. The farm-side route remains derived from
current configuration and growth; 0.80 m is a robot design limit, not a walkway
constant.

The implemented first-level runtime screen builds one private immutable index
for the selected W1 route, margin and survey identity. Each action translates
the prepared stowed cuboid from its reference base and performs interval-tree
broad phase followed by complete XYZ overlap. Directed interval arithmetic
encloses reference subtraction, action translation and margin expansion;
closed-bound contact is a candidate rather than strict separation. A
margin-expanded sweep outside the W1 route volume is uncovered and therefore
`unknown`; absence of indexed candidates cannot clear unsurveyed travel. Of W1's
unknown reasons, only `exact-source-query-required` can be resolved by this
complete cuboid screen. Growth, survey, evidence and clearance-margin unknowns
remain attached to the result. W1 changes retire report currentness immediately
without rebuilding unchanged W2 source/envelope products. One immutable W1
revision validates its exclusion bounds once; action and margin changes reuse
that admission, while a changed W1 product revalidates before use. Pose, load and
walking definition changes remain inputs to their respective W2 owners, while
camera, view and read operations cause no geometry work.

The W3a index is simulator spatial geometry used to accelerate conservative
queries, not a perceived obstacle list. Its `ready-fast` result is only geometric
screening and cannot authorize an action. The future W6 action gate must check
the latest locally sufficient observation and validity immediately before each
action and concurrently require the independent dynamic-hazard and support/fall
monitors. Missing, stale or insufficient observation holds. The gate need not
demand a new full image per control tick and this contract defines no numeric
freshness threshold. A current static route survey remains reusable within its
patrol round. Dynamic observations update independently, preserve a moving
object's identity after it stops, and do not force whole-farm W1 or unchanged W2
geometry to rebuild.

Ordinary foliage contact is permitted when complete source evidence confines the
contact to authored foliage and a current contact-risk result excludes stepping,
pinching, hooking, entanglement and dragging/tugging. The initial configurable
stem-displacement demand is a visibly synthetic few-centimetre assumption, not a
plant-damage or force threshold. Missing plant partitions, compliance, contact
history or release evidence remains `unknown`. Feet may not step on plants, and
drains, water channels, greenhouse structure and protected net remain hard
exclusions. Geometric intersection is retained as immutable evidence; it is not
automatically plant damage or automatically permission to proceed.

Perception retains greenhouse-film, weather, time-of-day, illumination, shadow,
glare, calibration, depth, confidence and occlusion evidence. A single image may
produce a candidate target quickly, but low confidence or insufficient depth or
coverage causes re-observation, a changed view or deferral. Free RGB, a missing
pixel or a clear segmentation mask never proves hidden-fruit truth or a complete
blade sweep, especially near net.

An independent local hazard monitor remains active during motion, manipulation,
waiting and stationary states. It retains moving-object and person identity when
an entity stops and separately monitors loss of support or a fall indication.
The static route inspection is valid for one complete patrol round and is reused
for same-round return, crate exchange and resume; dynamic monitoring does not
silently rerun that survey. Static source/configuration invalidation still holds
the round rather than starting a replacement round to evade currentness.

An admitted person-stop first inhibits base, arm and cutter progress. The base
position remains fixed. Only a separately admitted local abort/retraction may
fold articulated bodies toward the initial compact attention pose while
maintaining stance support, held fruit, mounted-crate latch and separation from
the tracked person. If that in-place joint sweep is blocked or unknown, the robot
holds its current pose and requests help; it never translates to find a folding
location, blindly retracts, contacts a person or releases a load into a hazard.

Crate exchange occurs only at a designated station with the robot stowed and
supported. The base-owned sequence confirms latch release, old-crate removal,
new empty-crate identity and tare, and latch re-lock before resume at the exact
unfinished patrol checkpoint. Arms do not permanently hold the crate, and
travel with a missing or unlatched crate is blocked.

Harvest-quality failure is an immutable outcome record, not an automatic mission
cancellation. Spine, skin, calyx, pedicel, fruit retention, placement and other
quality results remain distinct from pre-action admission. The mission may
continue to another target only when current motion, load and hazard results
permit it. A dropped or damaged fruit records its actual disposition, updates
gripper/inventory state and becomes a current obstacle when applicable; it is
not reported as placed and does not alone cancel the mission. Net cutting,
uncontrolled plant pulling, person contact, lost support, an unstable or
unlatched crate, or a released object that creates a person/support/path hazard
is an operational fault.

Runtime work follows affected ownership. The ordinary stowed-envelope path,
candidate-local motion, perception, manipulation and hazard owners report their
own work and currentness. End-to-end observation-to-inhibit, observation-to-action
decision and state-to-UI latency are measured on the actual runtime profile; no
unmeasured number is advertised as ultra-low latency. Stale input or compute
overrun cannot reuse partial clearance: new motion is held while the current load
and support state are retained. Large exhaustive geometry suites remain formal
offline evidence, not the per-update runtime path.

The canonical solid articulation source uses `walking-robot-definition/2`.
Version 1 retains its closed-box schema identity and is never silently
reinterpreted by the new source reader. Version 2 declares a
`solid-articulation/1` source profile with separately labeled evidence:
pin radius, sleeve cavity/outer radii, physical gap and nominal core setback.
All revolute joints use the same pin/yoke/sleeve/neck construction. An annular
sleeve consists of eight individually closed convex material wedges with an
empty central cavity. Internal radial seams are material partitions, not
contact permission. Root sockets and link departure corridors remove actual
housing material; they do not exempt a colliding pair.

Both core ends use one support rule in the joint frame. The other body's
bounded bearing vertices and its pivot core cross-section define a finite
endpoint interface profile. The cross-section is a construction keepout, not
an actual endpoint face or an aggregate body envelope. The other core must
depart away from or perpendicular to the current core's halfspace, so moving
its endpoint cannot increase that profile support. Required setback is the
larger of nominal setback and profile support plus the joint's declared gap.
Source construction solves once, checks both final core ends against actual
bearing/core material, verifies positive remaining core and connected
same-body connectors, and rejects infeasible geometry. Directed binary64
construction rounding must preserve the required gap; no tolerance, fallback
solid or special joint exception can replace these checks.

An explicit `solid-articulation/2` profile under the same definition version
authors external leg roots and connected parent clevis material. Profile 1
retains its exact source semantics; loading never changes profiles. Profile 2
retains the complete chassis and derives each mount clearance from actual child
material support over its whole declared abduction domain plus the authored
physical gap. Its closed convex clevis cells must connect to a positive-area
chassis face while remaining axially separated from child material. Unsupported
mounts, domains or unproved source connections are rejected without geometry
carving, contact exceptions or reduced joint ranges. Dimensions, component mass
and centre-of-mass values are separately labeled synthetic assumptions; changing
material does not establish unchanged physical mass properties. Source-pose and
cycle-midpoint evidence does not establish whole-interval W3 passage admission.

The lift retains its complete declared range. `base.mast` is the admitted
two-rail assembly: its actual Y bounds cover the carriage throughout that range,
its inner Z faces meet the carriage sides, and its outer faces remain within
the base envelope. The synthetic factory uses lift [0.5, 1.65] m and rail Y
[0.4, 1.71] m. Mast mass and local centre of mass remain explicit synthetic
assumptions, independent of material-volume integration.

Synthetic stowed and inactive arms use zero joint angles; each active working
side keeps root/shoulder/elbow/wrist angles 0/-0.25/0.75/-0.35 radians. Six
zero-angle legs form same-station vertical chains. All mount frames, link
lengths, joint domains and active-side tool reach remain authored inputs.
The three complete poses must have no cross-body material-volume overlap.
Any boundary acceptance needs its complete contact locus within both named
rail, foot or guard patch closures and an original-triangle witness. An
unproved subset remains unknown. Cutter active faces and guard interfaces
are distinct. Source/FK envelope and sole-datum evidence do not prove standing
on terrain, continuous motion or safety; extreme poses may remain blocked or
unknown in their later owners.

The user's 2026-09-14 product clarification states that the represented farm
follows the user's home-farm layout. In its current configuration a passage is
about 1.8 m before plant-growth needs, and a rough calculation gives about 1.2 m
as a sanity reference after those needs. Neither value is a fixed constraint,
guaranteed clearance or default usable width. Farm dimensions are editable, and
plant growth can be irregular or incompletely known.

The scene-demand owner derives an offset-capable free-passage geometry from the
current farm configuration, declared plant-growth envelope, actual source plants,
leaves, supports, pipes, drains and obstacles. Discrete or missing growth evidence
is `unknown` or a visibly labeled assumption. Separately, the locomotion owner
derives complete stowed, stance-foot, leg-swing, arm-stow, body and turn swept
geometry from the current robot definition, stance/gait, load and terrain. Motion
admission compares those two completed geometries. It must not reuse 1.2 m as an
input, assume symmetric side reserves or subtract a scalar robot width from a
scalar strip width. Farm, plant, growth, source, route interval, margin or survey
changes invalidate the affected scene-demand and compatibility products without
rebuilding an unchanged robot definition. Robot definition, path, evaluation
time, stance/contact schedule or evidence, gait, load, terrain or margin changes
invalidate the affected locomotion-demand and compatibility products. UI
consumers share those canonical outputs rather than calculating clearance again.

The versioned source-relation request binds current scene demand, robot source,
complete external material partitions, the complete existing motion segment and
any explicit support/cut target patch selection. Version-one motion requests
remain identifiable with unknown source relations; there is no implicit saved
data conversion. The relation owner counts every original region pair, including
unvisited work after a declared finite budget ends. A same-body material union
does not authorize a different fixed child, joint, tool, holder or target contact.
Closed-solid queries require actual triangle closure, convexity and nonzero
volume before complete exact separating-axis predicates. Bounding overlap alone
never proves collision; absence of a sampled collision never proves clearance.

Static material and fixed-orientation linear translations can receive complete
interval proofs. Translation predicates retain original knot coefficients and
exact rational stance-subinterval times. A volume event must occur in the
requested segment to block it. General rotation or changing joints remain
unknown unless outward bounds strictly exclude the pair. A common affine
topological proof requires one shared chain, a whole-interval nonsingularity
proof and zero metric margin; independently rounded per-body world transforms
are not that chain. Fixed parent/child source interfaces keep their separately
declared authored parent-local authority.

A separate versioned constrained-projection recipe may prove one support arc.
Its shared fixed polynomial owner may expose canonical rational values and exact
extrema, separately from outward numeric bounds and rounded display values.
Exact positivity and zero-locus on real (-1,1) follow fixed S19/C20 coefficient
and derivative identities; underflow of the displayed value does not erase that
evidence. Input and all temporary widths remain bounded to 24000 bits, with new
normalization work explicit. Legacy numeric APIs retain their exact behavior.
This is a scalar prerequisite only, not a continuous gait admission.

A distinct exact-polynomial constrained cycle may alternate two complementary
tripods on the authored negative-knee profile. For real u in [0,1], theta is
alpha*(2u-1); support hip/knee are -theta/theta, and swing hip/knee are
theta/-theta with outward side-signed abduction 4*alpha*u*(1-u).
One common root fixes each full support sole. Actual source vertex offsets and
the polynomial similarity norm/sign evidence must prove every swing sole vertex
strictly above its landing plane inside the phase and on it at both endpoints.
The second phase swaps tripods; exact roots and anchors agree at handoff and
both phases produce the same source-derived forward displacement. Exact
periodicity and net motion do not prove terrain, collision, load or mission
safety. Arbitrary rational phase subintervals retain the same arithmetic
identity and derive their own outward bounds. Singleton containment and
narrowing toward representable bounds are regression evidence only, never
sample-based continuous clearance. Finite point budget exhaustion remains
unavailable while the separately proved real-domain sign certificate remains
valid. Projection/1 retains its rounded-polynomial leaf semantics.

Terrain placement separately admits explicit measured/synthetic scenario soil
triangles, current W1 demand/farm/route and complete source partitions. Exact
barycentric anchors feed that projection; full sole geometry requires coplanar
disjoint source-union coverage. Authored W1 channel openings remain closed hard
exclusions at Y=0 despite caller soil labels. Partial source, unsupported
closed-solid interior exclusion,
topology or exhausted bounded work is unknown. Physical assessment applicability
remains unbound until a current path/load/time product is available; source
geometry admission is not contact safety or complete walking admission.

It must bind three complete actual sole patches through one exact rational base
orientation and one shared root expression. Exact source mount/station offsets
must match the anchors; no independently rounded station sums or per-foot
correction may establish compatibility. A fixed, admitted conjugate hip/knee
template uses the existing deterministic polynomial point/bound leaves and exact
quaternion similarity with a proved positive norm. This is new arithmetic
semantics, not equivalence with legacy FK bytes or an ideal sine identity.
All internal source/body/part transforms remain exact until separately published
display projection; their interval bounds come from the same recipe.
Only current published presets supply fixed non-support joint states in this
first owner. Unsupported layout, source, dependency, anchor or budget is
unavailable. A constrained source projection does not itself prove terrain
contact, swing clearance, collision freedom, stance transition or complete gait.
Boundary admission requires the complete contact locus to be covered by both
named patch closures and retains an original-triangle witness; an unproved
subset remains unknown.

The W2 mounted crate preserves the existing eleven material parts and open
cavity. Profile 2 publishes the original tray-top face; profile 1 bytes remain
unchanged. One exact common placement aligns the original crate underside with
that face and derives rearward clearance from actual rail and crate bounds plus
an independently authored synthetic minimum clearance. Partial contact is
permitted only with explicit synthetic mechanical-retention evidence; contact
area does not prove fastening strength or W4 load admission. Source/gap changes
may update the mount certificate without rebuilding dimension-only crate
geometry. This source artifact is neither a W3 collision verdict nor a reinterpretation
of the existing per-part attachment frames.
Its explicit request/3 consumer binds the current mounted owner/product and all
original part/region identities. Exact dyadic placement precedes the same cycle
base transform for both exact points and outward interval bounds. The cycle
compiler issues a base-only whole-phase constant-local receipt from its actual
shared root expression and positive-determinant rational yaw matrix. At zero
margin that common invertible transform preserves base/crate topology; only
the complete original tray24..29 and bottom30..35 patch locus is an admitted
boundary. All other pairs, including non-base robot parts and external sources,
remain required. No snapshot, endpoint, foreign receipt, rounded translation or
positive-clearance inference can replace this authority. This geometrical
consumer does not bind W4 mass properties or prove mechanical retention.

A separate compiler-issued constant-root receipt includes only bodies derived
from the shared root through the actual fixed preset's constant local frames.
The two phases must have identical exact locals. Dynamic leg branches and their
descendants are excluded. It permits a zero-margin original-source SAT proof
to hold for the whole phase, never a skipped pair or contact-by-ancestry rule.
Joint contacts require their source-issued parent/child patch references and a
complete closed-locus proof. Mounted contact remains the original tray/bottom
locus. Every other surface or volume relation retains its actual classification.
Exact node and direction reuse must retain the same denominator, orientation,
triangle identity, finite limits and failed-input currentness.

Within a particular phase, the actual support coxa uses identity abduction and
is a constant local descendant of the common root. A separate phase-root receipt
may include that compiler branch and its constant dependents. The complementary
swing phase cannot borrow this membership. Dynamic upper/lower and world-fixed
feet belong to different expressions and are excluded. This receipt only
supports zero-margin original-source topology with full SAT and referenced
contact loci; it grants no ancestry exemption or environmental clearance.

The canonical request/3 route consumes the current exact cycle rather than
linear knots or rounded angle replay. Four W3-owned terrain preparations cover
the initial tripods, the second support tripod and the final landing tripod.
W3 records their actual immutable input-to-returned-copy associations and checks
every original sole vertex against the corresponding cycle endpoint. Only
identical loci transfer terrain geometry; physical path/load/time applicability
is independently admitted or remains unknown. Caller receipts and equal-value
foreign objects do not establish currentness.
Whole-source nonlinear clearance covers every original robot/self/environment
region pair and complete attachments over each phase. An interval must have a
strict outward separation proof; a midpoint is only a collision witness or a
candidate separating axis. Finite subdivision and arithmetic exhaustion retain
unknown/unvisited coverage. Sliding, channel/debris or raised-soil material are
not waived by a support or swing label. Same-cycle phase bounds and exact
support/terrain identities are handed onward; load stability and full mission
admission remain later owners.

Boundary admission requires the complete contact locus to be covered by both
named patch closures and retains an original-triangle witness; an unproved
subset remains unknown. An exact selected robot patch/target-partition relation
may request W5 refinement for the same segment, but never authorizes positive
volume or omission of any other material. Support feet that slide with the base
keep locomotion unknown. Source pose, sole grounding datum, terrain standing and
continuous walking are separate evidence.

Pruning and net training are field-maintenance context, never permission for the
robot to cut a non-target branch or move a plant automatically. The farm layout
must not be widened or crop rows removed to make a candidate pass. A route case
must distinguish a traversable straight/reverse passage from a location where
the complete robot can turn. A candidate may reverse out or continue to an
explicitly wider surveyed turn area. It reports `blocked` or `no-turn` when no
complete swept turn exists; it never assumes in-place rotation at every point.

The scene-demand product enumerates actual source targets and obstacles before
choosing robot dimensions. `netTop`, eave height and strip width are inputs to
that derivation, not substitutes for the highest fruit, free corridor or foot
placement. It outputs per-side target positions and reach demands, high-target
cases, free-space intervals after authored obstructions, and soil regions that
exclude drains. Missing source coverage or required field measurements produces
`unknown`; it never produces optimistic clearance. Current generated fruit source
defines the simulation case, not a measured maximum fruit height for the field.

Every candidate carries one identity across its source geometry, kinematics,
mass/load assumptions and terrain assumptions. A walking pose identifies every
arm and leg joint plus the base and shoulder-carriage pose. A stance identifies
each supporting foot patch and contact state. A quasi-static screen consumes the
same pose and declared component masses/centres of mass, carried fruit, slope and
contact locations to compare centre-of-mass projection, support polygon margin,
arm-root bending moment and overturning moment. A positive margin is only a
synthetic screen, not dynamic stability or hardware safety. Number of supporting
feet alone, including a three-foot stance, cannot establish stability. Missing
mass, load, terrain, contact-force, friction, bearing or sinkage evidence leaves
the affected result `unknown`.

Walking and manipulation require complete interval motion. Leg swing, stance
transition, body motion, shoulder lift, all four arms, tools and any carried fruit
are queried together against current structure, crop, net, drains and obstacles.
No foot may use a drain or water channel as a bearing surface. Slightly wet,
uneven soil and debris are required scenario classes, while rut depth, height
field, obstacle dimensions, foot pressure, friction, bearing and sinkage remain
measured inputs or visibly labeled adjustable synthetic ranges. The product must
not turn a flat visual soil mesh or a complete gait schedule into a claim of
real-world traversability.

Support/cut coordination preserves the existing botanical contract. Cucumber
support uses explicitly modeled soft textile and may not scrape, wipe or roll
across fine spines. Tomato support preserves the fruit skin, calyx and retained
pedicel. The cutter may enter only a confirmed clear corridor at the plant-side
pedicel cut location; it never cuts the main stem, rachis, neighboring fruit,
calyx interface or non-target foliage. Unknown anatomy, support contact, cut
corridor, retention, damage or retreat clearance defers the action.

Executable product cases for the future implementation are:

- current and resized farm/growth/source, route, margin or survey inputs where
  canonical free-passage geometry recomputes and can change a compatible result
  to `blocked` while an unchanged robot definition is reused;
- changed robot dimensions, path/time, stance/contact schedule or evidence, gait,
  load, terrain or margin where locomotion swept demand recomputes instead of
  retaining the rough 1.2 m sanity reference;
- an offset or leaf-intruded corridor where configured strip width cannot
  override the actual blocked source, and straight/reverse travel remains
  distinct from a complete turn;
- a left-side and a right-side high-fruit harvest, each using its same-side
  support and cutter chains while the whole robot remains in the query;
- a wet uneven-soil stance and a debris avoidance step that remain `unknown`
  when contact or soil evidence is incomplete;
- single-side working, carried-fruit return and a future bilateral-working case
  whose combined support polygon, mass/load and swept bodies are evaluated;
- cucumber fine-spine and tomato skin/calyx/pedicel cases that reject forbidden
  contact or cutting and preserve physical damage as unknown without calibration.

The contract reset is complete when the product spec, owner flow, active plan
and hardware concept agree on this target, label it pending, preserve the legacy
saved-definition boundary and name the above cases and unknown outcomes. Runtime
completion is separate: formal source-demand, kinematics, stance/contact,
quasi-static, manipulation, mission and close-up UI evidence must pass in their
own bounded slices. The next implementation slice starts with scene demand and
does not invent the complete robot in one step.

## A - Feasibility inputs and results

All dimensions use metres, loads kg, accelerations m/s², angles radians. Numbers
must be finite and physically ordered; unknown observations are explicit `null`
or a declared unknown state, never zero. Reject invalid input rather than clamp.

Lane assessment consumes an existing validated FarmConfiguration, a candidate
lane (soil strip index within one bay, drain strip, or inter-bay passage), stowed
vehicle width/length/height and lateral clearance, plant-envelope reserve,
longitudinal center-path interval, measured entrance width/height and front/rear
headland depths (unknown permitted), and ground survey status. Output records
usable width, required width, travel bounds and blocking/unverified reasons.
It is a necessary straight-line screen, never a full swept-path proof.

- Reuse `configurationSite`/`createLayout` and `createPlantingRows`; do not copy
  strip accumulation, margins or row offsets into a competing farm model.
- Crop-facing soil-strip bounds stop at adjacent root centerlines plus the
  configured canopy reserve. Retain at least that reserve even when crop layers
  are hidden. Plant rows have full longitudinal extent for this screen.
- Inter-bay margins contain center columns and are excluded from harvesting routes. The articulated simulator selects an in-bay soil strip from the active layout.
- Drains are blocked as bearing surfaces even if a narrower chassis could fit.
- Required width = stowed width + twice lateral clearance. Width equality passes
  this necessary test; site calibration/uncertainty remains separate.
- Center interval must keep half the stowed length within the greenhouse or
  measured usable external headlands. A 0.25 m plant setback alone is not a dock.
- Entrance width/height must clear the stowed envelope; unknown measurements are
  unverified. Stowed height must also fit under the crossbeam.
- Unknown or unverified soil is unverified. Confirmed soft/sinking ground blocks
  admission. A prepared/surveyed surface only passes this ground prerequisite;
  it does not prove full robot/crop collision clearance or physical safety.
- Any blocking reason -> `blocked`; otherwise any missing evidence ->
  `unverified`; otherwise `screened`. Each report explicitly retains unresolved
  full-envelope, braking, stability, dynamic obstacles and physical validation.

No optional cache. One assessment invokes layout and planting-row preparation
once each (the existing row helper also prepares layout, for two bounded layout
passes total); downstream checks consume their results. It must not generate any
crop variants, scene meshes, GPU resources or all per-plant positions. Work is
bounded by bay/strip count rather than planted length. Calls never mutate input.

## A - Crate and load assessment

Inputs: tare-inclusive base mass, payload mass, proposed next-fruit mass, usable
payload limit, measured fill fraction, return fill fraction, latch/scale validity,
contact track, base/payload heights and lateral offsets, roll, lateral acceleration
and a nonnegative lateral reserve for uncertainty. Base mass excludes fruit but
includes arm/tool/crate in the declared stowed pose. Assess load only in that pose;
working-arm configurations need separate mass properties and moment validation.

Total mass = base + payload. Compute weighted lateral CoG and height, then
lateral reserve = half track - abs(CoG x) - CoG height * tan(abs(roll))

- CoG height * abs(lateral acceleration)/9.80665 - uncertainty reserve.
  No positive reserve proves safe motion; this is a quasi-static screen. Roll is
  restricted below pi/2; negative masses/dimensions, fill outside [0,1] and non-finite
  values are invalid. Next fruit must not be admitted when projected mass exceeds
  the limit. At exact capacity or operational fill threshold request exchange.
  Crate latch loss, untrusted scale, current overload or nonpositive current lateral
  reserve -> `stop`; projected overload/nonpositive projected reserve, capacity or
  fill threshold -> `exchange`; otherwise `continue-screening`. Report current and
  projected reserves. No inventory or mass changes occur in assessment.

## A - Energy admission

Inputs are nominal pack Wh, usable aged/temperature capacity fraction in (0,1],
SOC fraction, absolute SOC uncertainty, next-work Wh, verified loaded-return Wh,
contingency Wh and positive reserve Wh; all finite and nonnegative with fractions
in [0,1]. Fresh battery evidence, return-path admission and dock availability are
explicit booleans. Consumption estimates include drive, arm, perception, idle and
bounded waiting, and must be measured separately before hardware use.

Available Wh = nominal Wh * usable fraction * max(0, SOC - SOC uncertainty).
Return requirement = return Wh + contingency Wh + reserve Wh.
Mission requirement = next-work Wh + return requirement.
Missing/stale battery, blocked return, unavailable dock or energy below return
requirement -> `hold`; enough for return but not the next work -> `return-to-charge`;
otherwise `continue-screening`. Equality is admitted only with the declared
positive reserve intact. Report dispatch minimum SOC and whether the mission
would be impossible even at full charge. Do not clamp that minimum to 100% and
hide an undersized battery. No dock control or runtime guarantee is produced.

## A - Hazard policy

Given explicitly supplied observations and completed load/energy actions, return
one prioritized advisory action. A load stop (including untrusted scale or current
overload) always immobilizes before return requests.
Emergency stop/person -> `protect-people`; traction loss/sinkage/tilt/lost crate
retention -> `immobilize`; stale sensing/communication -> `await-observation`;
obstacle -> `wait-or-replan`; contact with leaf/net -> `hold-tool`; insufficient return energy -> `await-observation`; energy return request ->
`return-to-charge`; capacity -> `return-to-dock`; uncertain fruit/peduncle or unseen
fruit -> `observe-or-defer`;
otherwise `continue-screening`. Every action except continue inhibits cutting.
Every hazard stops travel; only `return-to-dock` or `return-to-charge` permits travel after a separate
admitted return route and stowed-tool check. Do not let load logic override
people, instability, contact or sensing faults. No policy output commands a blind
arm retraction, releases the crate, enables leaf manipulation or certifies safety.

## M1 definition of done

Formal tests exercise valid, exact-boundary, unknown, invalid and failure-priority
cases, plus geometry-preparation work counts and configuration changes. Typecheck,
app lint and existing app unit regressions pass. No UI, render, runtime or hardware
consumer is introduced until its subsequent owner step is ready. M1 completion is
not closure of the full harvest-robot plan.

## C - M3 scene identity and geometry handoff (planned)

Before D consumes the live greenhouse, C prepares one immutable, engine-neutral
scene product from the current canonical farm and the existing domain generators.
It supplies scene revision, stable scene-local plant and fruit identities,
cultivar/variant and source fruit metadata, complete source shapes and installed
transforms for fruit, leaves, nets, structures and other collision contributors.
Source metadata is synthetic scene truth, available to D's observation/collision
adapters; it is not itself a successful observation or clearance report.

Fruit identity distinguishes individual plants and individual fruit within a
plant. Repeated cultivar instances and multiple views cannot alias targets.
Near and distant representations share the same fruit identity. Identities remain
stable throughout a scene revision and do not depend on camera, locale, visibility,
clock or pose. A relevant canonical change retires the old revision and its
observations; this slice does not promise fruit identity across regenerated scenes
or introduce persisted IDs. B's canonical strip identity remains separately owned.

Preparation preserves the current botanical source geometry, cultivar assignment,
maturity and distributions. A detachable fruit uses partitions of the same source
geometry produced for its attached form, including source ownership of cucumber
spines, tomato calyx, retained distal pedicel and late-generated surface hairs;
it is not regenerated from length/radius or replaced by a primitive. Source
triangles and material/vertex attributes remain unchanged in both near and distant
geometry. Adjacent tube segments may share source vertices. Ownership is unique
per source triangle; original vertex indices/attributes remain shared references.
Reconstruction recovers original vertex data once by source index. Partitioning
cannot duplicate or lose triangles, leave a second fruit on the plant, or remove
unrelated stem/leaf geometry. For the current tomato source, the final pedicel
segment from the point 9 mm times the canonical botanical scale above the fruit
top to its top belongs to the retained fruit; proximal segments
remain plant-owned. That boundary is explicitly a synthetic source cut site, not
a measured anatomical abscission zone or verified cultivar node. No new cut cap
or changed geometry is introduced by this partition handoff. The
existing shape generator remains authoritative; partition metadata is a handoff,
not a second crop model or another random-generation pass.

The canonical cucumber source generator now uses an explicitly synthetic cut
fraction (default 0.5) between its existing pedicel endpoints. It generates three
actual rings with two open-shell segments: plant tip to shared cut ring, then
shared cut ring to fruit top. This is a source geometry revision, not partition
metadata inventing a boundary. The fraction is adjustable source-generation
evidence, not biological calibration or a safe cutting distance. Original
endpoints, diameter, material and open-shell construction remain; no end caps
are added. Only cucumber pedicel source and its directly sampled hairs may
change; other source buffers remain exact. The retained segment belongs to the
fruit. Missing or unproved source boundaries still defer cut anatomy, and an
available synthetic boundary grants no W5 contact or harvest permission.

C retains admitted source metadata alongside the shapes/plant assignments already
owned by SiteGeometry. Observation/collision consumers receive that completed
product; they do not call crop or farm generators. Render layer visibility only
changes presentation. Hidden nets/leaves/fruit remain in the scene product. Scene
preparation may not discard thin strands or simplify crop surfaces to make motion
queries pass. Current moving-body/leaf transforms or interval envelopes remain
separate D query inputs; static source geometry cannot imply known leaf motion.

After D exists, C consumes only completed dispositions and admitted poses. Attached
and supported targets retain their confirmed plant representation. A confirmed
held/boxed/dropped target changes its owned source-shape placement exactly once;
other fruit and original cultivar geometry remain untouched. Unresolved or absent
confirmation cannot remove a fruit. C does not infer success, visibility, damage,
cutting or collision clearance. Working robot pose follows the same completed-pose
boundary and cannot invent a path between blocked endpoints.

Preparation lifetime follows canonical scene and botanical inputs. Camera, locale,
read subscriptions, session clock, fruit state and robot pose changes must not
regenerate cultivar meshes or planting assignments. Retiring a scene invalidates
its handoff; teardown releases it. Existing dependency-scoped geometry retention
and resource bounds remain authoritative; no additional cache is proposed.

C handoff acceptance: formal source-space tests reconstruct each original near and
distant mesh from its partitions and compare positions, indices, colors/UVs when
present and material ownership without gaps or duplicate triangle ownership;
shared boundary vertices retain their original source indices. Installed transforms
map the same target to its original canonical location, including repeated models
and plant rotations. Identity and source-shape tests cover scene replacement,
empty populations, both cultivars and all supported variants. Preserve the existing
crop shape/detail/texture, support/net geometry and runtime reuse tests. Permanent
work-count tests prove one preparation per relevant change and zero generation
for downstream reads/pose/clock/view-only changes. An ordinary full-scene browser
baseline and close-up source-fruit review precede D state projection. These are
handoff gates; M3 additionally requires the usable synthetic UI and full D/C
simulation acceptance, not merely partition or headless test success.

## C - Source material-region provenance

C records material-region identity and original triangle-index ranges during the
same source construction that produces the visible geometry. Each source triangle
belongs to exactly one region; original vertex sharing, index order, attributes,
fruit ownership and materials remain unchanged. Mixed meshes retain distinct
primitive regions rather than receiving one guessed classification for the entire
plant, greenhouse or station. Region identity is local to its source revision.

A sheet supplies a two-sided physical surface but no enclosed material volume:
film, leaf blades and calyx sheets can obstruct a ray without filling the air they
enclose. A closed-solid region explicitly declares material interior supported by
its actual source closure. A box is a closed primitive; a capped cylinder may only
receive that classification when its source closure oracle supports it. An open
shell supplies physical surface geometry with unresolved material interior; uncapped
tubes, unverified fruit-pole/seam closure, fine spine/hair shells and incomplete
mixed terrain regions cannot be silently promoted to watertight solids.

The source producer declares regions from construction operations, not a D layer,
name, opacity or winding heuristic. Raw ranges require an explicit region; missing,
overlapping or incomplete metadata is unavailable, never assumed sheet or solid.
No caps, welded vertices, thickness, force or contact coefficients are added to
make a region pass. Fruit calyx/pedicel/spines retain their original partitions;
separation never creates a new closure claim. Distinct crate walls/floor/rims and
station boxes remain separate material regions, preserving open cavities.

C hands immutable regions alongside the same admitted shape/instance products to
shared query consumers. Regions survive view/clock/pose reads without regeneration
and retire with their source. Later D queries test occupancy per declared region:
sheet interiors do not become material, closed parts do not fill one aggregate
box, and unresolved shell interior remains explicit. All regions still contribute
their original ray/swept surfaces; provenance is not a contact exemption.

Acceptance: permanent complete/disjoint triangle coverage, explicit box/capped or
unverified-cylinder/open-tube/sheet cases and mixed-source region identity. Original
robot and all cultivar near/distant identifiers, triangle indices, array lengths,
region/partition ranges, material fields and same-runtime regeneration remain exact,
including spines, calyx and late hairs. Binary64 values produced through runtime
`Math` transcendental functions are compared individually by semantic coordinate;
supported Node 24 platforms need not share an all-buffer binary64 digest. The
portable presentation oracle requires exact equality after the existing Float32
render handoff, while unrounded source values must remain finite and satisfy the
authored dimensional, geometric, color and conservative-query relations. Float32
is the existing renderer storage boundary, not a new source rounding step. D
continues to consume every platform's original binary64 coordinates as exact
singleton inputs and its interval/exact predicates must preserve conservative
outcomes; render equality cannot weaken that simulation contract. A bounded
cross-platform diagnostic reports original binary64 bits, absolute delta and ULP
distance. Observed deltas may inform review but never become an automatic tolerance
or replacement snapshot. Canonical C scene/rig/station handoffs retain the original
unrounded arrays, metadata and preparation counts. The paused D room-air and
numerical ray regressions are closed only in the subsequent D predicate segment.
