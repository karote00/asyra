# /golden-path-enforcement Workflow

## Intent

Audit and enforce conformance with framework/app golden paths.

## Required Inputs

1. audit scope
2. relevant golden paths
3. allowed exceptions

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

- `docs/ai/framework/golden-paths/*`

## Execution

1. map implementation against golden paths
2. identify non-conforming points
3. apply targeted fixes in owner boundaries
4. re-check conformance and document exceptions

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
