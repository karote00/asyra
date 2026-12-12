# Continuous Yu-Nu harvest at one station

Proposed next goal, 2026-12-12. Implementation has not started. The FieldScope
harvester owner coordinates integration and stage closeout. Start with the
[installed robot](../../specs/harvest-robot.md#installed-robot) and preserve the
[single-fruit baseline](../completed/fixed-stance-harvest/plan.md).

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
[continuous-harvest flow](../../../../../../apps/asyra-fieldscope/flows/continuous-harvest.flow.json).
The original guided single-fruit mode remains available. Defer base travel,
bilateral scheduling, sensor inference, new crops, tool redesign, fleet logistics,
physical actuation and release operations. Keep the real planting, tools, arm
lengths and collision checks intact. No per-fruit route exceptions.

## Entry review

- The [field owner](../../../../../../apps/asyra-fieldscope/src/engine/harvester-field.ts)
  filters and orders candidate fruit. Ripe, visible metadata alone cannot authorize a cut.
- The [session](../../../../../../apps/asyra-fieldscope/src/domain/harvester-session.ts)
  has one active fruit. [Runtime selection](../../../../../../apps/asyra-fieldscope/src/runtime/bootstrap.ts)
  rejects a switch after a cut or while holding a fruit and replaces the previous
  split mesh. A completed deposit needs its own durable state within the run.
- The [rehearsal](../../../../../../apps/asyra-fieldscope/src/engine/harvester-rehearsal.ts)
  coordinates arms 0 and 1. The [clearance owner](../../../../../../apps/asyra-fieldscope/src/engine/harvester-clearance.ts)
  must see prior deposits and remaining plant geometry for the next route.
  The [console](../../../../../../apps/asyra-fieldscope/src/ui/harvester.tsx)
  currently offers restart after deposit. Restart cannot implement continuation.
- The unresolved condition is a feasible ordered triple. Start with the bounded
  geometry experiment below. Review the result and all handoffs before building
  production behavior. A candidate list or three separate initial-pose successes
  cannot establish sequential feasibility.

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

Use Flow Inspector for current results. Each of the five nodes owns three
criteria. The two integration criteria cover the whole journey. Inspect progress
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

The proposed automated criteria have
no observations or test selectors yet. Bind each to its real Vitest or
Playwright case as formal tests are authored, before implementing that behavior.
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

Retain the configuration, source revision, test results, per-fruit outcomes
and visible captures of the sequence, obstruction and final basket. Re-evaluate
`arm-bench`, `whole-robot` and `continuous-harvest` together. All applicable
required criteria, integrated behavior and scoped quality checks must pass
before stage closeout. Preserve historical evidence and record the reviewed
source and limitations. Later stages and remote operations require their own
scope.
