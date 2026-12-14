# Office Flow Inspector

The [Office architecture](../../../../tools/flow-inspector/inspectors/asyra-office-flow-inspector.data.cjs)
maps executable owners. The [rebuild flow](../../../../tools/flow-inspector/inspectors/office-rebuild/rebuild.flow.json)
tracks five technical checks and three independent owner decisions.

| Check | Current handoff | Focused verification |
| --- | --- | --- |
| Wall | Asset construction → preview session → spatial provider | Wall geometry, appearance reuse, shared host and runtime tests, then desktop and narrow wall review in `office.spec.ts`. |
| Scene | Constructed assets → prepared scene → camera and renderer | Near and distant structural openings, scene data and lifetime, held input, shared host, mouse, wheel and touch tests, then `scene.spec.ts`, `camera.spec.ts` and room inspection. |
| Source control | Local connection → loaded threads and exact turns | Run `scripts/verify-control.mjs` against its disposable source. Verify refusal, readback and sibling isolation. |
| Work review | Source snapshot → host projection, durable intent and shared feed | Host, lab and operations tests cover permission, stale revisions, recovery and coalesced reads. |
| Operator | Shared feed → launchers, review and history | Startup and queue tests plus all cases in `operations.spec.ts` with the [isolated lab](../../../../apps/asyra-office/README.md#local-work-queue). |

The host owns connection handling in `server/connection.ts` and `server/source.ts`.
`src/work/` owns the client contract and feed. The queue uses `src/ui/Operations.tsx`
and `src/ui/ReviewRun.tsx` and can operate when scene initialization fails.
Member management, ambient life, layout validation, document commits, layout
persistence and rewards remain proposals. A local interruption journal does
not implement layout persistence.

Use the [current evidence API](../../../../tools/flow-inspector/flow-files/README.md#write-current-evidence)
with the binding captured before each check. Verify source control before work
review and work review before the operator journey. Keep wall and scene visual
reviews and whole-product acceptance for explicit owner decisions.

## Accepted scope

The [current delivery](plans/office-rebuild-plan.md#local-delivery-checkpoint) covers the wall harness, furnished preview and local work queue. Additional furniture, characters and other planned product stages remain outside this decision. A change to the current implementation requires fresh evidence and any affected owner decisions.
