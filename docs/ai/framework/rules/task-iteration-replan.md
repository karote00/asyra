# Rule: Task Iteration Replan

## Scope

Apply to every AI-assisted task, regardless of the owner, planning tool
or use of an explicit goal.

## Core Rule

After multiple failed implementation iterations or when a user-provided
time limit is exceeded on the current plan, stop local patching. A first
ordinary failure calls for diagnosis. A missed deadline alone triggers
replanning even on the first attempt.

Keep the [task boundary](bounded-task-scope-and-closure.md). Change the
approach within the authorized objective. Preserve accepted behavior,
the discovery methods and previously classified boundaries.

## Required Handling

1. Recheck the current contracts, specs, formal tests and implementation.
   Confirm unchanged sources or reread them. Trace the failure to the first
   unresolved owner boundary or evidence gap before changing a downstream
   step. Resolve missing test coverage before production edits.
2. Write a replacement plan. Choose the smallest useful next step and the
   level of detail. Name the owner, route, files and discovery methods.
   Map each affected behavior to executable cases, the next test expected
   to fail or pass, and the required completion checks.
3. Self-review against those authorities and the latest formal evidence.
   Limit review to the failed boundary, direct consumers, evidence that
   invalidated the plan and revised checks. Resolve stale assumptions,
   missing contracts, ambiguous ownership, excessive scope and weak checks.
   Revise and review again for every concrete issue.

## Forbidden Patterns

Do not repeat local patches, run broader checks over the same focused
failure, hide it with downstream changes, fallback output or patch geometry,
or use replanning to expand discovery, reopen settled candidates or start
unrelated cleanup.

## Review Checklist

Resume only when the reviewed plan replaces the failed approach, the
behavior, owners, executable cases and checks agree, and no concrete flaw
remains. A discussion or an unreviewed draft cannot release the stop.
