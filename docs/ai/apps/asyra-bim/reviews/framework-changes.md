# BIM branch Framework changes for owner review

## Scope

Review date: 2026-12-08. Compare main
81be48603bf85b158dddb890b482c1e2dfbf7d38 with BIM
b0e23308864545df215269fd15007ec73d525c63. Four commits affect 20 package files:
11 implementation/contract files and 9 test files, with 1,643 additions and
158 deletions. Preset is included despite being optional. This is source/evidence
review, not a new benchmark or approval. No package file is changed by this task.

Earlier successful Apps do not establish coverage of every spatial-provider
path. Conversely, a BIM failure or a passing new test does not establish that
a Framework change was necessary. Existing App routing must be examined first.

## Inventory and preliminary assessment

| Change / commit | Existing evidence | Assessment / unresolved necessity |
| --- | --- | --- |
| Render forwards and validates resolution / bcc1db174 | render-engine-adapter.test.ts exercises propagation and invalid values; renderer.ts previously omitted the received option. | Concrete parameter-loss defect in this route. Strongest necessary-fix candidate; visual quality is separate proof. |
| Core adds subscribeToAppliedSceneChanges / 6832754c7 | app-runtime-facade.test.ts and runtime-reset integration cover owner/lifetime isolation. | New facade, not proof of missing capability. Compare existing data-channel/applied-event routes and timing before retaining it. |
| Custom Render layers gain subscribe and teardown / 6832754c7 | state-driven-layers.test.ts covers invalidation and retirement. | Scheduling extension. State-driven output is required, but this particular API needs comparison with existing projection subscriptions. |
| SpatialLayer gains keyed updateMeshes, removals and coalesced invalidation / 6832754c7 | spatial-layer.test.ts covers retained identity, changed-record work, order and admission. | Incremental API/performance change. Check whether the App could already use an existing lower-level incremental path. Full submission remains supported. |
| ThreeEngine retains hierarchy/matrices and separates dirty dependencies / 6832754c7 | spatial-query.test.ts covers repeated queries, matrices, hierarchy/order and camera work. | Source shows repeated full synchronization in the old query path. Check necessity and preservation against actual provider consumers. |
| Shared geometry by immutable shape identity and counted release / 6832754c7 | spatial-engine.test.ts covers shared resources, final-owner release, shape changes and lifetime isolation. | Optimization, not automatically a correctness fix. Review sharing assumptions and measured allocation savings. |
| Opaque mesh batching in partitions of 128 / 6832754c7 | spatial-engine.test.ts covers submissions, instance work, picking, visibility/material and disposal. | Large policy addition. Review workload evidence, material-order assumptions and structural rebuild cost. Synthetic success does not justify the threshold universally. |
| Graphics retires painted paths before later operations / 6832754c7 | spatial-graphics.test.ts covers repeated fill/stroke commands. | Potential command-semantics correction. Compare the graphics contract and 2D provider before attributing necessity to BIM overlays. |
| Explicit camera up and orbit without polar limits / 820405bd8 | spatial-camera/layer/engine tests cover orientation, validation and application. | Requested feature extension, not evidence that bounded upright orbit was defective. Preserve explicitly limited orbit. |
| Default logarithmicDepthBuffer / 305a5d00b | BIM visual reports concern scale/depth; this commit adds no isolated package regression for the flag. | Global provider policy with weak isolated proof. Compare near/far policy, coplanar geometry and GPU behavior separately; do not assume all flicker has this cause. |

graphics.ts also adds a release callback for shared geometry. transmission-capture.ts
respects matrix-world ownership flags; this is coupled to retained synchronization.
The camera contract spans spatial-contract.ts, spatial-layer.ts, camera-controls.ts
and render-engine/src/spatial.ts.

## Exact file inventory

Implementation/contracts:

- packages/core/src/core.ts
- packages/preset/src/spatial/camera-controls.ts
- packages/preset/src/spatial/graphics.ts
- packages/preset/src/spatial/spatial-contract.ts
- packages/preset/src/spatial/spatial-layer.ts
- packages/preset/src/spatial/three-engine.ts
- packages/preset/src/spatial/transmission-capture.ts
- packages/render-engine/src/spatial.ts
- packages/render/src/render.ts
- packages/render/src/renderer.ts
- packages/render/src/types/render-layer.ts

Tests:

- packages/core/src/__tests__/app-runtime-facade.test.ts
- packages/core/src/__tests__/core-runtime-reset.integration.test.ts
- packages/preset/src/__tests__/spatial-camera.test.ts
- packages/preset/src/__tests__/spatial-engine.test.ts
- packages/preset/src/__tests__/spatial-graphics.test.ts
- packages/preset/src/__tests__/spatial-layer.test.ts
- packages/preset/src/__tests__/spatial-query.test.ts
- packages/render/src/__tests__/render-engine-adapter.test.ts
- packages/render/src/__tests__/state-driven-layers.test.ts

## Review order

Compare the Core/Render/SpatialLayer additions with existing App routes first.
Then isolate provider synchronization and batching. Evaluate global depth policy
separately from model/camera policy. Keep resolution propagation and free-orbit
requirements separate from optimization claims. No rollback, package mutation,
or new Framework experiment is performed here; those require a later decision.
