# /framework-api-change Workflow

[Trace the caller](README.md#find-the-owner) through the
[public surface](../framework/API_SURFACES.md) and [package contract](../framework/packages/).
Identify the first unmet guarantee. If a supported path already works, use
it within scope. A missing caller binding alone does not justify a new API.

For a required change, define the target, contract delta, owner, affected
facade exports and [compatibility obligations](../framework/rules/no-unrequested-compatibility.md).
Follow [coding standards](../framework/CODING_STANDARDS.md). Make the smallest
authorized change, verify the contract and its consumers with scoped
[Framework checks](../framework/WORKFLOW.md) and sync the owning docs.

Use the [shared handoff](README.md#shared-output-contract) for this stage.
Follow [release guidance](../framework/rules/release-update-guidance.md)
for project releases.
