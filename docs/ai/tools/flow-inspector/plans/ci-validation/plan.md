# CI and Flow Inspector validation parity

Owner: Flow Inspector and repository CI. The [current Flow](validation.flow.json)
owns acceptance. The [owner repair plan](../flow-inspector-owner-repair-plan.md)
continues to own outstanding product evidence.

## Verify the same integrated change

A successful PR should cover the same ordinary change checks as its squash
on main. Other owners can work concurrently without accepting a stale result.
Scope includes the CI classifier, collector, aggregate, workflow wiring,
read-only run comparison, tests and their documentation. Do not modify
consumer behavior, branch protections, package versions, deployment,
historical evidence or product acceptance. No automatic retries or merge.

### Selection

Use the actual integration tree against the PR base or the push predecessor.
Preserve candidate identity for producer admission. Both parser detection and
classification must consume the same path semantics including deletions and
integration-only changes. Reuse the existing dependency graph, workspace
matrix, browser, profile, shared, artifact and control-plane contracts.
Unclassified impact retains its existing gate. Compare selection independently
of transient run metadata. Explicit full runs and scheduled regressions are
separate coverage, never an exemption for ordinary work.

### Inheritance

Evaluate current required criteria and dependency closures using the existing
checkout and evaluator. Resolve prior inputs against the same diff and share
unchanged fingerprints within one assessment. Allow a separate delivery
decision only for incremental changes with a pre-existing, unchanged owner
assignment, unchanged Flow document, complete inputs and identical unresolved
missing or stale evidence. Directly edited specifications, implementations,
checks, changed acceptance, new gaps, current failures and unknowns block.
A broad directory match still schedules validation. Preserve raw blockers,
task and criterion identities. Strict inspection, daily, weekly, full and
release runs never grant acceptance for deferred work.

### Gate and diagnostics

Publish the decision with its source and exact scope. Require matching
evidence in the aggregate and preserve every producer and rerun check.
Compare main with the associated successful PR using read-only Actions data.
Record the tree, base, selected operations, owners, outcomes and execution
environment. Distinguish changed inputs, selection drift, a repeat execution
difference, broader scheduled checks and insufficient comparison data.
No prior result can replace a current test. A scope mismatch for the same
ordinary change blocks. Missing historical information stays explicit.
Do not grant write permissions, run downloaded code or expose secrets.

### Replay and review

Use permanent, offline fixtures for the observed Actions runs. Check the PR
and push of 419 (omitted control-plane test), 365 (same browser case timed
out) and 432 (successful push with failing daily and weekly runs). Test
source and environment changes, forged evidence, missing results, assignment
changes, related consumers, scheduled strictness and work counts. Include a
real Git integration and squash pair. Test the CLI handoff and the final
aggregate independently of the history classifier. Use focused node tests,
naming, lint, document admission, dependency audit and the actual PR checks.
A green change cannot certify a scheduled suite or establish hardware timing.
Keep the PR open for human review.

### Design review

The existing event head diff can miss a merge resolution. Change the path
owner before scheduling. A task name alone cannot identify a safe deferral.
Use the exact base path and Flow ID plus current and prior criterion outcomes.
Raw status strings alone cannot authorize delivery. Bind the scope receipt
to the producing job. Job names alone cannot identify an identical test.
Compare selected operations and retain uncertainty on missing evidence.
Unknown input, producer failure or a lost pass must not become a skip.
