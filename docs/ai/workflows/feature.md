# /feature Workflow

Define the new behavior, scope, acceptance criteria and owner. Follow
[owner routes](README.md#find-the-owner) and the [App index](../apps/README.md).

## Routing

Use [Framework API change](framework-api-change.md) for Framework API or
ownership changes and [App feature](app-feature.md) for App-only behavior.
For other additions continue here.

## Reference Docs

Registered Features need the [Feature System](../framework/packages/feature-system.md#authoring-a-feature)
and [transaction boundaries](../framework/rules/data-flow-and-transactions.md).
For identifiers follow [registry ownership](../framework/rules/naming-and-persisted-identities.md).
For layers follow [render registration](../framework/packages/render.md#layer-registration).

## Execution

Implement in small slices. Verify each changed contract and affected consumers,
sync docs in the same change and use the [shared handoff](README.md#shared-output-contract).
