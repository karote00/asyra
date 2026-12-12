# FieldScope plans

## Active

The product is the [installed four-legged, four-arm harvester](specs/harvest-robot.md#installed-robot).
Start from the [fixed-stance acceptance record](plans/completed/fixed-stance-harvest/plan.md)
and the current greenhouse. The [arm study](../../../../apps/asyra-fieldscope/design/arm-study/PLAN.md)
retains the component design, chronological experiments and single-fruit evidence.

The [stationary run](plans/completed/continuous-harvest/plan.md) is a regression baseline.
The [zone harvest review](plans/moving-harvest/plan.md) covers walking between
zones, harvesting at rest, cycle time, crop-specific placement checks and
recovery of dropped produce within arm reach.
Track these obligations in the [zone harvest flow](../../../../apps/asyra-fieldscope/flows/moving-harvest.flow.json).
Retain the [stationary flow](../../../../apps/asyra-fieldscope/flows/continuous-harvest.flow.json)
and the single-fruit checks. Their results cannot close the multi-zone run.

### Proposed sequence

| Stage | Observable outcome | Boundary |
| --- | --- | --- |
| P1 baseline | One stationary left pair selects, supports, cuts and deposits three distinct tomatoes, handling an obstructed alternative. | One fixed stance and a finite search on the tray floor. |
| P1 zone harvest (open) | Walk, settle, scan and harvest every comfortably reachable ripe fruit before advancing. Target at most ten seconds per fruit. | Apply the crop's observation rule. Monitor escapes at every height. Assess pickup from the stopped stance and require an empty replacement after a confirmed spill. |
| 2. Four-arm coordination | Left and right pairs harvest independently and overlap safe intervals. Shared conflicts serialize only affected actions. | Check the combined paths, loads and basket occupancy. |
| 3. Row coverage | Extend the two-zone handoff to a complete row with revisits and interrupted travel. | Verify missed areas, duplicate prevention, turning limits, balance and load retention across the whole row. |
| 4. Visual observation | Select fruit and cut sites from calibrated observations. Request another view or defer on insufficient evidence. | Keep simulator truth separate from the perception input. |
| 5. Crop and tool changes | Repeat a crop-specific cycle with a different tool set and verify attachment, travel and contact constraints. | Prove tomato and cucumber handling independently. |
| 6. Patrol and logistics | Track coverage, crate load, return, exchange and exact resumption, including hazard stops. | Verify the round through the operator UI and measure decision latency. |

The stationary presets only exercise a finite search. The 44 and 80 mm
containers are test examples. Neither depth nor a fruit count defines capacity.
P1 tests the observation policy with both crops. The cucumber harvesting
tool and end-to-end cucumber operation remain in stage 5.
Hardware control, crop damage calibration and manufacturing
are separate from simulator acceptance. Keep the [test-routing work](plans/test-routing.md)
on the engineering track, outside harvest milestones.

## Research archive

The [walking research plan](plans/harvest-robot/plan.md) and its
[engineering flow](plans/harvest-robot/inspector-flow.md) preserve the M and W
sequences, including the wheeled and six-leg studies. Their status labels refer
to those studies. Use their methods only after checking them against the
[installed robot](specs/harvest-robot.md#installed-robot). Historical stage
numbers do not determine the next product task.

## Completed

- [Stationary continuous harvest](plans/completed/continuous-harvest/plan.md) - DONE 2026-12-12. Three distinct deposits and a stop when the verified single-layer routes are exhausted. Zone harvest remains open.

- [Fixed-stance approach and coordinated single-fruit harvest](plans/completed/fixed-stance-harvest/plan.md) - recorded 2026-12-12 for PRs #386, #396 and #418. The commissioned pair deposits one planted tomato. The obstructed case remains a required rejection.

- [Manual harvester operation in the planted greenhouse](plans/completed/greenhouse-manual-operation/plan.md) - DONE 2026-12-01. The default tomato remains attached when the approach is obstructed. The later fixed-stance stage covers local approach recovery.

- [Harvest feasibility - M1](/docs/ai/apps/asyra-fieldscope/plans/completed/harvest-feasibility/plan.md) - DONE 2026-09-12. PR #191 established the assessment baseline. Later M stages belong to the research history.

- [Greenhouse workspace baseline](/docs/ai/apps/asyra-fieldscope/plans/completed/greenhouse-workspace/plan.md) - DONE 2026-09-09 (Asia/Taipei), retrospective closeout recorded 2026-09-11. PR #170 delivered the initial private 0.1.0 modeling workspace; its original baseline decision is retained.

- [Water and crop population](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md) - DONE 2026-09-11. PR #174 merged with all five checks passing; delivered water/crops, responsive scene updates, immediate editing/history, camera gestures and bilingual UI. See the [closeout decision](/docs/ai/apps/asyra-fieldscope/decisions/releases/unreleased.md).

- [Documentation and CI follow-up](/docs/ai/apps/asyra-fieldscope/plans/completed/documentation-and-ci/plan.md) - DONE 2026-09-12 (Asia/Taipei). PR #190 archives prior stages and fixes the documentation-only Changeset gate; its implementation head passed all five checks. PR review and merge remain pending.

## Completed follow-up stages in PR #174

These are completed stages of the archived water/crop plan, not separate active plans or additional release records.

| Completed work | Record |
| --- | --- |
| Water volume, cultivar population and occlusion | [Completion summary](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#completion-and-final-decision) |
| Cucumber development stages and surface detail | [Cucumber appearance](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#cucumber-appearance-follow-up) |
| Cucumber/tomato leaf textures | [Leaf surfaces](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#leaf-surface-correction) |
| Vertical maturity and delayed-harvest limit | [Maturity distribution](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#vertical-maturity-distribution), [farm-wide cap](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#farm-wide-delayed-harvest-cap) |
| Compact immediate editor and references | [Immediate property editing](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#compact-immediate-property-editing) |
| Continuous clips and editable crossbeam/clearance | [Tube sections](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#continuous-tube-sections), [crossbeam and clearance](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#editable-crossbeam-and-side-clearance) |
| Geometry reuse and fine-grained updates | [Work ownership](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#configuration-update-work-ownership), [dependency-scoped updates](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#dependency-scoped-scene-updates) |
| Focused-input Undo/Redo | [History regression](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#soil-history-interaction-regression) |
| First-person and mobile navigation | [Camera specification](/docs/ai/apps/asyra-fieldscope/specs/camera.md), [touch gestures](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#mobile-camera-gestures) |
| Traditional Chinese/English UI | [Bilingual interface](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#bilingual-interface) |
| CI dependency-test isolation | [CI validation](/docs/ai/apps/asyra-fieldscope/plans/completed/water-and-crops/plan.md#ci-projection-test-isolation) |

## Retrospective development stages

- [Cultivar realism and harvested-target preparation](/docs/ai/apps/asyra-fieldscope/plans/completed/crop-realism/plan.md) - DONE; a sub-stage of PR #174.
- [Responsive editing and scene ownership](/docs/ai/apps/asyra-fieldscope/plans/completed/responsive-workbench/plan.md) - DONE; a sub-stage of PR #174.
- [Navigation, mobile controls and localization](/docs/ai/apps/asyra-fieldscope/plans/completed/navigation-and-localization/plan.md) - DONE; a sub-stage of PR #174.
