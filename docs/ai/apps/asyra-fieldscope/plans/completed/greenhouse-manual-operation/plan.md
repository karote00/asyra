# Manual harvester operation in the planted greenhouse

Completed on 2026-12-01 (Asia/Taipei) for PR #378. The accepted implementation commit is `ab6e8b0928c90afc44bc81b28cd1d4ce410395d4`. Its <a href="https://github.com/karote00/asyra/actions/runs/46463096471" target="_blank" rel="noopener noreferrer">CI run</a> passed.

## What the operator can verify

- The four-legged harvester walks along the soil lane inside the planted bay. Opening the controls retains the greenhouse canvas, crops and camera navigation. The operator can move individual leg and arm joints and operate the wrist-mounted gripper and shears.
- At the default tomato, the approach is obstructed. The robot holds its last accepted pose and the fruit stays attached through attempted grasp and cut commands. The eight browser criteria in the [whole-robot Flow Inspector](../../../../../../../apps/asyra-fieldscope/flows/whole-robot.flow.json) passed. See the [blocked approach in the greenhouse](../../../../../../../apps/asyra-fieldscope/design/arm-study/screenshots/blocked-harvest.png).
- In the [controlled rig tests](../../../../../../../apps/asyra-fieldscope/src/engine/__tests__/harvester-clearance.test.ts), the gripper supports a fruit with 100 mm between its center and the cut site. The shears cut it, the arm transfers it over the basket and a four-degree elbow lift lets the fingers open clear of the rim. The gripper stays mounted. A separate short-stem fixture rejects the cutter when the gripper occupies its path.

## Decision and remaining work

The owner accepted the blocked approach as the expected outcome for this [manual-operation milestone](../../../../../../../apps/asyra-fieldscope/design/arm-study/PLAN.md#deliver-manual-operation-with-blocked-motion). Harvesting the default planted fruit remains open. Local avoidance and plant-contact classification belong to [the remaining W3 work](../../harvest-robot/plan.md#active-operating-runtime-sequence). Physical motor control and hardware validation remain future work.
