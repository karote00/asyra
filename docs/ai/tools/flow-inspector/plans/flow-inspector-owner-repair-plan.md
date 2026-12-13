# Flow Inspector repair plan by owner

## Scope and handoff

Deferred on 2026-12-12. The Flow Inspector maintainer owns whole-plan
closeout. Each task belongs to the project named in its heading. Select only
the assigned task when that project next changes. The owner can work from
this file and the linked repository sources without a local audit archive.

Use the exact task heading and this plan path for a
[plan-task handoff](../../../workflows/task-context.md) on a base containing
the plan. Include the current source revision, selected Flow and step IDs,
prerequisites and the behavior to preserve. Read the current specification,
the Flow definition, its direct consumers and the owner's formal tests.
Resolve changed paths against the current checkout before editing.

The audit found 427 stale results, 28 missing results and five unsubmitted
manual decisions across 19 Flows. Seven stale results were failures. These
counts describe the initial review only. The [Flow document contract](../FLOW_DOCUMENT.md)
and the current project snapshots determine acceptance.

The [initial CI handoff](../CORE_PROOF.md#initial-handoff-of-unverified-work)
keeps these tasks open. Its CI result authorizes no product acceptance.
The three replacement Responses selectors ran on the handoff source. Recheck
their bindings when working on Task 3. Keep each linked Flow ID and path with
its owning task until that work is verified.

For each task, trace the affected inputs through its owner and handoffs to the
output. Check the listed questions against current implementation and product
intent. Keep undecided requirements open. If the behavior is retired, confirm
the owner decision and retire its references and dedicated checks together.
For a defect, demonstrate the failure in a formal test before repairing the
owner. Keep the Flow, direct tests and producer selection aligned.

Verify on the same checkout with the relevant formal producer and current
manual decisions. Check that an edited input invalidates old acceptance and
that CI selects the affected Flow. Read required prerequisites, downstream
steps and integration again. Report the selected task, exact checks, results,
unverified criteria and remaining owner decisions in its PR. Never re-sign
old observations or use test discovery as passing evidence. A blocked task
stays open. A task PR cannot close another owner's work.

## Task 1 - Design knowledge evaluation

**Owner** Asyra Design knowledge evaluation. Inspect [design-knowledge-evaluation](../../../../../apps/asyra-design/test-data/knowledge-evaluation/flow/design-knowledge-evaluation.flow.json)
and the [knowledge plan](../../../knowledge/plans/composable-domain-knowledge-v1-plan.md).
The following 14 steps each have an automated `integration` criterion without
an exact selector. Confirm the producer for each handoff.

| Handoff                   | Step IDs                                                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Prepare and apply changes | `prepare-and-apply-property-batch`, `prepare-and-apply-scene-mutation`, `coordinate-canonical-owner-preparations`                               |
| Derive and record         | `derive-local-computed-projection`, `record-and-deliver-transaction-batch`                                                                      |
| Deliver and persist       | `prepare-document-publication`, `publish-shared-publication`, `transport-publication-bytes`, `apply-remote-publication`, `persist-local-commit` |
| Project and evaluate      | `project-render-state`, `prepare-one-composition-request`, `assess-recorded-changes`, `capture-recorded-document`                               |

Map each requirement to a current exact runner case or a supported producer
whose identity and output can be checked. Prove that omitted or failed cases
block acceptance. Revisit the four publication and transport `contract-review`
decisions and `integration/whole-flow` after the automated results are current.

## Task 2 - Sim process integration

**Owner** Asyra Sim process cases. Read [sim-process-cases](../../../apps/asyra-sim/plans/process-cases/process-cases.flow.json) and the
[process specification](../../../apps/asyra-sim/specs/process-cases-v1.md).
Check the existing `etching-workbench.spec.ts`, `lithography-workbench.spec.ts`
and `process-transfer.spec.ts` under `apps/asyra-sim/e2e/__tests__/`.

Decide how to produce `integration/integrated-evidence` for both standalone
journeys and their linked mask transfer on one build. Preserve export, reopen
and replay. Show that a missing journey or mixed builds cannot pass. Keep
`integration/product-acceptance` as a separate human decision. The old
`process-integration.spec.ts` selector has been removed.

For the `compose` step of `asyra-sim-r0-flow-inspector.data.cjs`, verify
whether local `APP_URL` configuration is still required. Keep `apps/asyra-sim/.env`
private and distinguish local setup from a tracked proof input.

## Task 3 - Design conversation and provider handoffs

**Owner** Asyra Design conversation. Review [conversation](../../../../../apps/asyra-design/test-data/conversation-verification/flow/conversation.flow.json) and
[on-demand-design-contracts](../../../apps/asyra-design/plans/on-demand-design-contracts/handoff.flow.json) against the current provider and conversation
specifications. Run the three `instructions` cases `responses-success`,
`responses-restricted` and `responses-partial` from
`apps/asyra-design/server/__tests__/conversation-production-handoff.integration.test.ts`.
Check canonical changes, correction and reuse across turns, restricted actions
and partial results. Renew downstream and manual decisions using the current
producer. Review the ten on-demand handoffs against the available tools and
the namespace decision in Task 4.

## Task 4 - Framework Responses adapter

**Owner** Framework Responses adapter. Compare the `observation` objective in
[openai-responses-adapter](../../../framework/plans/openai-responses-adapter/responses-adapter.flow.json) with the
[adapter specification](../../../framework/specs/openai-responses-adapter.md).
Determine whether the three entries refer to Design alone. Account for the
two Knowledge entries and client search separately. Verify discovery, advertised
capabilities, authorized execution and terminal delivery. Clarify the scope in
the Flow and tests after confirming the contract with the Design consumer.

## Task 5 - Framework AI runtime

**Owner** AI Agent Runtime. Compare the [public package contract](../../../framework/packages/ai-agent-runtime.md),
[ai-agent-runtime-ownership-transfer](../../../framework/plans/ai-agent-runtime-ownership-transfer/ownership-transfer.flow.json) and the retained
`ai-agent-runtime-flow-inspector.data.cjs` diagram. Decide which plan-oriented
steps are historical and which require current action-batch semantics.
Check server-prepared batches, resolution, permissions, confirmation,
transaction settlement, result delivery and cleanup. Verify the runtime Vitest
configuration selects the Flow. Keep historical material separate from current
acceptance and preserve the App's execution and settlement responsibilities.

## Task 6 - BIM modeling

**Owner** Asyra BIM. Start with [modeling](../../../apps/asyra-bim/plans/building-and-bridge-modeling/modeling.flow.json) and the
[modeling specification](../../../apps/asyra-bim/specs/modeling.md).
Reproduce the six previously failed criteria on the assigned source.

- `commands/property-source-read`
- `renderer/verified`, `renderer/multi-drag`, `renderer/area-drag`
- `visual/verified` and `depth/verified`

Check canonical property reads, initialization, both drag workloads, visual
precision and depth inspection using each declared oracle. Preserve the
performance requirements and record the actual environment. Obtain the
separate `integration/semantic-authoring` decision after those checks.

## Task 7 - Office scene and future modules

**Owner** Asyra Office. Reproduce the prior `scene/technical` failure in
[rebuild](../../../../../tools/flow-inspector/inspectors/office-rebuild/rebuild.flow.json) against the [current implementation scope](../../../apps/asyra-office/implementation.md).
Check construction, lifetime, interactions and the browser journey. Keep
`wall/visual`, `scene/visual` and `integration/product` open for explicit review.

Classify each proposed `apps/asyra-office/src/` boundary in
`asyra-office-flow-inspector.data.cjs` against actual ownership.

| Step              | Proposed directory | Step            | Proposed directory |
| ----------------- | ------------------ | --------------- | ------------------ |
| `admit-source`    | `connections/`     | `project-agent` | `work/`            |
| `membership`      | `membership/`      | `life`          | `life/`            |
| `validate-layout` | `layout/`          | `commit-layout` | `document/`        |
| `retain-layout`   | `persistence/`     | `reward`        | `progression/`     |

Separate future design from executable boundaries. Only include a capability
in current acceptance when its implementation and tests exist. Creating
the eight modules is outside this repair task.

## Task 8 - Flow Inspector presentation

**Owner** Flow Inspector presentation. Compare [react-presentation-migration](react-presentation-migration/presentation.flow.json)
with the [migration record](completed/react-presentation-migration-plan.md).
Decide whether the design still needs acceptance or has been superseded.
If active, verify the `architecture`, `workspace`, `services` and `delivery`
steps and obtain the separate `integration/integrated` review. The earlier
local validation recorded in the plan supplies no manual decision.

## Task 9 - Preset composition and spatial contracts

**Owner** Framework Preset. Verify how the actual documentation renderer
resolves the [composition headings](../../../framework/plans/completed/extendable-preset-plan.md)
referenced by `extendable-preset-flow-inspector.data.cjs`.

- `#asyra-core-composition-coordinator`
- `#asyra-scene-tree-component-relation-owner`
- `#asyra-props-manager-property-relation-owner`
- `#asyra-utils-shared-registration-graph`

Check package punctuation against the rendered destination before changing
anchors. Preserve the heading meaning and cover the resolution in the owning
contract test. For [preset-3d-foundation](../../../framework/plans/preset-3d-foundation/preset-3d-foundation.flow.json), validate the current shared spatial
inputs and the direct Office, Sim and Fieldscope handoffs in the selected scope.

## Task 10 - Deployment and release boundaries

**Owner** Deployment and release tooling. Inspect `validate-vercel-runtime` in
`node-24-runtime-upgrade-flow-inspector.data.cjs`. Determine whether a deployment
still consumes a root `vercel.json`. Confirm the live configuration owner or
retire that step after an explicit scope decision. The audit found no tracked
file at that path.

For [release-update-guidance](../../../../../tools/flow-inspector/inspectors/release-update-guidance.flow.json), verify each affected publication boundary and
the distinction between source configuration and generated evidence. Review
these six paths with the corresponding release owners.

- `create-asyra-design-app-release-flow-inspector.data.cjs` references
  `tmp/create-app-release-evidence` and its `generated-app`, `screenshots`
  and `public-smoke` outputs.
- `framework-package-release-flow-inspector.data.cjs` references
  `tmp/framework-release-evidence` and `tmp/framework-release-artifacts`.

Verify that each applicable producer creates its own current output and that
missing required output blocks that release check. Preserve generated paths
as runtime outputs. Publishing and deployment require separate authorization.

## Task 11 - Design application review

**Owner** Asyra Design interactions. Revisit [app-review-ten-findings](../../../../../apps/asyra-design/test-data/app-review-ten-findings/app-review-ten-findings.flow.json) using
the current selection, hierarchy, hover, interaction and tooling owners.
Repeat the R1–R10 review, verify changed behavior with focused regressions
and renew the six manual criteria, including integration.

## Task 12 - Fieldscope

**Owner** Asyra Fieldscope. Review [arm-bench](../../../../../apps/asyra-fieldscope/flows/arm-bench.flow.json) and [whole-robot](../../../../../apps/asyra-fieldscope/flows/whole-robot.flow.json) with the
project's `apps/asyra-fieldscope/flow-inspector.config.json`. Verify the wrist
tool exchange, rig, greenhouse driver and harvesting behavior. Check current
results and dependent decisions for each Flow separately.

## Task 13 - SDK consumers

**Owner** SDK delivery. Select the affected consumer from [delivery](../../../sdk/plans/app-delivery/delivery.flow.json),
[canvas](../../../sdk/plans/canvas/canvas.flow.json) and [whiteboard](../../../sdk/plans/whiteboard/whiteboard.flow.json). Use current local candidate packages and the
declared consumer journey. Verify the build, packed entry points, embedding
behavior and relevant human checks. Keep the Whiteboard App proof in Task 14
separate from SDK package acceptance.

## Task 14 - Whiteboard App

**Owner** Asyra Whiteboard App. Verify [whiteboard-sdk](../../../../../tools/flow-inspector/inspectors/whiteboard-sdk/flows/whiteboard-sdk.flow.json) against the
[App contract](../../../apps/asyra-whiteboard/PRODUCT.md). Exercise initialization,
input, rendering and the affected recovery and camera journeys. Check that
architecture-only owner changes select the Flow and renew its App decisions.

## Task 15 - Domain knowledge

**Owner** Domain knowledge. Inspect [domain-knowledge-v1](../../../../../tools/flow-inspector/flow-files/domain-knowledge-v1/domain-knowledge-v1.flow.json) against the
[knowledge plan](../../../knowledge/plans/composable-domain-knowledge-v1-plan.md).
Verify content on the current source and supply the missing `delivery/verified`
and `integration/integrated` evidence. Check the consumer handoff in Task 1
when the same content changes.

## Verification and closeout

Static Inspector filenames above are relative to
`tools/flow-inspector/inspectors/`. For a read-only assessment from the
repository root, pass a linked Flow file as the final argument to the example
below. The reader evaluates every Flow in that project directory.

```sh
node -e '
const path = require("node:path")
const {openProject, gateSummary} = require("./tools/flow-inspector/flow-files/api.cjs")
const snapshot = openProject(path.dirname(process.argv[1])).snapshot()
for (const flow of snapshot.evaluation.flows) {
  for (const node of [...flow.nodes, flow.integration]) {
    for (const item of node.criteria.filter(c => !c.satisfied)) {
      console.log(flow.id, node.id, item.id, item.status)
    }
  }
}
const gate = gateSummary(snapshot)
console.log(gate.flows)
process.exitCode = gate.exitCode
' docs/ai/apps/asyra-sim/plans/process-cases/process-cases.flow.json
```

A nonzero exit signals outstanding work. Resolve the selected task against
its current criteria and leave unrelated or blocked items visible. The Flow
Inspector maintainer reviews remaining tasks, owner decisions, integrated
evidence and preserved behavior on the current source before whole-plan
closeout. Stroke Engine remains deferred outside this plan.
