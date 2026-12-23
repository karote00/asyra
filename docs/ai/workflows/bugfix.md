# /bugfix Workflow

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

## Intent

Fix incorrect behavior with minimal safe change and prevent regression.

## Routing

- If bug is a docs/code contract mismatch, combine with `/docs-reality-check`.
- If bug exposes runtime ownership problem, combine with `/runtime-refactor` as needed.
- If bug is geometry/clipping related, combine with `/geometry-clipping-bugfix`.

## Required Inputs

1. bug statement
2. reproduction steps
3. expected behavior
4. scope (framework/app/cross-cutting)

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

- hard test-first rule: `docs/ai/framework/rules/bugfix-test-first.md`

## Execution

1. reproduce and capture the initial state and failing sequence
2. derive expected behavior and preserved behavior from the owning contract
3. check whether existing formal tests detect this failure for the right reason
4. if coverage is insufficient, add or strengthen the permanent regression
   and confirm the expected failure before editing production code
5. apply minimal fix at correct owner boundary
6. validate reproduction is fixed and adjacent behavior is stable
7. sync docs if behavior contract changed

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
