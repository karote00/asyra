# Git Commit and Push Policy

This is the project-wide policy for AI-assisted local commits and remote Git
operations. It applies to framework, app, documentation, plan, and workflow
tasks.

## Project and GitHub Language

Follow the project language rule in `AGENTS.md`: write commit messages and all
GitHub content in English, including PR titles, descriptions, issues, reviews,
and comments. A Traditional Chinese conversation does not authorize Traditional
Chinese project or GitHub prose. The only Traditional Chinese exceptions are
required i18n parameters/resources and test data that genuinely needs it to
verify behavior; explanatory prose remains English.

Before submitting or updating GitHub content, review its language as well as
its technical accuracy.

## Branch Safety

- Never modify or commit on `main`.
- Start work from a feature branch based on the intended current base.
- Verify the current branch before staging or committing.
- Preserve unrelated user changes in a dirty worktree.

## Worktree Location

- Create new linked worktrees at `<main-repository>/.worktrees/<task-name>`.
  Do not place working files under `.git/`, including `.git/agent-worktrees/`:
  development servers such as Vite intentionally block Git-internal paths.
- Git manages linked-worktree metadata under `.git/worktrees/` itself. That
  metadata directory is distinct from the working files and must not be moved
  or edited manually.
- Inspect registered worktrees, branch names, destination paths and uncommitted
  changes before creating one. If a name or path is occupied, choose a fresh
  name; never overwrite, reset or delete existing work.
- Reuse a task's existing suitable worktree after verifying its branch and
  state. This rule does not authorize relocating other tasks' worktrees.
- When an existing task's relocation is authorized, use `git worktree move`
  and verify the branch, changes and registration afterward. Preserve server
  ownership and stop only processes belonging to that task before relocation.

## Commit Authority

An agent may create local commits without requesting separate approval for each
commit when all of the following are true:

- the work is on a non-main feature branch;
- the commit closes one bounded implementation step,
  stage, or independently reviewable documentation stage;
- the scoped validation required by that step or stage has passed;
- the staged diff has been reviewed and contains only files belonging to that
  step or stage;
- the commit message identifies the completed behavior or contract.

Do not commit arbitrary work-in-progress, a known failing state, unrelated user
changes, transient diagnostics, secrets, or local test artifacts. A checkpoint
commit is allowed only when the task plan explicitly defines that checkpoint as
a coherent, reviewable stage with its own validation and stop condition.

Before every commit:

1. verify the current branch is not `main`;
2. inspect `git status --short`;
3. stage only the intended files;
4. inspect the staged file list and bounded staged diff;
5. confirm the step/stage gates and `git diff --check` pass;
6. create one cohesive commit;
7. report the commit hash and remaining worktree state.

## Delivery verification

Run `yarn hooks:install` in each checkout that uses Git worktree configuration.
The installer changes only the current worktree. It refuses to replace other
hooks. If a hook already exists, have its owner chain `scripts/git-hooks/pre-push`
with the original arguments and standard input. A fresh clone, a checkout
without this hook and a push with Git hook verification disabled have no
local enforcement. Hosted checks independently validate the PR scope.

Fetch origin/main and the destination branch, then commit the validated edits.
Run `yarn validate:routing` for infrastructure changes. Then run
`yarn validate:delivery <run-id>` from a clean feature branch. This binds the
original browser results and any required routing evidence to the branch,
commit, target and expected previous tip. The hook accepts one update from
that branch or HEAD to the same branch on origin. It reopens the evidence
and checks the original cases without launching tests. A newer attempt,
even an incomplete one, supersedes the earlier receipt. The hook cannot
fetch, push or grant permission. Keep the same browser environment.
This hook covers feature delivery to main. Release tags and administrative
ref changes need their own authorized workflow.

## Local E2E gate

The task owner must complete affected E2E locally before every branch push,
including the first push without a PR, before opening a PR (including a
draft) and before marking it ready. Test during implementation. PR checks,
ordinary source tests and their child processes must never launch E2E or
browser discovery. Explicit E2E commands own that work.
Fetch the intended target and verify coverage on the clean candidate with
`yarn validate:local --verify-e2e <run-id>` immediately before the operation.
For the first run use `yarn validate:local --e2e --run`. After a rebase or edit,
verify again. If coverage changed, use
`yarn validate:local --e2e --run --reuse <run-id>` to run the affected commands
and verify the new run. Use the same environment throughout. Record the
candidate commit, run ID, reused producers, scenarios, commands and results.

A failed, incomplete, stale or unavailable check blocks handoff. A
`not-required` result requires an explanation and a review of task-specific
coverage. Run any additional affected scenarios, including manual or hardware
contracts in their required environment. Never substitute discovery for a
behavior test or use PR CI to finish E2E. See
[local affected validation](local-affected-validation.md#local-e2e-before-a-pr).
Remote authorization and the limits on unrelated local testing still apply.

## Push Authority

- A local commit never implies permission to push.
- Never push a branch, tag, or commit unless the user explicitly requests a
  remote action such as push, publish, or pull-request creation.
- A request to create a pull request authorizes only the minimum source-branch
  push required for that pull request, unless the user says not to push.
- Push or PR authorization includes the fetch, rebase and conflict resolution
  needed to integrate the intended current target branch. It also includes an
  exact `--force-with-lease=<source-ref>:<expected-remote-commit>` update of that
  task's source branch when the rebase rewrites its published commits. This is
  standing authorization; do not ask for separate approval for these steps.
- Before rewriting, fetch and inspect both target and source. Preserve unexpected
  remote commits; a rejected lease requires re-inspection, never a blind retry or
  unconditional force. A no-push instruction still prohibits remote updates.
- Publishing releases and merging pull requests require their own explicit user
  authorization.
- Registry publication may run from either `main` or a non-main feature branch.
  The branch name is not a readiness signal: publication requires a clean exact
  source commit, completed scoped gates, a reviewed artifact manifest and
  checksums, valid registry identity/scope access, and explicit publication
  authorization. Publishing from a feature branch does not authorize merging
  that branch or skipping its unfinished PR work.
- When push is not authorized, finish with local commits only and state clearly
  that nothing was pushed.

## Pull Request Creation

Open an authorized pull request ready for review by default. Set
`draft: false` at creation or omit `--draft` with the GitHub CLI. Use a
draft only when the user explicitly asks for one. This preference governs
PR state only. The existing push, validation and merge rules still apply.

Read back the PR state and head SHA after creation. If a tool unexpectedly
created a draft, verify the local E2E evidence for that head and mark the
new PR ready as part of the same request. Preserve intentional drafts until
the user requests a transition.

The [CI workflow](../../../.github/workflows/main.yml) skips draft PRs.
Check the run for the current head after opening or marking a PR ready.
Report PR state and CI status separately. A skipped run does not establish
that required checks passed.

## Dependency Audit Outcomes

Apply the [shared dependency audit policy](../framework/SECURITY.md#dependency-audit-and-delivery-policy)
through `yarn security:audit` before delivery. Recorded transitive-only advisories
are a passing audit with findings, not a failed-check exception. Direct-dependency
findings and scanner/evidence failures remain blocking. Do not demand a separate
owner waiver for each indirect advisory or hide it from the retained report.

## Source Synchronization

Fetch the intended target and source before pushing and again before merging.
On the exact clean PR head, run `yarn validate:local --check-target` against
the refreshed `origin/main`. For another branch, pass `--target origin/<branch>`
to all three local operations. Check for conflicts and confirm both remote
SHAs are still the ones reviewed immediately before the operation.

Keep strict protection on `main` and verify the effective rules and check
producers before merging. The ready PR workflow publishes `validate` for
source checks. During the transition, three earlier check names remain
required by GitHub. They have no PR jobs. A successful source run alone
cannot authorize a merge. Never report placeholder successes or start
browser or production checks on a PR to satisfy those requirements.
Follow the [protection transition](../framework/plans/ci-routing-infrastructure-plan.md#task-6-verify-hosted-behavior-and-close-the-migration)
before changing enforcement. The switch requires administrator approval
and an independent producer that verifies delivery evidence for the exact
candidate. Local browser results stay on the author's machine.

Synchronize an outdated branch with GitHub's Update branch action, a merge
of the exact target, or a rebase. When merging the target into the PR branch,
keep the previous PR head as the first parent. Resolve conflicts and verify
local coverage again. CI plans once for the current merge tree. For each
required operation it checks the inputs and the original result from a trusted attempt
on the same PR. Unaffected results can survive pushes, merges and rebases.
Missing proof requires fresh work. A later failed attempt invalidates the
earlier success for the same key. The aggregate rejects inconsistent evidence.

Recheck both SHAs before merging. An unresolved target or scope blocks
handoff. Use the inspected remote commit as the exact lease for any
authorized source-branch history update.

After pushing, inspect CI for the exact head. Pending, skipped required, or
failed checks are not completed validation. Passing checks do not grant merge,
publication or deployment permission, or replace a requested review.

## History Safety

- Necessary task-branch rebases and exact lease-protected updates follow the
  standing Push Authority above. Other history rewrites, destructive resets or
  pruning require explicit authorization; never rewrite the protected main branch.
- Prefer a new corrective commit for ordinary fixes; rebase when integrating the
  intended current target branch.
- Main-branch integration remains a human-owned pull-request action unless the
  user explicitly requests an allowed remote operation.

## Workflow Handoff

At task handoff, report:

- local commit hashes created during completed stages;
- uncommitted files or unfinished stages, if any;
- validation status for each committed stage;
- confirmation that no push occurred unless one was explicitly requested.
