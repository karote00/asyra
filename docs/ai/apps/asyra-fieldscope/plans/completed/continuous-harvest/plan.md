# Continuous Yu-Nu harvest at one station

P1 stationary baseline, 2026-12-12. Check a single-layer path before each cut. The FieldScope
harvester owner coordinates integration and stage closeout. Start with the
[installed robot](../../../specs/harvest-robot.md#installed-robot) and preserve the
[single-fruit baseline](../fixed-stance-harvest/plan.md).

## Goal and scope

In the original planted greenhouse, one operator start initiates a simulated
run that deposits **three distinct ripe Yu-Nu tomatoes** into the same basket.
Keep one legal fixed stance, the same robot and mounted left pair throughout.
Choose the next fruit automatically from current plant metadata. Preserve the
actual joint state, detached fruit, changed plant geometry, basket contents
and operator camera across picks. The demo ends after the third stable deposit
and withdrawal. A partial or blocked run reports its actual outcome.

Scope includes the FieldScope session, operating geometry, clearance, scheduling,
projection, controls, their formal tests and the
[continuous-harvest flow](../../../../../../../apps/asyra-fieldscope/flows/continuous-harvest.flow.json).
The original guided single-fruit mode remains available. Defer base travel,
bilateral scheduling, sensor inference, new crops, tool redesign, fleet logistics,
physical actuation and release operations. Keep the real planting, tools, arm
lengths and collision checks intact. No per-fruit route exceptions.

## Entry review

- The [field owner](../../../../../../../apps/asyra-fieldscope/src/engine/harvester-field.ts)
  filters and orders candidate fruit. Ripe, visible metadata alone cannot authorize a cut.
- The [session](../../../../../../../apps/asyra-fieldscope/src/domain/harvester-session.ts)
  has one active fruit. [Runtime selection](../../../../../../../apps/asyra-fieldscope/src/runtime/bootstrap.ts)
  rejects a switch after a cut or while holding a fruit and replaces the previous
  split mesh. A completed deposit needs its own durable state within the run.
- The [rehearsal](../../../../../../../apps/asyra-fieldscope/src/engine/harvester-rehearsal.ts)
  coordinates arms 0 and 1. The [clearance owner](../../../../../../../apps/asyra-fieldscope/src/engine/harvester-clearance.ts)
  must see prior deposits and remaining plant geometry for the next route.
  The [console](../../../../../../../apps/asyra-fieldscope/src/ui/harvester.tsx)
  currently offers restart after deposit. Restart cannot implement continuation.
- The unresolved condition is a feasible ordered triple. Start with the bounded
  geometry experiment below. Review the result and all handoffs before building
  production behavior. A candidate list or three separate initial-pose successes
  cannot establish sequential feasibility.

### Independent basket geometry prerequisite

Inspector node `basket` supplies the physical occupancy inputs needed for
`station`. Validate this geometry on the commissioned single-fruit path
before admitting the ordered-triple experiment. The cut interlock remains
in `inventory` and the operational no-landing case remains in integration.
These two geometry checks are independent of whether three approaches can
be connected. They never confer acceptance on a route.

Use the existing mounted tray and the planted partition vertices, including
the retained calyx and stem. A conservative swept footprint must contain the
entire model during fall and roll, maintain a positive gap to the rim and
settled neighbours and end with the centre supported below the lip. The
single-layer policy forbids resting on another tomato. Check the actual
interpolated release, a final candidate, an exhausted single-layer search and a near-wall rejection in
`harvest-basket.test.ts`. Include a nominally clear release that rolls into
another fruit. Keep the rolling motion and support height with the session.
The experiment checks geometric containment only. No measured coefficients
of impact, bruising thresholds or real retention guarantee are available.

## 1. Prove one fixed station

Inspector node `station`. Use the actual configuration, installed GLB, four legs,
four mounted arms, net and basket. Search a declared finite set of legal poses
inside the soil lane. Choose one pose for the entire run. Retain the tested
stance, source identities, order, checked paths, terminal poses and occupied
basket positions. A formal engine experiment must carry each end state into the
next path and witness three complete cycles on distinct ripe sources.
Include a rejected path and a wrong-assembly case. Reject the historical six-leg
and wheeled layouts even when their footprint estimates fit.

If the search finds fewer than three, record the best count, constraints,
witnessed contacts and unexamined alternatives. Distinguish exhausted search
from proven obstruction. Stop for a bounded replan before changing the stance
requirement, modifying equipment or introducing travel. Never count a reset.

## 2. Retain fruit and basket state

Inspector node `inventory`. The session owns each source identity and its
disposition within one run. Bootstrap and projection consume that same state.
A severed fruit leaves the plant exactly once. Carry it on the mounted gripper,
then settle it inside the basket. Commit a single deposit only after release
and stable support. Preserve the cut remnant. A dropped, unaccounted or still
held fruit cannot increase the basket count.

Prove ownership across target switches, repeated completion events and
cancellation. Check distinct resting positions against the actual liner,
rim and previously deposited geometry. Recheck that the scene, collision
inputs and displayed count agree after each transition.

### Reserve a safe landing before cutting

The basket owner accepts the real liner dimensions, existing fruit envelopes,
live load and candidate release in tray coordinates. Use one supported layer.
Do not assume stacked fruit will stay put. Reserve space for the fall, full
rolling trajectory and resting envelope, including the rim and nearby fruit.
Check tool clearance against the occupied tray. Reuse the reservation only
while occupancy and pose still match. Revalidate at release and after pause.
If clearance is lost after cutting, retain support and report the obstruction.
Before cutting, exhaust alternative admitted landings. If none is safe, leave
the next fruit attached, preserve deposits, show the count and request a
basket change. Do not infer full capacity from the pick count. An unverified
landing or escaped fruit never counts as a successful deposit. Basket exchange
and travel stay outside P1.

Cover a final verified route with a 20-fruit preload, outward roll or impact at a
nominally clear release, a blocked 21-fruit preset and an occupancy change under load.
Compare intermediate positions, occupied envelopes and final support. Verify
a 20-fruit preload through the operator controls, including no overflow or loss.

## 3. Select and recover automatically

Inspector node `selection`. Derive a bounded, repeatable order from eligible
unharvested sources and the live pose. Resolve ties deterministically. Try the
same fruit again on an admitted detour before deferring a blocked target.
Record the fruit, part, obstacle and position for witnessed contact. Show the
reason when evidence is insufficient. Only skip to another candidate from an
admitted unloaded state. Suppress retry loops on unchanged evidence.

Test a reachable alternative, a blocked candidate followed by a reachable one,
all blocked, no ripe targets and an incomplete search. Terminate with an
accurate partial count when no candidate is admitted. A stale result must never
start motion. Preserve the earlier recovery and leaf-release cases.

## 4. Continue from the actual pose

Inspector node `motion`. The rehearsal consumes the selected target, mounted
tools, current joints, occupancy and clearance decision. Revalidate each handoff
through approach, support, cut, extraction, transport, release and withdrawal.
Allow coordinated motion only over checked intervals. Do not force both arms
home between fruits. Retain all other mounted parts as obstacles.

Test intermediate swept clearance, gripper support before closing the shears,
tool attachment, occupied-basket rejection and a changed neighbouring arm.
Verify that a delayed frame crosses all elapsed, admitted waypoints in the
active stage and still presents the next safety boundary. Exclude inactive
time during a pause, route search or recheck.
If support, clearance or load disposition becomes uncertain, hold the last
admitted state and report it. A cut or loaded fruit cannot be skipped or lost
by switching targets. The latest valid terminal state feeds the next selection.

## 5. Give the operator control

Inspector node `operator`. One start drives the loop. Show target, operation,
verification progress, stable deposits out of three, deferred reasons and
completion. Preserve the operator's camera and responsive controls. Pause
must inhibit new motion and retain the current load. Resume rechecks the
current scene, station, joints, tool mounts and inventory. Stop cancels pending
work without silently restarting or erasing deposited fruit.

Use browser tests for idle, checking, holding a detached fruit, resumed,
stopped and exhausted states. Cover a stale answer after cancellation and a
configuration change. A changed station or scene requires a new admission.
Check desktop and narrow viewport controls. Keep manual operation and the
existing guided harvest independently usable.

## Integration and acceptance

Use Flow Inspector for current results. The five stages and their basket
prerequisite own nineteen criteria.
The three integration criteria cover the whole journey. Inspect progress
from the repository root without triggering tests.

```sh
node tools/flow-inspector/flow-files/cli.cjs validate apps/asyra-fieldscope/flows
node tools/flow-inspector/flow-files/cli.cjs context apps/asyra-fieldscope/flows continuous-harvest station
```

At each handoff record the source, tested inputs, observed results, affected
regressions and first unresolved criterion. Resume at the first unmet
prerequisite. Keep unrelated accepted steps intact. Invalidate downstream
results when a dependency changes. A screenshot, commit or CI summary alone
cannot complete a criterion.

The selectors in the flow bind each obligation to a focused Vitest or
Playwright case. Write and execute the corresponding tests before accepting
each owner. Selection consumes inventory and reservations, motion consumes
the selected route, and the console subscribes to the active run. Cancellation
invalidates outstanding work. Use the current clearance, source partitions,
rig and camera owners. Retain the existing guided tests and the obstruction,
leaf, supported bend and coordinated cut regressions.
Run the owner tests, prerequisite handoff and affected regressions on the same
source. A completed node permits the next step without an extra operator
approval. Recheck affected evidence when the inputs or contract change.
Missing, stale, skipped or failed required evidence keeps the work open.

The flow-level `integration` checks require both routes through the ordinary UI.

1. Start once, see the basket progress from 0 to 1 to 2 to 3, verify three
   distinct source identities and corresponding plant removals, and inspect
   three retained fruit after withdrawal. The chassis stays fixed throughout.
   No reset, target selection or per-motion click occurs after start.
2. Replay an obstruction, recovery or deferral and a pause while loaded.
   Resume from the retained state, then verify a no-route ending reports
   the true count. No duplicate, phantom deposit, forced camera switch or
   uncontrolled continuation is allowed.
3. Start with an occupied basket. Verify a safe last landing or a refusal
   before cutting, the visible change request and the retained real load.

Retain the configuration, source revision, test results, per-fruit outcomes
and visible captures of the sequence, obstruction and final basket. Re-evaluate
`arm-bench`, `whole-robot` and `continuous-harvest` together. All applicable
required criteria, integrated behavior and scoped quality checks must pass
before stage closeout. Preserve historical evidence and record the reviewed
source and limitations. Later stages and remote operations require their own
scope.

## Station experiment review

The paired pose at (16.31, 0, 1.06) exposes 78 ripe, clear sources. Screening
the single-fruit tool angles found one simultaneous support and cut endpoint.
A full rehearsal of every candidate repeats expensive swept approaches before
this necessary condition is known. Stop that uninformative scan. The next
experiment exposes a read-only endpoint query on the same installed clearance
owner. It must restore the live pose, identify the contacting part and
obstacle where witnessed and never authorize motion. Use it to reject
impossible endpoints before testing complete paths. Check the nominal paired
station and in-lane offsets, bottom-up removal with real remnant stems,
alternate legal wrist and elbow solutions, then the swept approach,
extraction and checked delivery of survivors. Do not substitute a clear endpoint
for an admitted route. Preserve the original clearance, tool and plant models.

### Review of the entry and exit experiment

The next limiting step is a connected approach in the original planting.
Three adjacent sources in bay 3 at station (25.41, 0, 17.06) pass independent
endpoint screens. This is insufficient. At the two outside plants, the local
supported cut and withdrawal sweeps passed for alternate wrist pitches, but
direct staging from folded collided with the plants. In the middle, a straight
cutter retreat met the wrist or forearm against foliage, or the supporting arm.
A legal stance must keep the footprint inside the in-bay soil lane. Exclude
the 0.90 m end strips even where the plant distribution is favourable.

Keep station ownership and the ordered-triple test. In the experiment helpers
under the engine tests, search checked joint-space connections from the working
poses to free space. Use only bounded deterministic proposals. Re-evaluate
every promising connection with the original adaptive swept check and both
load states. A sampled direction is only a proposal. Check each source again
with previous tray positions and the actual terminal joints. If no connection
is found, preserve the best complete run, the measured rejection and the
unresolved degrees of freedom. Keep the basket reservation independent of
candidate count. No change to the installed reach, single-fruit flow, greenhouse
or required outcome follows from the screen.

### Connected trajectory review

The first bay 3 pose above was rejected by the idle right shoulder against
foliage. The next in-lane proposal is (25.43, 0, 17.02). Check the entire
installed robot there, including stationary arms. Use the joint-space search
to propose reusable approach and exit corridors. Solve endpoints against the
current source, never key a route by fruit identity. The two tools may occupy
a shared corridor at different times. Admit only full swept checks including
the actual attached and detached states. Check a loaded return independently
of the open-hand approach. The experiment extends the existing tray IK input
and clearance owner to accept a landing in tray coordinates and the already
occupied envelopes. The earlier source must remain absent after a cut.
Test all connections from the prior terminal pose, without a session reset,
before enabling an automatic mode in the operator workspace.

### Station handoff to inventory

The installed greenhouse test at (25.43, 0, 17.02) passed all three station
criteria. The rejected pose above witnessed arm 2 at the shoulder. The accepted
sequence in bay 3 used ripe sources 80/fruit-8, 81/fruit-6 and 82/fruit-8 on
row 11. The full identities and geometry are pinned in the station test. All
26, 40 and 46 consecutive segments passed the existing adaptive check.
The settled centres in tray millimetres were (23.64, 794.27, -120),
(23.90, 794.09, -40) and (-25.60, 795.86, 40). The final corridor stages the
cutter before the hand enters their shared volume and reverses that order
during extraction. These are tested proposals, with endpoints solved from the
live source. The operating loop must select and check its own route and
preserve the actual terminal state. The remaining owner is inventory.

### Inventory, selection and motion handoff

The four inventory, three selection and three motion checks admitted the
operator work. Previous fruit are removed by source triangle offset on the
affected instance. Remaining stems stay with the plant. A deposit increments
the count once, after the liner supports the released fruit. Rechecking the
reservation at the cut, release and resume protects a held load. Changing the
release pose by 10 mm is sufficient to reject it.

The ordinary pass orders the lowest exposed ripe targets on the aisle side
of forward plants. Swept checks caught a direct wrist approach against
foliage. A new approach to the same source passed with 20 preloaded fruit.
The 21-fruit preset exhausted the checked single-layer routes. The terminal measurements above record
the first experiment. The final controller resolves centre-line numerical
noise consistently in both browser and engine, with a new roll assertion.
All stages use their final contract references and must be re-evaluated
before acceptance.

### Operator review

The camera can inspect the planted source, arms, collision and tray while
the controller checks a route. A higher tray view clears the nearby wrist.
The map differentiates the initial load from settled deposits. The narrow
layout separates the fruit caption and navigation hint. The operator cases
check a stopped search after a scene change, a loaded pause, and a restricted
sector with a truthful partial outcome. The full run uses no per-pick input.
The original bench and whole-robot tests remain required.

## CI iteration - 12 December 2026

Reopen operator and motion acceptance after PR #420 run 48959660899.
The original desktop pass below remains historical evidence. In the hosted
browser a default five-second text expectation expired at edge one. The
three-fruit run did not finish in the remaining 653.5 seconds. On the local
software backend a displayed frame took about 2.1 seconds but advanced by at
most 80 ms. The prior hosted browser workload in PR #418 already took about
13 minutes and 15 seconds of its 15-minute suite guard.

1. Motion owns elapsed playback. Use the existing path sampler and consume
   checked intermediate endpoints at the observed frame time. Never advance
   past a phase or settlement boundary without publishing it. Do not charge
   planning, pause or recheck time to motion. Retain all transition checks.
   Add a controlled slow-frame case against the installed rig before editing
   the runtime. Verify work and observed poses.
2. Operator and integration tests wait for the actual recovery indication
   or a terminal outcome. Check stable counts after placement, independent
   of host speed. Recheck the six browser cases on the desktop and software
   backends with the original planting, tools and all existing assertions.
3. Isolate the continuous browser group on full FieldScope CI selections.
   Keep the original suite and new suite under separate 15-minute guards,
   one worker per runner. Use the current selection and merge actual same-run
   evidence. Fail on missing, incomplete, failed or foreign evidence. Retain
   the ordinary path for focused tests. Limit scheduling changes to the main
   workflow, the FieldScope browser runner and their formal tests.
4. Recheck Inspector motion, operator and integration, existing three-flow
   status, relevant workflow tests, types, build and lint. Re-record both
   runs and repeat source review and closeout before pushing to the same PR.

Review confirmed the two independent causes and the existing sampler and
group report owners. No new motion model, route shortcut, time extension,
producer exclusion, rendering substitute, new dependency or deployment.

## Initial desktop acceptance

On the default four-bay configuration one UI start verified, picked and
deposited all three commissioned sources. The original planting and tool
mounts were retained. The reference experiment required 112 swept edges.
The operational search solved its own endpoints and selected the same
order without fruit-specific routes. Timing below is from the uncut local
browser recording and is not a throughput guarantee.

| Original source | Cut completed | Release started | Depth in tray |
| --- | --- | --- | --- |
| `plant-3-11-left-80/fruit-8` | 00:30 | 00:37 | -120 mm |
| `plant-3-11-left-81/fruit-6` | 01:16 | 01:27 | -40 mm |
| `plant-3-11-left-82/fruit-8` | 02:15 | 02:27 | 40 mm |

| Verification | Accepted result |
| --- | --- |
| Basket | The indexed model remained inside the liner over 81 sampled release poses. Neighbour, rim and overflow challenges were rejected. |
| Station | All three connected paths passed on the installed assembly. A different pose hit the right shoulder. Incompatible research layouts failed admission. |
| Inventory | Only one stable release per source counted. Duplicate completion, held, settling, displaced and dropped states were rejected. Prior deposits remained visible and occupied. |
| Selection | Repeatable forward order, retry on the original source, no repeated deferrals, distinct blocked, insufficient and unverified outcomes. |
| Motion | Retained joints, mounted tools, support before cutting, actual extraction and controlled withdrawal. A changed neighbour and a newly occupied landing blocked motion. |
| Console | Desktop and narrow views, camera ownership, cancellation, changed scene and pause with a detached load all passed. |
| Integration | A continuous three-fruit pass, a one-fruit partial run, one final route and a pre-cut refusal with the 21-fruit preset passed. |

The reviewed browser recordings are 1440 by 834 pixels. The full run lasts
154.72 seconds and the last-space run lasts 49.12 seconds. Both retain the
outcome for at least five seconds. Local delivery includes both recordings
and a case-level report. The [formal browser cases](../../../../../../../apps/asyra-fieldscope/e2e/continuous-harvest.spec.ts)
and [flow](../../../../../../../apps/asyra-fieldscope/flows/continuous-harvest.flow.json)
keep reproducible checks in the repository.

Focused checks passed across 42 Vitest cases and 20 browser cases, including
the existing guided flow and manual operation. The Inspector evaluated all
42 required criteria across three flows. Browser routing, task context and
closeout tests passed. TypeScript, targeted lint, naming and the production
build passed. The build reported a large chunk and the audit retained
transitive dependency advisories with no direct finding.

## Acceptance results

After the first CI run exposed the display timing problem, the controlled
2.1-second frame failed on the old player. The corrected player advances
through three checked entry edges with three permission checks, stops at
support, transfers after the cut and counts a single stable settlement.
The six browser cases passed locally on software rendering in 7.6 minutes
before integration of the updated greenhouse driver from main. Full CI
selections give this group its own worker. Other matrix jobs wait for the
producer when selected. The FieldScope consumer checks the integration SHA,
run and attempt, the Playwright verdicts and all six current criteria before
merging the real report. Ordinary focused runs execute their selected tests.

On top of ac1281660, the 17 dependency and App build tasks passed. The
desktop run repeated all 20 browser cases. Eleven existing robot cases and
both planted cases used the preview build. The wrist loading fixture
requires the development server's original asset path. Its URL check
correctly distinguished that path from the fingerprinted preview asset.
It passed on the development server used by CI. All six P1 cases passed
on the production preview. The same checkout passed 44 focused Vitest cases
including the installation draw check, 9 browser group tests, 12 workflow
checks, 21 closeout and task-context tests and 20 naming checks.
Targeted lint and type checking passed. The build retained a large chunk
warning and the audit reported only transitive findings.

The three Inspector flows have 43 required passing criteria. P1 accounts
for 22, including the slow display case. The geometry and refusal results
above held. The new uncut preview recordings are 1440 by 834. The
three-pick recording lasts 156.80 seconds. In the 46.32-second single-layer
recording the tray gained one fruit at the last supported position. At
00:40 the operator saw the change request while the next fruit remained
attached. Both recordings retain the final state for at least six seconds.

| Source on the original planting | Cut completed | Release began | Stable depth |
| --- | --- | --- | --- |
| `plant-3-11-left-80/fruit-8` | 00:34 | 00:41 | -120 mm |
| `plant-3-11-left-81/fruit-6` | 01:20 | 01:30 | -40 mm |
| `plant-3-11-left-82/fruit-8` | 02:17 | 02:29 | 40 mm |

The recordings cover simulated handling with a fixed base. No measured
impact model, physical capacity, automatic crate replacement or motor
validation is implied. The [operator tests](../../../../../../../apps/asyra-fieldscope/e2e/continuous-harvest.spec.ts)
and [current Inspector criteria](../../../../../../../apps/asyra-fieldscope/flows/continuous-harvest.flow.json)
preserve the acceptance path. The local report includes both videos and
links from timestamps to the observed events.

## CI scheduling iteration - 12 December 2026

The second PR run (48964673472) completed the three-fruit case in 517.5
seconds and passed the first five cases. The final interrupted-run case
started with 117 seconds left in a 900-second suite. This is a distribution
failure. The app and its published motion, operator and integration evidence
remain unchanged.

Split the isolated browser group across two hosted runners using Playwright
case-level sharding with one worker per runner. Retain both 900-second
suite guards, job deadlines, the six real cases and all existing controls.
The scope selection stays with the current matrix. Require both artifacts
and verify matching source, run, attempt, shard identity and a disjoint
union of reports covering the current Inspector browser contract before
the workspace can succeed. Direct and related selections keep their normal
runner. Scope is restricted to the existing workflow, browser runner, their
tests, this decision and the resulting closeout.

Review the current failure and retain the original assertions. Prove the
two real lists partition the suite, exercise the handoff with actual local
Playwright results, reject missing, overlapping and foreign reports and run
the focused workflow, grouping, lint, naming and closeout checks. Verify
the product tree and Inspector evidence against the recorded source before
the new closeout. This supersedes the single hosted worker described above.

Local result. The real isolated Playwright lists contained three distinct
cases each. An initial local development-server reload during a test file
edit interrupted a run. Its report was excluded. The two complete launches
then passed in 2.5 and 1.4 minutes. The workspace verifier combined six
passes, zero failures, zero skips and zero flaky cases. Negative checks
rejected reversed or missing shards, duplicate cases, missing coverage,
foreign identities, errors and skipped results. The focused 9 runner and
12 workflow checks passed. All 43 Inspector criteria remain current.
The App, browser case sources, simulation and Inspector evidence match
ec83ea8040ad0c53e7481f79a38ba9a5fef9921a exactly, so both recorded runs
still show the reviewed product.

## Robot regression scheduling - 12 December 2026

Run 48967411919 passed both harvest workers with all six cases and
downloaded the matching evidence. The remaining workspace groups spent
284 seconds before entering the existing robot group. Only 615.8 seconds
remained for its 18 cases. Sixteen passed and two were interrupted at the
suite guard. The time was charged to unrelated setup and browser groups.

Isolate the existing robot group in the same full-selection matrix.
Use its authoritative file list and the existing single-worker runner,
900-second suite guard and 25-minute job limit. Do not change the cases,
App or Flow Inspector definitions. The workspace must verify each report's
origin, selection, exact file coverage and all required browser criteria.
Preserve ordinary and focused selections. Only the same workflow, runner,
tests, plan and closeout records are in scope.

Review found no failing product assertion in this run. Require negative
coverage for missing files and mismatched reports, run the real isolated
robot selection, combine the local evidence and rerun the affected workflow,
grouping, lint, naming, Inspector and closeout checks. A producer alone
does not complete the aggregate.

Local result. The workflow's actual workspace command selected the three
groups independently. The report verifier accepted all 18 existing robot
cases and both sets of three continuous cases. The combined result had
24 passes, zero skips, zero failures and zero flaky cases. The full file
set includes four language and layout cases in addition to the 20 operator
and robot cases in the product review. Ten browser runner checks and twelve
workflow checks passed. Scope, triggers, other browser groups, release
operations and all application sources remain unchanged by this correction.

## Operator review and stationary delivery

The console now identifies the fixed stance and the 20 and 21 single-layer
presets. The second preset exhausted the search while the projected boxes
covered at most 35.92 percent of the floor. No measurement here defines a
container capacity. The earlier recordings predate the label correction.

Retain the [controlled tray study](../../../../../../../apps/asyra-fieldscope/design/tray-study/README.md)
and the measured withdrawal fixture for reproduction. Use the current
greenhouse source, installed gripper, measured skin bounds and the existing
offline toolchain. Verify the two wall heights, loss and containment,
reconstructed bounds, controls, reporter outputs and scoped workflow checks.
The study is independent of the application and simulator runtime.

The [zone harvest plan](../../moving-harvest/plan.md) and its Inspector remain
open. This delivery covers only the three-fruit stationary operation,
single-layer path checks, wording corrections and the study. It makes no
claim about picking speed, live pile perception, walking between zones,
automatic exchange, pickup, hardware control or crop damage.

## Browser observation during blade withdrawal

Run 48987512599 saw blade withdrawal and then observed carry on a second
browser read before either pause click. The motion contract publishes each
boundary without a minimum dwell. Read the phase, fruit, source, stance,
inventory and recovery text together from the rendered console. Require
the exact boundary and reject unexpected terminal phases. Keep the real
pause and resume actions, retained load checks and uninterrupted three-pick
case. Verify all six cases and refresh the corresponding Inspector results.
Leave motion, time limits, retries and the other browser groups unchanged.

The focused browser run passed all six cases in 3.8 minutes with one
worker and no retries. Both pause cases observed the first source severed
at withdrawal, clicked Pause, confirmed the detached load and resumed.
The uninterrupted case matched all three source identities at blade staging
and withdrawal. Inspector revision 51 records the six results. After the
operator observations changed, all three integration cases passed against
those results in 3.1 minutes. Revision 52 confirms all 22 criteria.

## Closeout

Completed: 2026-12-12
Reviewed source: a317a244c8c4b7f47bcb4c153128e06173c384f3
Outcome: The installed left pair deposited three distinct tomatoes at one stance in the original greenhouse. The 20-fruit preset admitted one more deposit. The 21-fruit preset refused the next cut. See the acceptance results and operator review above.
Decision: Accept the stationary single-layer baseline. Preserve the loaded tray comparison as an offline experiment. The zone harvest plan remains open with four of 24 criteria passed. No fruit count defines physical capacity.
Exit criteria: All 22 stationary criteria and 21 existing robot and bench criteria passed. The bilingual console, browser checks, replay controls and mounted clearance fixture distinguish a blocked path from a physically full tray.
