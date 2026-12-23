# /refactor Workflow

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

## Intent

Improve structure/maintainability/performance while preserving intended behavior.

## Routing

An import audit alone is read-only. Report the affected imports, the public
facade or allowed package owner, and any missing export. Only an authorized
repair may rewrite imports. Preserve behavior and report any need for a
wider API change. See [import boundaries](../framework/rules/import-boundaries.md).

- If runtime ownership/architecture shifts significantly, consider `/runtime-refactor`.
- If only app feature behavior changes, prefer `/app-feature`.

## Required Inputs

1. refactor goal
2. behavior invariants to preserve
3. scope (framework/app/cross-cutting)

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

## Execution

For an authorized refactor only, follow these steps.

1. define preserved contracts/invariants from references
2. map current ownership and boundaries from references
3. apply thin, reversible slices
4. run scoped regression validation from reference workflows
5. sync docs if contracts or ownership changed

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
