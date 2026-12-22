# Git Commit and Push Policy

This is the project-wide policy for AI-assisted local commits and remote Git
operations. It applies to framework, app, documentation, plan, and workflow
tasks.

**Authorization never waives verification.** Even a direct instruction to
push, create or update a PR, mark it ready or merge it requires all checks
for that operation. This applies in a new conversation, to a handoff and to
an existing PR, whether using Git, the CLI, an API or the GitHub website.
Read the original evidence for the exact candidate. Recover or rerun missing
checks before proceeding. Never infer success from a chat, a PR description,
the availability of a merge button or a scheduled run.

## Project and GitHub Language

Follow the project language rule in `AGENTS.md`: write commit messages and all
GitHub content in English, including PR titles, descriptions, issues, reviews,
and comments. A Traditional Chinese conversation does not authorize Traditional
Chinese project or GitHub prose. The only Traditional Chinese exceptions are
required i18n parameters/resources and test data that genuinely needs it to
verify behavior; explanatory prose remains English.

Before submitting or updating GitHub content, review its language as well as
its technical accuracy.

Use Git for branches, commits and remote synchronization. Use the GitHub
connector or `gh` for hosted PRs, reviews, checks and issues. Access to either
tool does not grant authority to change a remote.

## Branch Safety

- Never work, commit, push or rewrite history directly on `main`. Use the
  protected PR path for a separately authorized merge.
- Start work from a feature branch based on the intended current base.
- Verify the current branch before staging or committing.
- Preserve unrelated user changes in a dirty worktree.

## Worktree Location

- Fetch the intended target first. Base new work targeting main on
  `origin/main`, even when the primary checkout is on an older feature
  branch. Read the target's `AGENTS.md` and this policy at task entry.
  On resumption, compare the versions in the task checkout with the target.
  Resolve missing delivery rules or tooling on the owning task branch before
  delivery. Preserve local configuration, evidence and every other checkout.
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

## Worktree isolation

Each checkout owns its install, Yarn state, workspace links, binaries, builds,
test output and evidence. Never link or copy another checkout's `node_modules`,
`dist` or installed tools. Never point module search paths, aliases or build
inputs at a neighboring checkout. Git objects, integrity-checked package
downloads and build caches keyed by all effective inputs may be shared.
Materialize restored outputs locally. Keep mutable cache state independent.

At creation, entry and resumption, work from the checkout root.

1. Before installing, run `node scripts/ci/worktree-isolation.mjs --before-install`.
   This needs only Node. A checkout under `.worktrees/` can silently resolve
   packages from the primary checkout even without a symlink.
2. For a fresh checkout or changed dependency inputs, run
   `yarn install --immutable` here. Run `yarn hooks:install` to verify the shared
   hooks and this checkout's installation. Never install into a redirected path.
3. Before dependency-backed work and after changing links, restoring a cache
   or building outputs, run `node scripts/ci/worktree-isolation.mjs`. Stop on a
   missing or foreign dependency. Repair only this task's checkout, recheck,
   and rerun affected validation. Do not reuse evidence from a mixed checkout.
4. Before authorized removal, check for active users and incoming links.
   Preserve private settings and outstanding work. Never modify a different
   task's checkout to release a dependency.

The shared `post-checkout` hook checks new linked checkouts and prints the
setup steps. It cannot undo a completed checkout. It never installs packages
or runs code from the newly checked-out branch. The shared `pre-commit` hook
rechecks new worktrees even after Yarn cleanup or `--no-checkout`. It leaves
the primary checkout and linked checkouts already in use at first installation
alone. Recreating the same path does not transfer that exemption. The tracked
pre-push hook rechecks isolation independently. Git hooks do not intercept
arbitrary shell commands. The checks above still apply to every agent.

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

Run `yarn hooks:install` in the task checkout at entry and before pushing.
The first installation places the project hooks in Git's common hooks
directory. Existing and future linked worktrees inherit the pre-push hook.
Git runs the tracked verifier from the checkout being pushed, with the original
arguments and standard input. Missing checkout rules or a missing executable
stop the push. Checks never borrow results from a neighboring checkout.

The installer checks for conflicts before writing. It removes only this
checkout's previous project-owned `scripts/git-hooks` override after the
shared hook is ready. Preserve custom hook paths, hooks and helpers.
Resolve conflicts with their owner before installation. Keep isolation and
`scripts/git-hooks/pre-push` checks in the chain. Verify the
effective path with `git rev-parse --git-path hooks/pre-push`. A separate
clone needs its own installation.
Never skip it with `--no-verify`, change the hook path to evade it or use a
remote branch update to bypass local checks. Hosted PR CI verifies source
checks only.

Before every push, including the first push and a rebased branch, fetch
`origin/main` and the destination branch if it exists. Confirm the expected
remote tip or the absence of a new branch. Complete the scoped development
checks, review the staged diff, commit, then verify the clean candidate.
Apply the [audit policy](#dependency-audit-outcomes) and the
[local E2E gate](#local-e2e-gate). When `routingChange` in
`scripts/ci/delivery-policy.mjs` selects the change, run
`yarn validate:routing` and require all sixteen dimensions to pass.

Run `yarn validate:delivery <run-id>` before pushing. This binds the
original browser results and any required routing evidence to the branch,
commit, target and expected previous tip. The hook accepts one update from
that branch or HEAD to the same branch on origin. It reopens the evidence
and checks the original cases without launching tests. A newer attempt,
even an incomplete one, supersedes the earlier receipt. The hook cannot
fetch, push or grant permission. Keep the same browser environment.
The receipt is specific to the proposed push. After the remote tip advances,
use the local E2E verification and merge checks below for that exact head.
This hook covers feature delivery to main. Release tags and administrative
ref changes need their own authorized workflow.

## Local E2E gate

The task owner must complete affected E2E locally before every branch push,
including the first push without a PR, before opening or updating a PR
(including a draft), before marking it ready and before merging. Test
during implementation. PR checks, ordinary source tests and their child
processes must never launch E2E or browser discovery. Explicit E2E commands
own that work.

Fetch the intended target and verify coverage on the clean candidate with
`yarn validate:local --verify-e2e <run-id>` immediately before the operation.
For the first run use `yarn validate:local --e2e --run`. After a rebase or edit,
verify again. If coverage changed, use
`yarn validate:local --e2e --run --reuse <run-id>` to run the affected commands
and verify the new run. Use the same environment throughout. Record the
candidate commit, run ID, reused producers, scenarios, commands and results.

A pending, skipped, failed, cancelled, incomplete, stale or unavailable
required check blocks handoff. Explain a genuine `not-required` result
from the local selector and review task-specific coverage.
Run any additional affected scenarios, including manual or hardware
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

Reconcile the requested state and applicable host constraints before creation.
When the host requires a draft, preserve it and report the CI limitation.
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

Fetch the intended target and the PR source before opening, updating,
marking ready or merging a PR. Match the clean checkout to the remote
candidate. Follow the [local E2E gate](#local-e2e-gate) for each action.
For another target branch, use `--target origin/<branch>` for local E2E
execution, E2E verification and the target check.

### Before merging

1. Confirm separate merge authorization for this PR. Fetch both refs again
   and record their SHAs. Verify the PR is open, ready and targets the
   intended branch. Require a clean checkout at its exact head.
2. Run `yarn validate:local --check-target` and
   `yarn validate:local --verify-e2e <run-id>` in the original environment.
   Check the scoped test, audit, applicable routing and manual or hardware
   results. If the local evidence is unavailable in this worktree, obtain
   fresh evidence before merging. Use verified reuse for unchanged inputs.
3. Inspect effective target rules and check producers. Keep strict protection
   on `main` and require an up-to-date branch. Confirm the latest required
   checks, including GitHub Actions `validate`, actually succeeded on the
   exact PR head. Check the run, attempt and source workflow. A skipped or
   neutral result cannot establish success. GitHub cannot verify local
   E2E receipts. Never bypass protection, weaken a rule, post a placeholder
   or start E2E in PR CI to unblock a merge.
4. Recheck both tips immediately before merging. If either moved, stop,
   synchronize as needed and repeat verification for the current candidate.
   Supply the expected head SHA when the merge interface supports it.
5. Read back the merged PR and commit. Verify the integrated tree matches
   the reviewed candidate. For `main`, follow Main integration through its
   checkpoint and report any failure or pending work separately.

### Synchronizing a changed target

Synchronize an outdated branch locally with a rebase or a merge of the
exact target into the PR branch. For a merge, keep the previous PR head
as the first parent. Resolve conflicts and repeat the push checks. If a
remote update already changed the head, fetch it and verify the new
candidate before proceeding.

CI plans once for the current merge tree. For each required operation it
checks the inputs and the original result from a trusted attempt on the
same PR. Unaffected results can survive pushes, merges and rebases.
Missing proof requires fresh work. A later failed attempt invalidates the
earlier success for the same key. The aggregate rejects inconsistent evidence.

An unresolved target or scope blocks handoff. Use the inspected remote
commit as the exact lease for any authorized source-branch history update.
Passing checks grant no permission to merge, publish or deploy and cannot
replace a requested review.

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
- validation status for each committed stage, including the exact target
  and source commits, local run ID, any reused producers, required scenarios
  and outcomes, and the current CI run when available.
- confirmation that no push occurred unless one was explicitly requested.

Keep logs and secrets local. Include enough information to reopen the
evidence in a new chat.
