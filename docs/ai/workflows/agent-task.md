# Repository Agent Task

Use Level 0 in `AGENTS.md` for read-only questions. For edits, infer the
workflow from the requested result and current source. No command is required.

## Route the Request

- Correct wrong behavior with [bugfix](bugfix.md). Prove the regression
  before implementation. For geometry add [clipping checks](geometry-clipping-bugfix.md).
- Add behavior with [feature](feature.md). Use [App feature](app-feature.md)
  for App-only work and the [Feature System](../framework/packages/feature-system.md#authoring-a-feature)
  for registered Features and sessions.
- For ownership or public API changes follow [Framework API change](framework-api-change.md)
  with executable contracts for the affected owners.
- Preserve behavior with [refactor](refactor.md). For imports use
  `.agents/skills/framework-import-boundary-auditor/SKILL.md`. For runtime
  boundaries follow [runtime refactor](runtime-refactor.md).
- Change [docs](docs.md) or [audit drift](docs-reality-check.md). For
  implementation sync use `.agents/skills/docs-contract-sync/SKILL.md`.

Use the [owner routes](README.md#find-the-owner), [App index](../apps/README.md)
and applicable [procedures](../skills/README.md). Check current APIs, helpers,
registries and callers before proposing a new owner. Current contracts govern
behavior. Use one agent by default. Routing grants no additional authority.

## Execute One Bounded Task

1. Verify [task context](task-context.md) at entry and carry it through handoff
   and PR. Before editing, [freeze the scope](../framework/rules/bounded-task-scope-and-closure.md)
   in one statement or the existing plan. Identify the owner, contracts,
   authorized changes, checks, exclusions and stopping conditions.
2. Name observable outcomes and preserved behavior. For interactions include
   initial state, intermediate effects, cancellation and release as applicable.
   For planned work review the design, feasibility, steps, handoffs and
   preservation before implementation. Pass on the reviewed contract, test
   selectors and required results.
3. Choose focused checks for the change and direct consumers. Apply naming,
   test-first and visual rules at their triggers. For recurring work or
   shared results,
   [identify required and avoidable operations](../framework/rules/computation-ownership-and-reuse.md#1-establish-the-work-boundary-before-implementation)
   and trace invalidation before selecting tests. Implement at the responsible
   owner. Run the selected checks and resolve in-scope failures. Verify what
   hooks and architecture, type, lint and test gates actually enforced.
4. After multiple failed iterations or exceeding a user time limit, stop
   patching. [Replan and self-review](../framework/rules/task-iteration-replan.md)
   within scope before resuming.
5. Review the bounded diff. Recheck affected prior behavior after the final
   edit. In the [handoff](README.md#shared-output-contract), match each outcome
   to evidence on the delivered source or state the gap. Apply [Git policy](git-commit-push-policy.md)
   for each remote action and [stage guidance](../framework/rules/release-update-guidance.md)
   for each delivery.

## Learn from a Failure

Trace recurring failures to a missed procedure, incorrect boundary, weak
check or missing case using the [four layers](agentic-engineering-system.md#four-layers-and-their-owners).
Use existing evidence. If authorized, correct that owner and rerun the case.
Otherwise report the finding. Keep the task bounded and avoid new global rules.

## Evaluate the Workflow

Use [agent improvement eval](../../../.agents/skills/agent-improvement-eval/SKILL.md)
for recurring failure assessments, comparisons or `$agent-improvement-eval`.
For workflow or evaluator changes run the
[tool's checks](../tools/agent-evals/README.md).
List cases with `yarn agent:eval list`. Ordinary tasks need no eval suite.

For authorized [experiments](../tools/agent-evals/README.md#run-an-improvement-experiment),
freeze evidence, hypothesis, configurations, splits and sample count before
trials. Require fresh runs and a named independent reviewer of the actual
source, tests and handoff. Keep holdouts separate from tuning. Compare all
attempts including failures and report regressions and uncertainty. No
automatic dispatch, retry or rule change.
