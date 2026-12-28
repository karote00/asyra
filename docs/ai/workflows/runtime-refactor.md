# /runtime-refactor Workflow

Follow the [owner route](README.md#find-the-owner) and [refactor](refactor.md)
for the target runtime area. Compare current and intended ownership using
[architecture](../framework/ARCHITECTURE.md), [design principles](../framework/design-principles/),
[runtime matrices](../framework/RUNTIME_MATRICES.md) and the
[Framework workflow](../framework/WORKFLOW.md).

Trace one operation across the changed boundary. For example, a preview and
its cancellation can leave the final value unchanged. If the reader needs
both updates, verify their order at the reader. Follow the declared cancellation
policy. For repeated work check [counts and invalidation](../framework/rules/computation-ownership-and-reuse.md)
across the call chain so moving work cannot hide its cost.

Preserve invariants in each small step. Apply the [compatibility rule](../framework/rules/no-unrequested-compatibility.md)
to declared compatibility, migration and explicitly requested workarounds.
Sync runtime ownership docs and use the [shared handoff](README.md#shared-output-contract).
