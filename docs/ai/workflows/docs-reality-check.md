# /docs-reality-check Workflow

## Intent

Check documentation against current behavior. An audit is report-only
unless the request also authorizes a repair.

## Required Inputs

1. scope (framework/app/both)
2. code area to verify
3. mode (report-only by default, report+fix for an authorized correction)

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

## Execution

1. map claimed contracts to implementation
2. classify drift by severity
3. report the evidence, affected readers and owning source for each finding
4. only in report+fix mode, correct the authorized documents and verify
   links, examples and affected generated content. A documentation fix does
   not authorize a product change.

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
