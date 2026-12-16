# /app-feature Workflow

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

## Intent

Implement app-level feature behavior.

## Required Inputs

1. feature goal
2. behavior acceptance criteria
3. trigger/input path

## Reference Docs

Use the [App index](../apps/README.md) for the target workspace and its local
contracts. For shared behavior, SDK or tooling follow the
[owner routes](README.md#find-the-owner) and verify affected consumers.

## Execution

1. derive behavior from the product spec, inputs and accepted outcomes, then follow the applicable [Feature contracts](feature.md#reference-docs)
2. implement through app boundaries from app workflow
3. validate behavior via scoped checks
4. sync app docs that own the behavior contract

## Output

Use shared output contract in `docs/ai/workflows/README.md`.
