# Rule: No Unrequested Compatibility Work

## Scope

Apply to every AI-assisted task, including code, tests, docs and workflows.

## Core Rule

Implement the current contract. Remove superseded behavior and unused
helpers, flags and routes within the authorized scope. Outside the exceptions
below, never add or retain branches, formats, defaults or outputs solely to
support older versions.

## Required Handling

- Keep declared compatibility or migration behavior with its existing
  dedicated owner. Follow the [deprecation lifecycle](deprecation-lifecycle.md)
  for public contracts and [load migration](load-validation-and-migration.md)
  for persisted data.
- Only an explicit request permits a workaround. Name and bound it in
  the owning contract.
- If removal crosses the task boundary, stop for direction. Do not bridge
  the gap with compatibility behavior.

## Review Checklist

Trace any retained path to its declared owner or requested exception.
Verify the current behavior and removal of obsolete paths in scope.
