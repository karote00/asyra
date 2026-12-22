# Framework rules

Start with the decision that the change can affect. Follow the relevant
contract and its owning tests. Use the workflow index for execution order.

## Scope and corrections

- [Freeze scope and decide when the task is complete](bounded-task-scope-and-closure.md)
- [Reproduce a bug with a failing formal test](bugfix-test-first.md)
- [Locate the first wrong result and avoid patch fixes](no-patch-fixes.md)
- [Replan after repeated failures or a user time limit](task-iteration-replan.md)

## Runtime and composition

- [Combine capabilities, instances and gestures](composability-review.md)
- [Preserve data flow, transactions, cancellation and undo](data-flow-and-transactions.md)
- [Choose extension points](extension-patterns.md)
- [Respect package imports and public facades](import-boundaries.md)
- [Validate writes and load migrated data](load-validation-and-migration.md)
- [Choose names and preserve stored identities](naming-and-persisted-identities.md)

## Work and verification

- [Plan App subscriptions and update boundaries](app-optimization-and-maintainability.md)
- [Prove work counts, reuse and invalidation](computation-ownership-and-reuse.md)
- [Choose the test layer and execution environment](test-layering.md)
- [Split files and diagnose slow tests](file-and-test-maintainability.md)
- [Inspect visual results and precise geometry](visual-review-microscope.md)

## Evolution and delivery

- [Apply the current contract and bound compatibility](no-unrequested-compatibility.md)
- [Manage declared deprecations](deprecation-lifecycle.md)
- [Remove obsolete behavior before release](pre-release-legacy-removal.md)
- [Update generated artifacts at the source](generated-artifacts.md)
- [Choose development and release evidence by stage](release-update-guidance.md)
- [Resolve package version groups](release-version-topology.md)
