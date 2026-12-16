# /docs Workflow

## Intent

Create or update documentation contracts.

## Routing

- If implementation drift exists, prefer `/docs-reality-check`.
- If docs are coupled with behavior/API change, run this workflow in same change.

## Required Inputs

1. documentation task
2. scope (framework, SDK, app, or a combination)
3. target audience

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

## Execution

1. identify contract type to update (API/behavior/ownership/requirements)
2. update only source-of-truth docs that own the contract
3. remove contradictions and stale references
4. validate paths and cross-doc consistency

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
