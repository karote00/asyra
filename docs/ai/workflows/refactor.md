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

Compare the same action before and after the proposed change. Identify
the guarantees each step protects. Remove superseded paths within scope
under the [compatibility rule](../framework/rules/no-unrequested-compatibility.md).
An old test may reveal a required effect. Prove that effect independently
before replacing a check tied to the implementation.

Make small reversible edits when authorized. Test the owner and affected
consumers. Sync changed contracts and ownership in docs. Use the
[shared handoff](README.md#shared-output-contract).
