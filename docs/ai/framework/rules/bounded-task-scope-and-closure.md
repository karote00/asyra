# Rule: Bounded Task Scope and Closure

## Scope

Apply this rule to every AI-assisted task, including audits, reviews, plans,
documentation, cleanup, tests and visual verification.

## Core Rule

The request and verified contract define the work. Read further when needed to
understand risk. A rule may require evidence, block an action or stop the task.
It cannot grant authority to edit another owner or fix unrelated findings.

## Bounded Task Contract

Before editing, identify the objective and observable outcomes, authorized
owners or file families, invariants, checks, exclusions and stop conditions.
For audits and reviews also fix the discovery method below. Cover direct
tests, consumers and current documentation needed for the requested change.
A concise statement or a verified plan section suffices. Choose the detail
to match the risk without a separate ledger, matrix, plan or closure packet.

Freeze this contract at the first edit. Reconsider it only when the user
changes the request, formal evidence proves the contract cannot achieve
the requested outcome, or a hard rule blocks the approach.
Stop and obtain direction before material expansion. A failed check, replan,
document update or newly discovered dependency cannot authorize that expansion.

## Contract Placement and Short Task Prompts

- Project rules own recurring protections, including worktree isolation,
  test-first fixes, dependency approval, agent opt-in and validation before
  every push. Follow [Git policy](../../workflows/git-commit-push-policy.md).
- The plan or product contract owns task outcomes, implementation boundaries,
  prerequisites, integration branch, cases and gates. Record progress there.
  A prompt or pending CI cannot establish completion.
- A short prompt selects the plan path and exact task, intended base,
  accepted predecessors, extra constraints and any explicitly authorized
  remote operations and targets. A plan alone grants no such authority.
  Follow the [worktree rules](../../workflows/git-commit-push-policy.md#worktree-location).
  Reuse the verified task checkout when suitable. Base new feature branches
  on the intended fetched target.

Verify the association at entry and carry it through handoff and PR using
[task context](../../workflows/task-context.md). Keep the plan path and
closeout owner for child tasks. Read the selected contract on the chosen
base, confirm integrated prerequisites and adequate scope and acceptance
checks. Resolve absent or contradictory context before editing. Never infer
standalone status, import an unmerged plan or expand a vague task label.

Keep requested model or effort choices outside the executable prompt so the
user can configure them before starting. Keep tool settings out of product
contracts. No task depends on switching its running model.

## Rule Applicability

Apply specialist rules only to the governed behavior. Sync current authorities
when their public behavior, owner, API, path, configuration or lifecycle
changes. Similar syntax, names or structure alone cannot justify a refactor.
Never expand specs, APIs, architecture or utilities to justify unrelated edits.

## Discovery Freeze

For audits and reviews, complete one read-only discovery pass before repair.
Fix the baseline commit, roots, exclusions, candidate classes and methods.
Choose methods that can find the requested defects. For example, checking
links calls for resolving their destinations. A missing word alone cannot
show that a required decision was lost.

Classify each candidate once as a concrete defect, intentional boundary,
similar but distinct behavior, out-of-scope issue or unresolved decision.
Keep intentional or distinct cases closed unless new formal evidence changes
their classification. After editing, deepen evidence only for the changed
contract, direct consumers, defined negative cases and fixed gates. Never
switch search methods or broaden the candidate set to reopen discovery.

## Implementation and Review

Implement confirmed in-scope findings. Limit final review to the diff,
staged paths, public exports and direct consumers of changed contracts,
regressions caused by the diff and the fixed checks. Use the decision guide
below. A request to check again uses the same scope and checks unless the
user explicitly requests a broader audit.

## Repository-Wide and Repeated Work

A repository audit covers the named snapshot and methods. Findings from
another method are new work. Default to one discovery pass, implementation
slices and one bounded final review. After multiple failed iterations or
exceeding a user time limit, [replan](task-iteration-replan.md) within scope.

## Completion Claims

State the baseline or affected scope and deferred issues. Use the
[shared handoff](../../workflows/README.md#shared-output-contract) to connect
each outcome and preserved behavior to evidence on the delivered source.
Separate partial progress from completion. A green aggregate cannot cover
unverified conditions or establish repository-wide correctness.

## Decision Guide

- Fix and verify confirmed in-scope defects. For regressions caused by this
  diff, repair within scope and rerun the same checks.
- Stop for direction on required out-of-scope work, including prerequisites
  imposed by hard rules, and on new product or ownership decisions.
- Report or defer unrelated or pre-existing issues outside the task and
  candidates from a different search. Keep distinct lifecycles, owners and
  trust boundaries separate.

## Forbidden Patterns

Do not turn a focused fix into general cleanup, add files to justify an
unrelated change or recursively review the review.
