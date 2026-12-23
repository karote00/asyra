# /refactor Workflow

Identify the structural or performance goal, scope, current owners and behavior
to preserve. Follow [owner routes](README.md#find-the-owner) and the
[App index](../apps/README.md).

## Routing

- An [import audit](../framework/rules/import-boundaries.md) is read-only.
  Report affected imports, the public facade or allowed package owner,
  missing exports and any wider API need. Only an authorized repair may
  rewrite imports.
- For runtime ownership or architecture changes use [runtime refactor](runtime-refactor.md).
  For App-only behavior changes use [App feature](app-feature.md).

## Execution

For authorized changes, map boundaries and invariants before making small,
reversible edits. Run focused regressions for the owner and affected consumers.
Sync docs when contracts or ownership change. Use the
[shared handoff](README.md#shared-output-contract).
