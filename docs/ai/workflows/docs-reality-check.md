# /docs-reality-check Workflow

## Intent

Audit implementation-vs-doc drift and resolve it.

## Required Inputs

1. scope (framework/app/both)
2. code area to verify
3. mode (report-only or report+fix)

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

## Execution

1. map claimed contracts to implementation
2. classify drift by severity
3. apply direct fixes if mode includes fixes
4. validate paths/contracts consistency

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
