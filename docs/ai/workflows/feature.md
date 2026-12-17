# /feature Workflow

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

## Intent

Add new behavior/capability.

## Routing

- If framework-facing API/ownership changes are involved, prefer `/framework-api-change`.
- If app behavior only, prefer `/app-feature`.
- Otherwise use this workflow as generic feature entrypoint.

## Required Inputs

1. feature description
2. expected behavior and acceptance criteria
3. scope (framework/app/cross-cutting)

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

For registered Features use the [Feature System](../framework/packages/feature-system.md#authoring-a-feature)
and [transaction boundaries](../framework/rules/data-flow-and-transactions.md).
For identifier changes follow [registry ownership](../framework/rules/naming-and-persisted-identities.md).
For layers follow [render registration](../framework/packages/render.md#layer-registration).

## Execution

1. define behavior contract from references
2. define ownership boundaries from references
3. implement in thin slices
4. run scoped validation from reference workflows
5. sync docs in same change

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
