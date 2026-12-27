# Review contributor decisions against the requested result

## Contributor decision quality

**Owner and closeout** - Framework contributor workflow maintainer.
This follow-up to [agent task quality](agent-task-quality.md) covers local
implementation and deterministic verification. It leaves the earlier
experiment, review and closeout requirements intact.

**Scope** - From main at `5af1c4fa3`, inspect the contributor entry, owner
routes, refactor and API workflows, task context, evaluator and their direct
tests and CI consumers. Change only these instructions, this plan and index,
and the synthetic cases, checks and registrations that verify them. Preserve
all existing cases, entry points, authorization, review and delivery gates.
Exclude product changes, installs of new tools, automatic actions and releases.
Stop on conflicting authority, lost coverage or an unresolved owner boundary.
Keep independent in-scope work moving.

### Phase 0 - Establish the baseline

Trace each decision from task entry to its owner and consumer. Inventory the
16 cases and the checks that already distinguish wrong behavior. Reuse the
capability, interaction, projection, delivery and replanning controls. Check
the applicable guidance and proposed edits for overlapping instructions.
Run isolation, naming and focused baseline checks. Review this plan against
the current source and confirm its task context before implementation.

### Phase 1 - Reproduce false success

Use the [existing evaluator](../../tools/agent-evals/README.md). Demonstrate
the gap before changing guidance. Contrast a correct result from the wrong
owner with legitimate reuse, a settled choice with a real unresolved decision,
and passing selected checks with an omitted requirement. Distinguish a justified
exclusion from absent evidence. Keep original negative controls and introduce
the smallest missing synthetic review task with an independent oracle.
Capture the actual workflow inputs. Verify equivalent answers, isolated wrong
answers, pending review, affected selection, isolation and exact process proofs.

### Phase 2 - Decide what to preserve

Consolidate discovery at the [owner route](../../workflows/README.md#find-the-owner).
Trace a requested effect through a consumer before proposing an API or
preserving implementation machinery. Test whether removal satisfies the
contract. Keep required migrations and reject speculative compatibility.
Use the refactor review, capability and projection cases to distinguish
ownership, repeated work, invalidation and observable behavior.

### Phase 3 - Resolve decisions before asking

At the existing [task handoff](../../workflows/task-context.md), recover the
applicable decision, rejected alternatives, scope and holds. Distinguish an
answer in source, a superseded choice, an authorized implementation detail
and a missing product or authorization decision. Check both needless escalation
and unauthorized action. Review a concrete question for actors, timing,
consequences and a recommendation. Allow a diagram when it clarifies the choice.

### Phase 4 - Challenge completion and review the diff

Map the original outcomes and preserved invariants to discriminating evidence
on one candidate. Include intermediate effects, consuming boundaries and
avoidable work where relevant. Contrast a green but incomplete selection with
verified coverage. Preserve test-first, replacement proof, failure replanning,
task scope and remote gates. Keep iteration with the contributor and use the
evaluator for repeatable evidence. Avoid an additional reporting system.

Run `yarn test:agent-evals`, focused guidance and affected operation tests,
`yarn lint:naming`, scoped lint, formatting, link and staged diff checks.
Review the exact changes and direct consumers against each phase. Record
commands, source, results and gaps here. Do not infer improved agent behavior
from deterministic replays. For a separately authorized comparison, freeze
one hypothesis at a time (owner selection, escalation or completion), the
same suite, settings, rubric, splits and budget for both variants. Keep tuning
separate from unseen cases. Require fresh attempts and independent semantic
review under the [experiment protocol](../../tools/agent-evals/README.md#run-an-improvement-experiment).
