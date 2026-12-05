# Rule: File and Test Maintainability

## Scope

This rule applies across Framework, Apps, SDKs, tools, scripts and their tests.
Apply it within the authorized task; it does not initiate unrelated cleanup.

## Keep Files and Cases Manageable

Split oversized implementation and test files when their size or mixed
responsibilities make ownership, review, diagnosis or focused execution hard.
Use coherent owners, behavior contracts and scenario families as boundaries,
not an arbitrary line quota or mechanical one-function-per-file rule.

Isolate expensive geometry, visual, integration or performance scenarios so
they can run independently and report useful progress. Preserve the meaningful
end-to-end case where the handoff itself is the contract. Share preparation only
when its lifetime and isolation are valid; avoid repeated expensive setup or
hidden shared mutable state. Splitting must not silently multiply a scenario's
budget, reduce required samples or omit assertions.

## Judge the Test Before Changing It

For a slow, flaky or timed-out test, establish the following before choosing a fix:

- **Purpose and necessity:** What current user-visible, architectural, security
  or regression requirement does it protect? Is this evidence necessary, or is
  it obsolete, redundant, unrelated to the requirement or merely mirroring code?
- **Correct standard:** Does the oracle match the current authoritative contract?
  Distinguish a real product deadline from a test-runner hang guard, fixture
  preparation, unrelated work or an accidental framework default.
- **Environment:** Local and CI machines differ in CPU/GPU, memory, scheduling,
  concurrency, browser backend, startup and cache state. Compare equivalent
  workloads and identify where time is spent; a local elapsed time is not a
  universal CI threshold or product performance guarantee.
- **Failure owner:** Is the failure caused by product behavior, unnecessary work,
  test setup/synchronization, resource contention, the assertion or the budget?
  Separate these causes using bounded evidence rather than retries alone.

## Functional Test Timing

Functional tests must not pass or fail based on how quickly a host runs an
individual case or hook. Disable runner defaults explicitly. In Vitest set
both `testTimeout` and `hookTimeout` to `0`. In Playwright set the case
`timeout` to `0`. Check completion through events, state, results or work
counts. Use a controlled clock to verify product deadlines where possible.

Keep independent process, suite and CI job guards for hangs and cleanup.
Diagnose guard expiry as an interrupted run before attributing a product
failure. Only enforce elapsed-time performance budgets on a declared workload
and controlled reference environment.

## Match the Correction to the Cause

| Finding | Required response |
| --- | --- |
| Required behavior or a valid performance contract is violated | Fix the canonical product owner and retain a regression that detects the failure. |
| The oracle encodes a stale or incorrect standard | Correct the oracle against the current contract; retain the original failure and explain the corrected expectation. |
| A test has no current purpose, duplicates equivalent coverage or tests implementation trivia | Remove, consolidate or replace it with meaningful evidence; identify the requirement and remaining coverage. |
| Setup, synchronization, file size or scheduling causes the delay | Fix the test owner, split coherent scenarios, remove redundant preparation or isolate resource-heavy execution. Use observable completion instead of fixed sleeps. |
| A runner deadline assumes unsuitable hardware or includes unrelated work | Remove functional case and hook deadlines. Separate preparation from measurement and keep outer process guards and cleanup. |

Existing tests and timeouts are not automatically correct. Equally, a slow CI
machine does not invalidate a real product requirement. Performance claims need
an explicit workload and reference environment; functional CI checks need
appropriate execution guards. Prefer deterministic work counts, scaling bounds
and result equivalence where these express the contract, supplemented by timing
on the declared environment. See [computation ownership and reuse](computation-ownership-and-reuse.md).

Do not blindly increase timeouts, remove assertions, skip required cases, shrink
representative inputs, weaken accuracy, add retries or rerun until green. A
change to an incorrect budget or oracle must state why it was wrong and preserve
the current requirement, relevant coverage, resource limits and cleanup. Update
the owning specification when its declared standard is corrected.

Use the existing task/PR to record the diagnosed cause, chosen correction and
focused validation; no separate matrix or ledger is required. Follow
[bugfix test-first](bugfix-test-first.md), including its broken-oracle exception,
and [bounded task scope](bounded-task-scope-and-closure.md). This rule changes
neither test-execution authorization nor permission for unrelated refactors.
