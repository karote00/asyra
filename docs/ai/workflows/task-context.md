# Task Context and Plan Closeout

## Ownership

The plan owns outcomes, task boundaries, prerequisites and acceptance criteria.
This workflow owns the association carried through a handoff and PR. The named
closeout owner coordinates whole-plan completion; finishing a child task does
not close the whole plan.

At entry and resumption, recover the task from the handoff and relevant
conversation. Verify the plan association before editing. Missing metadata
cannot establish standalone work. Do not search or rewrite all plans for
one task. Ask the assigning owner if the association remains unclear.

## Resolve open decisions

Recover current approvals, conditions, holds and rejected alternatives.
Verify which decisions still apply. Proceed within existing authority once
its conditions are met. Reopen a settled choice only for a changed request
or conflicting evidence. Explain the new facts and their impact first.

Use the [owner route](README.md#find-the-owner) to resolve facts. Choose
reversible implementation details within authority. A request for explanation
grants no edit permission. If a product choice, missing approval or scope
conflict blocks progress, pause the affected action and continue independent
authorized work. Carry unresolved decisions and holds through the handoff.

Ask only for the missing decision. Explain why it matters. For a design
choice, show who does what, when, and what they would see under each option
in the same example. Separate facts from assumptions, recommend an option
and explain the tradeoff. Use a sketch or timeline if it clarifies the choice.

## Shared Context

Use one `task-context` fenced JSON block in both the handoff and PR body:

```task-context
{
  "version": 1,
  "mode": "plan-task",
  "objective": "Implement the selected task contract",
  "base": {
    "ref": "origin/main",
    "sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  },
  "prerequisites": [],
  "plan": {
    "path": "docs/ai/framework/plans/example.md",
    "section": "## Task 1",
    "closeoutOwner": "the named coordinating owner"
  }
}
```

Replace the example SHA, path, section and owner with actual values. `base.sha`
is the exact selected base commit. List required predecessor commit SHAs in
`prerequisites`; an empty array explicitly means none.

| Mode            | Meaning                                  | Closeout responsibility                      |
| --------------- | ---------------------------------------- | -------------------------------------------- |
| `standalone`    | Explicitly independent work; omit `plan` | None                                         |
| `plan-task`     | One selected task in an active plan      | Retained by `plan.closeoutOwner`             |
| `plan-closeout` | Whole-plan completion                    | Named owner confirms completion after review |

`plan.section` is the exact, unique Markdown heading selecting the task. Read
the full task contract and its referenced acceptance criteria. A matching
heading alone does not prove readiness or completion. If the existing plan has
no unambiguous task heading, resolve the contract with its owner first.

## Handoff and Worker Entry

Keep temporary JSON under the main checkout's ignored `tmp/<task-name>/`.
The examples use a task named `example` from that checkout.
The prompt and PR body carry the durable association; no global task registry
or per-edit registration is required.

```bash
node scripts/task-context.mjs check tmp/example/task-context.json
node scripts/task-context.mjs handoff tmp/example/task-context.json
node scripts/task-context.mjs child tmp/example/parent-context.json tmp/example/child-selection.json
```

The child selection contains `objective`, `section`, and optionally a newer
`base` and additional `prerequisites`. The helper inherits the plan path,
closeout owner and existing prerequisites. A child of a closeout task is a
`plan-task`; it does not inherit permission to close the whole plan. Changing
the plan association requires explicit reassignment by the owner.

The helper prints a prompt. It does not dispatch agents, create worktrees,
change rules, authorize pushes, or schedule retries. Existing authorization
requirements remain at their current owners.

Before editing, the worker runs `check` in its own checkout and reads the
selected contract. Preflight requires a feature branch, the selected base in
HEAD, prerequisites integrated in that base, and the plan/task in both the base
and checkout. Do not copy an unmerged plan into another branch to satisfy the
check. The assigning owner must first resolve the intended base.

## Plan review before implementation

Before editing, review design, feasibility, owner, inputs, outputs, steps, handoffs,
failure modes and preserved behavior. Identify focused tests and any required
human review. In the selected task section, connect each outcome and invariant
to a check that would expose a plausible wrong result. Keep that scope through
closeout. Verify old and new obligations on the same candidate. Record commands,
source revision, results and gaps. A missing or failed required product check
blocks completion. Report partial progress in the
[shared handoff](README.md#shared-output-contract).

## Closeout Verification Contract

Partial plan tasks keep the active plan. A final task selects `plan-closeout`
only after the owner confirms all required plan work and acceptance criteria
are complete. Review applies to an exact source commit before closeout. A SHA
written in a PR body is not review evidence.

After review, changes are limited to the following derived owner paths:

1. Move the active plan under the same owner's `plans/completed/`.
2. Preserve the reviewed plan and append its outcome in the completed record.
3. Remove stale active-path references from the owner's `PLANS.md`.
4. Append a dated entry linking the completed plan to the owner's
   `decisions/releases/unreleased.md`, preserving existing entries.
5. Synchronize every reference to the old plan path, wherever it is maintained
   (including specifications, other plans, Flow documents, registries and
   tooling). Rebase the archived plan's relative links so they keep their
   original destinations. These path-only updates are part of closeout and
   require no separate scope approval. Preserve anchors, historical text,
   acceptance criteria and flow semantics; an incoming reference does not
   authorize unrelated edits in the same file.

Append this concise section to the completed plan, using actual evidence:

```text
## Closeout

Completed: YYYY-MM-DD
Reviewed source: <full reviewed commit SHA>
Outcome: <observed result and evidence references>
Decision: <accepted result and agreed limitations>
Exit criteria: <how required criteria were satisfied>
```

Preserve the reviewed plan text except for these mechanical link relocations,
then append the outcome. Implementation, test behavior, acceptance contract,
or other content changes after review require another review before closeout.
Closeout does not create Changesets,
versions, tags or releases. Push requires existing user authorization; merge
requires successful checks on the resulting head.

`scripts/plan-closeout.mjs` consumes immutable snapshots and a reviewed SHA
supplied by a trusted review adapter. It rejects a missing review, unrelated
post-review changes, missing moves, stale index links and rewritten decision
history. Standalone and partial plan tasks do not need closeout; neither may
hide a moved plan. Corrections to existing completed records may be standalone.
Reference-only changes outside the closeout records must exactly match the
old-to-completed path transformation; unrelated edits, new files and deleted
files do not qualify. The archived plan may change link destinations only as
needed to preserve resolution from its new location. Run the closeout tests,
affected reference checks and a stale-path/link check before delivery.

Structural checks do not prove arbitrary natural-language acceptance criteria.
The named owner and review retain that judgment. The helper cannot discover an
undisclosed parent or intercept every native agent tool; preserving context in
supported handoffs remains part of the collaboration contract.

## CI Rollout Boundary

Formal workflow tests run independently of workspace CI routing. PR admission
still needs the selected authoritative review signal and event wiring before
`plan-closeout` can become a required merge check. Do not describe the unit-test
workflow as active merge enforcement.

Rollout order: implement the selected review adapter, validate events and
exact-head behavior, merge the workflow, then add its published check to the
repository ruleset. Never require a check before its workflow exists on the
default branch. Existing PRs need explicit task context when admission is
enabled; missing context must not silently pass.
