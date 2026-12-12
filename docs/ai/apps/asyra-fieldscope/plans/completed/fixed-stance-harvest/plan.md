# Fixed-stance approach and coordinated harvest of one planted tomato

Retrospective stage record for the [installed four-legged harvester](../../../specs/harvest-robot.md#installed-robot).
The [original operating study](../../../../../../../apps/asyra-fieldscope/design/arm-study/PLAN.md)
retains the design, failures, reviewed equipment and acceptance cases.
The [earlier manual milestone](../greenhouse-manual-operation/plan.md)
established the obstruction case. The later successful route uses an admitted
stance and fruit. The obstructed source must still be rejected.

| Merged change | Accepted behavior | Evidence |
| --- | --- | --- |
| #386 - `d9068ed8b` | Pause the affected arm, seek another checked approach to the same target, show exhausted contact, move a leaf and observe release. | [Recovery](../../../../../../../apps/asyra-fieldscope/e2e/harvester-recovery.spec.ts) and [leaf release](../../../../../../../apps/asyra-fieldscope/e2e/harvester-leaf-release.spec.ts) |
| #396 - `78aee6091` | Support one planted tomato, bend the attached pedicel within the simulated limits, cut while supported, carry and settle the fruit in the basket. | [Bending](../../../../../../../apps/asyra-fieldscope/e2e/harvester-supported-bend.spec.ts) and [guided harvest](../../../../../../../apps/asyra-fieldscope/e2e/harvester-planted-harvest.spec.ts) |
| #418 - `40829adc9` | Overlap admitted same-side arm motion on approach and extraction. Preserve tool mounts, clearance, camera control and the deposited fruit. | [Coordinated motion criteria](../../../../../../../apps/asyra-fieldscope/flows/whole-robot.flow.json) and [mounted clearance tests](../../../../../../../apps/asyra-fieldscope/src/engine/__tests__/harvester-clearance.test.ts) |

## Closeout

Completed: 2026-12-12

Reviewed source: 10440e626bde84aee4304c5db68a34e29e360a62

Outcome: The Inspector evaluator returned `done` for `whole-robot` revision
113 (11 operation and 9 planted-harvest criteria) and `arm-bench` revision 28
(1 tool-exchange criterion). These are the stored results at review. The
<a href="https://github.com/karote00/asyra/actions/runs/48949898511" target="_blank" rel="noopener noreferrer">FieldScope production deployment</a>
served that revision. Operator verification completed the six guided steps
with Yu-Nu tomato 7 in the basket.

Decision: Accept the fixed-stance single-fruit simulation. Keep earlier
research separate. No physical force, fruit damage, loaded gait, autonomous
multi-fruit operation or physical controller acceptance is implied.

Exit criteria: A real planted source can be supported, severed, retained and
deposited with both wrist tools still mounted. Independent obstructed, recovery,
bend and release cases retain passing evidence. Future changes must evaluate
the current contract again. See the [next proposal](../../continuous-harvest/plan.md).
