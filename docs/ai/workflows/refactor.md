# /refactor Workflow

Start with the requested outcome, the [owner route](README.md#find-the-owner)
and the [seven ownership principles](../framework/rules/data-flow-and-transactions.md#ownership-controls).
Use the same review for any package. Scale the evidence to the agreed scope.

## Routing

- An [import audit](../framework/rules/import-boundaries.md) is read-only.
  Report affected imports, the public facade or allowed package owner,
  missing exports and any wider API need. Only an authorized repair may
  rewrite imports.
- For runtime ownership or architecture changes use [runtime refactor](runtime-refactor.md).
  For App-only behavior changes use [App feature](app-feature.md) and the
  [App index](../apps/README.md).
- Work alone by default. Only an explicit multi-agent request for this task
  activates the [independent review assignments](multi-agent-templates/agents/README.md#refactor-review).
  A single reviewer can use the same questions but cannot claim independent
  or blind verification of material already seen.

## Set the goal before reviewing

Use the [task context](task-context.md) and [bounded scope](../framework/rules/bounded-task-scope-and-closure.md).
Name the outcome, owner, source, scenarios, allowed actions, exclusions,
acceptance evidence and stop conditions. When the user requests a Goal,
set it in the available goal tool and keep it active through verification.
If unavailable, say so and keep the same criteria in the task handoff.

For example, a review can finish when every in-scope operation has an
evidenced owner and disposition, every required scenario has a trace to its
last reader, and all agreed checks have a supported verdict. A plan adds
ordered work, dependencies and tests. Implementation also requires the
accepted behavior and work bounds to pass on the final candidate. A review
or plan grants no permission to edit the implementation.

Pin the candidate including relevant uncommitted files. Distinguish the
original design reference from the actual pre-change version used to measure
what changed. Fix the discovery method and any comparison criteria in
advance. If comparing reviews, keep the source and criteria constant.
Mark missing evidence as unverified. Never shrink the denominator.
For example, if a check depends on two versions, obtain both versions
before scoring it. Counting fewer functions cannot prove less work.

## Derive responsibilities and inspect the work

1. Derive the smallest design that satisfies current scenarios from the
   agreed original design and ownership principles. Identify required
   effects, order, lifetime, failures and the consumer that needs each.
   Separate historical choices and suggested mechanisms from requirements.
2. For a whole-package review, inventory all implementation and test files,
   including unchanged and untracked sources. Read them line by line in
   bounded ranges. Account for module setup, exports, callbacks, helpers,
   branches, failure and teardown. Reopen truncated or missing ranges.
   Associate ranges with decisions. A file count or scan cannot prove this.
3. Follow every supported entrance through actual instances, registrations,
   delegated helpers and direct consumers to the last effect. Include
   composed and exceptional paths. For each step ask what breaks if it
   disappears. Extra work needs a distinct result, a new trust boundary,
   a concrete invalidation, a different consumer requirement or recovery
   responsibility. Check built-in and extension paths separately.
4. Compare the work at both revisions, including work now done in another
   file or package. Distinguish removed, moved, retained and added work.
   Trace costs to terminal calls. Compare the same inputs, operation counts
   and timing boundaries, including deferred work. Label estimates and
   measurements separately. Apply [work and invalidation checks](../framework/rules/computation-ownership-and-reuse.md).
5. Evaluate each test by the failure it can expose. Compare substitutes to
   the actual owner. Describe a wrong implementation that would pass and a
   valid alternative that might fail. Preserve meaningful scenarios and
   replace checks tied to superseded behavior when edits are authorized.

## Self-review and iterate

Keep first findings intact. For each conclusion give the source range,
input, owner, observable consequence or work count, and evidence that would
disprove it. Challenge retained work as carefully as proposed removals.
Check the strongest counterexample and reconcile disagreements at the first
decision that changes the result. Distinguish defects, avoidable work,
justified mechanisms and unresolved evidence.

Compare against the goal. For every gap, change the investigation within
scope, obtain the missing evidence and reassess the affected verdicts.
Keep new findings, reversals and residual uncertainty visible. Follow the
[iteration rule](../framework/rules/task-iteration-replan.md) when the
approach repeatedly fails. Stop at the requested deliverable or a genuine
decision or access boundary. Complete independent work and report blocked
criteria without declaring success. Never count an informed retry as an
independent discovery.

For authorized implementation, prove regressions first, reuse the owning
flow and remove superseded paths under the [compatibility rule](../framework/rules/no-unrequested-compatibility.md).
Verify each affected consumer and preserved scenario on the same candidate.
Recheck the diff and its consequences within the frozen scope. Sync the
owning docs and use the [shared handoff](README.md#shared-output-contract).
Close the Goal only with evidence for every required outcome. Review
acceptance, implementation readiness and delivery are separate decisions.
