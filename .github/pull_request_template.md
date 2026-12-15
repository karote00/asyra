Thank you for your interest.

This repository does not accept external contributions.
All pull requests from users not listed as collaborators will be closed without review.

## Task context

Include exactly one `task-context` fenced JSON block generated from the task's
handoff. Follow `docs/ai/workflows/task-context.md`. Explicitly select
`standalone`, `plan-task`, or `plan-closeout`; missing association does not mean
standalone. Keep the plan path, exact task heading and closeout owner for
plan-related work. Do not mark a partial task as whole-plan completion.

## Local E2E

Verify the clean candidate with `yarn validate:local --verify-e2e <run-id>`
after fetching the target. Record the candidate commit, run ID, any reused
producers, scenarios, commands and outcomes. Explain `not-required` and
include any task-specific manual or hardware evidence. Keep logs and secrets
local. Follow [local validation](../docs/ai/workflows/local-affected-validation.md).

## Integration review

Summarize the affected owners, acceptance cases and preserved behavior.
Before merging, fetch both branches and run `yarn validate:local --check-target`
on the exact PR head. Synchronize with the latest target, resolve any overlap
and verify the updated candidate. Wait for all required checks on that head.
