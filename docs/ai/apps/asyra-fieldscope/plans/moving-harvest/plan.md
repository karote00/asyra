# Zone harvest and observed placement

Open after review of the [stationary recording](../completed/continuous-harvest/plan.md).
The stationary baseline is the starting point. Preserve the installed four-leg, four-arm machine, mounted
tools, real greenhouse, supported cutting, route recovery, single-fruit and
fixed-stance controls. The [product contract](../../specs/harvest-robot.md#zone-harvest-acceptance)
and [Inspector](../../../../../../apps/asyra-fieldscope/flows/moving-harvest.flow.json)
separate evidence for the baseline from acceptance of the requested operation.

## 1. Reproduce the review findings

Scope the first experiment to FieldScope's mounted greenhouse tests, the
single-layer operator messages, corresponding tests, flow and documents.
Keep the existing preset keys internal and transient. No changes to persisted
farm data, Core, rig dimensions, collision tolerances or simulated clocks.
Use the existing Inspector producers. Check the affected controls, geometry,
bindings, naming, types and scoped lint. Leave deployment and merging out.

- Measure the three actual stationary proposals in sequence using the same
  live terminal joints, tray and source partitions. Separate timing of checked
  motion from the planner. Check the active mount and gait conditions.
- At each source solve both mounted tool endpoints for several longitudinal
  offsets. Measure tool error against the same attached tomato and retain
  the first witnessed collision. A clear endpoint cannot authorize travel.
- Measure projected occupancy with the indexed mesh used by the preload,
  including the retained calyx. Compare exhausted presets with additional
  non-overlapping resting poses. A resting pose cannot authorize release.
- Correct the bilingual console to name stance and preload. Report a
  single-layer search failure precisely. Keep the crop attached at refusal.

## 2. Harvest a reachable zone at rest

The field owner starts with a scan along the planted row, approximately one
body length with overlap. The effective zone follows the mounted pair's
comfortable reach. Screen both tool poses, then verify the whole approach,
support, cut, withdrawal, transfer and return. Record the minimum joint and
obstacle margins along the path. Establish reserves from the installed
geometry, uncertainty and approach tests before admitting production paths.
Reject a target that requires a limiting pose even if a tip can touch it.
A stance must keep the walking footprint inside the legal soil strip.

At a settled stance the selection owner gathers all ripe candidates on
the serviced side. The stationary baseline selects one per plant. Replace
that restriction for the zone run. Keep the body and feet planted during
the complete pick. Use current source partitions, mounted tools, joints
and occupancy for every next decision. Recover on the same fruit when
possible. After each placement, refresh the local scan and reconsider
newly exposed fruit. Preserve a reason for each deferral and avoid retrying
unchanged failures. Finish when no eligible fruit remains, even when the
zone contains more or fewer than three. A load stop takes priority.

For travel, verify withdrawal, empty tools, transport posture, retained load
and path. Advance toward the nearest useful stance with overlapping coverage,
bounded by the lane and actual support. Monitor the rim for escapes throughout.
Recheck balance, foot contact, whole-body clearance, braking and settlement.
Invalidate all earlier reservations on motion. Scan plants and container
again at rest. Carry source identities across zones. Reconsider a marginal
fruit from the better stance. Never pick a removed source twice. Record an
empty zone and advance without an endless search.

## 3. Choose a landing from live observations

The container can vary in dimensions, wall profile and mounting pose. The
44 and 80 mm trials below are challenge fixtures. Use the observed geometry
of the installed container, including low edges and cutouts. Never infer a
capacity or a landing from a model name, fruit count or preset slot list.

### Select the observation rule

Reuse the [crop species](../../../../../../apps/asyra-fieldscope/src/domain/crop-layout.ts)
already supplied by the planting. The harvest policy selects a condition by
crop. The observation owner returns the active decision, reason, quality and
sample time. The scheduler consumes that decision for each event. Keep
the presets independent of the tool, container, UI and timing loop.

| Crop | Condition | Required work |
| --- | --- | --- |
| Yu-Nu tomato | Observed height at or below half the usable height | Use basic checks. Avoid continuous tracking of individual fruit and repeated full surface searches. |
| Yu-Nu tomato | Observed height strictly above half | Enable real-time internal tracking, observe shifts during travel and verify the actual landing before release. |
| Cucumber | Every harvest and every placement, even in an empty container | Evaluate the entire oriented body, support along its length, both tips, surrounding produce and the opening tool. Recheck just before letting go. |

Basic observations include the mounted container, coarse height, local
hand clearance and a view of the escape boundary. A low load can use a
verified clear region for a low release. Do not reuse an invalidated
position or drive into an unobserved region. Recheck the active rule after
settlement, a step, a crop change or exchange, and before opening if the
load changed during transfer. Keep escape detection active independently.

For the initial experiment use the highest credible settled surface relative
to the local liner and rim. Exclude the hand and fruit still in transit.
For uneven rims take the greatest local ratio. A 40 mm load in a container
with 80 mm usable height stays in basic mode. A 41 mm load activates
tracking. With uncertain height spanning the threshold, reobserve before
relying on basic mode. Missing geometry or an unknown crop cannot silently
select the low-cost tomato rule. Confirm that the configured condition
actually controls work by recording observation calls and reasons.

### Verify the landing when detailed checks apply

1. The observation owner registers successive depth views to the container
   frame. Supply timestamp, mount identity, pose, visible rim, interior,
   surface height, motion and uncertainty. Use a second view if a wall,
   fruit or the tool occludes the destination. Unknown space stays unknown.
   Simulator truth independently scores the outcome. It cannot fill hidden
   pixels or supply the answer to the placement solver.
2. Before cutting, estimate the next fruit's size, calyx, stem and pose.
   Search supported pockets across the observed surface. Reject holes that
   cannot accommodate the fruit, exposed ridges and sloped surfaces that
   drain towards an edge. A deep hole can also trap the opening fingers.
3. For each candidate, sweep the loaded hand, opening fingers and return
   path. Predict a low release, rolling, settling, neighbour displacement,
   the next gait and braking. Vary release pose, friction, surface error and
   expected disturbance across declared bounds. Reject any plausible exit
   of the new fruit or a previous one. Reject excessive impact, pressure,
   load or unresolved support. State uncalibrated limits explicitly.
4. Among passing candidates prefer the greatest worst-case margin against
   escape, then smaller drops and less movement of neighbours. A local
   minimum or distance to the nearest wall alone cannot authorize release.
   Reserve the pose against the observation, load and mount identity.
5. Reobserve immediately before opening. If the surface moved, recompute
   the landing and arm route, even if the count is unchanged. With no
   verified alternative keep the fruit supported and report the hold.
   After release, confirm that the load settled and remained contained.
   Update inventory and reevaluate the crop condition.

Expose the observed surface, selected pocket, predicted motion, endangered
edge or neighbour, and reason for a hold on the console. Distinguish blocked
access or unknown evidence from a load that cannot accept another fruit.

## 4. Monitor travel and require an empty replacement

The runtime monitors the escape boundary in the container frame during
movement, deceleration and rest, even at low fill. Track boundary crossings
and reconcile the load independently of detailed internal motion tracking.
Do not depend on a single visible count. Use the following precedence.

| Observation | Required action |
| --- | --- |
| Confirmed fruit exits the container | Inhibit the next cut and normal travel. Stop under control, open one incident per source and require a different verified empty container. Assess pickup only after stopping. |
| Possible loss or missing view | Hold and obtain a fresh observation. A temporary occlusion cannot confirm a spill or authorize continuation. |
| Fruit moved inside the container | Discard planned landings, wait for settling and scan again. Continue only on fresh evidence. |
| No stable placement remains on a verified load | Keep the next fruit attached and request exchange before cutting. |
| No path to one pocket | Try another pocket or approach. Exhausted planning alone cannot establish physical fullness. |

### Decide pickup from the stopped stance

1. Preserve any load already held. Follow the escaped fruit in greenhouse
   coordinates while braking and while it bounces or rolls. Repeated
   sightings belong to the same incident. Wait for a stable position
   over successive observations. Never command a grasp at first impact.
2. At rest, check the final location against a free arm with the correct
   tool. Verify a supported stance, ground access, joint reserve, approach,
   grasp and withdrawal clearance against the bed, net, crops and chassis.
   Include the path to a separate collection destination. A straight-line
   radius or a successful tip pose cannot establish recoverability.
3. If the full path is admitted, permit a stationary pickup. Otherwise
   skip it, mark the last reliable location, confidence and reason for
   manual retrieval. Limit observation attempts on loss of track. Show
   uncertainty when the final position is unknown. No extra step, route
   search across rows or return trip is permitted for recovery.
4. A recovered fruit leaves the open incident once. Record it separately
   from produce retained in the container. Do not count it as another
   harvest or a second loss. An unresolved obstacle on the normal lane
   still requires travel clearance before departure.

An exchange remains required after pickup or deferral, across pause, resume,
a clearer view and newly free space. Confirm removal, the new empty container,
mount security, geometry and observation quality. Reset the crop observation
condition against the new load. Resume from the saved zone and remaining
attached sources after new route checks. Dock navigation is outside this review.

## 5. End-to-end acceptance

Use the original greenhouse and one operator start across at least two
adjacent zones. Test several ripe fruit on one plant, more than three in
one zone, an empty zone, overlapping scans and a marginal target recovered
after a step. Verify zero chassis travel throughout each pick and measured
progress between zones. Observe operator pause, stop, retries and camera
ownership. Prepare future options only when valid. Recheck after changes.

Keep the ten-second per-fruit goal. Measure selection through stable
deposit, including computation, recovery and settling. Report each interval
from start or previous deposit too, with scan, travel and station time
identified separately. Keep the original three-fruit timing comparison
within a station. Report the slowest interval and overall throughput.
Never hide travel, planning or failed attempts using edited playback.

Challenge different observed containers and equal-count piles with distinct
topography. Move an earlier tomato into the selected pocket after cutting.
Verify a hold or a newly checked alternative. Compare a stable upper deposit,
a release that would eject an earlier fruit, a missing view, an internal
shift, a true spill during a step with visible space remaining, and a full
stop before another cut. Verify a nonempty replacement is refused and a
confirmed empty one allows resumption. Inspect an uninterrupted recording
through five seconds after settlement or stop. Require fresh automated
geometry and runtime results plus operator review before acceptance.

### Crop condition and retrieval challenges

- Instrument the detailed tracker and escape observer separately. In the
  tomato trial check below, exactly at and above half height. Cross the
  threshold with a deposit and a shifted pile. Check uncertain observations
  and a verified empty exchange. At low fill witness a real escape even
  though internal tracking is idle.
- Use a cucumber approximately 200 mm long and 30 mm in diameter as one
  placement fixture. Require both checks on every cycle. Rotate it so that
  the centre fits but one end hits a neighbour or crosses the rim. Change
  crops without changing containers and verify the rule changes immediately.
  Full cucumber tool commissioning remains a separate product stage.
- On uneven ground, observe an initial impact within reach followed by
  several bounces ending five metres away. Verify no retrieval motion,
  one incident, an operator marker and a required exchange. Five metres is
  a test distance. Reach comes from the actual arm and obstacles.
- Contrast a settled, reachable fruit with one behind a net at the same
  radius, an occluded fruit, a missing collection destination and a fruit
  that rolls back within reach. Verify no premature grasp, no base movement,
  correct recovery accounting and no resumption before an empty exchange.

## Review results - 2026-12-12

### Measured time and moving endpoints

The original stationary scheduler consumed the following times. A local
Node run drained the production selection and checked-route generators
without display waits. These timings describe that run only. Browser time
also includes frame scheduling and drawing. The 550 ms segment duration
includes tool events and withdrawal. Neither column fits the requested
ten-second interval, even in isolation.

| Source | Planning | Checked edges | Scheduled movement |
| --- | ---: | ---: | ---: |
| Plant 80, fruit 8 | 15.45 s | 26 | 14.30 s |
| Plant 81, fruit 6 | 21.71 s | 40 | 22.00 s |
| Plant 82, fruit 8 | 23.68 s | 46 | 25.30 s |

The [mounted review](../../../../../../apps/asyra-fieldscope/src/engine/__tests__/harvest-review.test.ts)
solves both endpoints against each greenhouse source. Three 10 mm windows
centred at -145, -55 and +35 mm along Z from the original base passed at
their ends and midpoints. At -65 mm the second cutter pivot met a stem.
At +40 mm for the first fruit and +65 mm for the third, the shoulder and
wrist respectively met crops. These are independent samples. Neither a
continuous sweep nor acceptable throughput has been demonstrated.

### Original liner and candidate container

The 21 static instances exhaust the old placement search. Their combined
projected bounding rectangles occupy at most 35.92 percent of the liner.
Another 14 disjoint resting boxes fit between the same columns even with
the retained plant parts. This counterexample proves that the old search
cannot measure floor coverage. It gives no delivery path or capacity limit.

The [reproducible tray study](../../../../../../apps/asyra-fieldscope/design/tray-study/README.md) used Rapier 0.12.0 already present in the local
toolchain. It adds no application dependency. Each container settled three
batches of 77 freely moving bodies. Seed 10731 selected convex hulls of the
three indexed source skins on a seven by eleven grid at 44.3 and 30.2 mm
pitch. Each batch had two seconds to settle. Both containers used the same
initial sequence. Their equilibrium poses differed. The model used centimetres,
gravity of 981 cm/s², 120 steps per second, friction 0.48, restitution 0.08
and linear and angular damping of 0.5 and 1.5. The disturbance was a
longitudinal 0.75 m/s² pulse at 1 s, reversed after 0.25 s and removed at
1.5 s. Observation continued until 6.5 s. These are model inputs only.

| Challenge | Original 44 mm | Candidate 80 mm |
| --- | --- | --- |
| Peak initial skin height from liner | 74.09 mm | 72.77 mm |
| No additional release | All 231 retained | All 231 retained |
| Corner at X -145, Z +155 mm | Incoming centre crossed outer wall at 0.40 s, with and without pulse | Retained with and without pulse |
| Centre at X 0, Z 0 mm | Retained in isolation | Retained in isolation, gripper opening blocked by the load |
| Offset at X 0, Z -120 mm | Retained in isolation | Retained and one stationary transfer cleared |

The corner is a deliberate overload outside the commanded goal set. It
shows an escape mechanism, without implying that the product attempted it.
A release starts at 107 mm above the liner. The study models no ground
impact, calyx, stem, soft compression, bruise threshold or full gait.
Neither 231 nor 232 is a recommended load. A candidate with low escape
risk may still have excessive impact or inadequate gripper clearance.

The [clearance test](../../../../../../apps/asyra-fieldscope/src/engine/__tests__/harvest-tray-clearance.test.ts)
reads a [stationary challenge fixture](../../../../../../apps/asyra-fieldscope/src/engine/__tests__/loaded-tray.json).
Each prior body contributes the union of its sampled world-aligned bounds
relative to the tray, rounded outward to millimetres. The new body's final
second supplies its withdrawal obstacle. The test raises the four existing
side walls on a separate rig. It checks the same mounted arm path, the
opening stroke, withdrawal and all four arms at the endpoints against those
envelopes. The centre is a required rejection. This proves one stationary
clearance case. The replay and the arm check are separate experiments.
The UI still runs a stationary, single-layer simulation.

### Decision after operator clarification

Keep both experimental trays for regression. Their results support testing
local geometry and tool access independently. Future decisions use fresh
observations of the actual container. Preserve the endpoint screens as
reach studies. The robot now advances only between settled work zones in
the target contract. The app still implements just the stationary baseline.

This revision changes the FieldScope roadmap, specification, review plan
and Inspector acceptance criteria only. Preserve the existing flow identity
and evidence for unchanged experiments. Check document references, Inspector
admission, affected automated criteria and missing evidence. Keep runtime,
archived results, remote operations and deployment unchanged.
