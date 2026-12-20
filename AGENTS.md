# Agent protocol

Start with the requested outcome and the affected owner. Load the relevant guidance
below on demand. Current repository contracts and source take precedence over
cached skills, examples and historical records.

## Language and files

- Reply in Traditional Chinese (Taiwan) or English. Never use Simplified Chinese.
- Write project content in English, including code, identifiers, comments, docs,
  plans, tests, commits and GitHub content. Traditional Chinese is allowed only
  in required localization resources or parameters and necessary test data.
- Never write, move, copy or delete outside the project. Preserve other changes.
  Keep formal tests and fixtures. Put temporary evidence under the main checkout's
  `tmp/<task-name>/`. Follow [diagnostics](docs/ai/workflows/diagnostics.md) for
  bounded output, tracked processes, ports, evidence, cleanup and notifications.
- Preserve local `.env` files and backups. Create missing files from `.env.example`
  only. Never clear, overwrite, stage or share local configuration. Keep portable
  defaults in the example, secret values blank and machine paths local.
- External links in rendered Markdown and websites must open in a new tab with
  `target="_blank"` and `rel="noopener noreferrer"`. Use HTML where necessary.

## Authority

- Work only on a feature branch, with one writer per worktree. Inspect branch,
  worktree and status before editing. Create linked worktrees under the main
  repository's `.worktrees/` after checking collisions. Never work on main.
  Base new main-bound work on the fetched `origin/main`. On entry and when
  resuming, compare this checkout's rules with the target's `AGENTS.md` and
  Git policy. Check worktree isolation before installs or tests.
  Never borrow another checkout's `node_modules`, workspace links or `dist`.
  Verify the shared pre-push hook with `yarn hooks:install` here.
  Sync missing rules or verifiers on this branch only. Preserve other checkouts.
- Single agent by default. Do not spawn, suggest, dispatch or schedule agents
  unless the user explicitly requests multi-agent work for this task.
- Obtain explicit approval before adding third-party packages, dependencies,
  binaries or tools, or upgrading any runtime or tool. Existing manifest and
  lockfile installs are allowed.
- Follow [Git policy](docs/ai/workflows/git-commit-push-policy.md) before Git
  operations. Local commits are allowed at validated step or stage boundaries
  after staged review. Push only with explicit remote authorization. A PR request
  permits its minimum branch push unless forbidden. Push, PR, merge, history
  rewrites, tags, publication and deployment have separate authority.
- **Authorization never waives verification.** Read the Git policy and recover
  current evidence for the exact candidate on every handoff or request. Stop for
  missing, stale, skipped, incomplete or failed checks. Never push directly to main.
- Open authorized PRs ready for review unless a draft was requested. Verify the
  resulting state and report CI on the exact head. Pending or skipped is not passed.

## Task entry

- Level 0 questions and read-only checks need only this guide and relevant sources.
- For edits, follow [agent task](docs/ai/workflows/agent-task.md). No slash command
  is required. Establish [task context](docs/ai/workflows/task-context.md) at
  entry, verify the selected plan and task before editing and preserve the
  association through handoff and PR. Missing context never implies standalone.
- Freeze the [scope](docs/ai/framework/rules/bounded-task-scope-and-closure.md)
  before editing. State objective, owners, allowed changes, invariants, checks,
  exclusions and stop conditions. Bound audits to a revision and discovery method.
  New findings cannot expand scope. Review only the diff and direct consequences.
- For planned work review feasibility, inputs, outputs, handoffs, failure cases,
  tests and accepted behavior first. Verify old and new behavior on the same source.
  Only the named owner may close a whole plan against reviewed source evidence.
- Level 1 text edits need the file, its authority and focused diff review.
  Level 2 code and tests use [Framework essentials](docs/ai/framework/FRAMEWORK_ESSENTIALS.md),
  [standards](docs/ai/framework/CODING_STANDARDS.md) and the affected owner.
  For Level 3 architecture, public API or cross-owner changes also read relevant
  [architecture](docs/ai/framework/ARCHITECTURE.md) and [workflow](docs/ai/framework/WORKFLOW.md).
- Route through [Framework](docs/ai/framework/README.md), [Apps](docs/ai/apps/README.md),
  [SDK](docs/ai/sdk/README.md) or [Tools](docs/ai/tools/README.md). Check nested
  instructions even when starting at the repository root. Use the [skill index](docs/ai/skills/README.md)
  for specialist procedures. Use Context7 for external APIs per `.antigravity/rules.md`.
  Treat `docs/ai/project/` as historical.

## Implementation

- Before development inspect existing Asyra docs, public Core APIs, Preset,
  utilities, registries and usages, including input and shortcuts. Name the
  existing capability and owner or the concrete gap. Reuse supported paths.
  Use semantic capability checks and reserve exact types for type-specific rules.
- Use public `@asyra/package-name` imports across packages. Keep domain behavior in
  Apps and use typed events. Implement the current contract without unrequested
  [compatibility](docs/ai/framework/rules/no-unrequested-compatibility.md).
- For a [bug fix](docs/ai/framework/rules/bugfix-test-first.md), check existing
  tests first. If needed, add a permanent regression and prove failure before
  production edits. Fix the first incorrect owner. Never hide defects with
  [patches or fallbacks](docs/ai/framework/rules/no-patch-fixes.md).
- Before introducing or renaming identifiers resolve [ownership, naming and persistence](docs/ai/framework/rules/naming-and-persisted-identities.md).
  Run `yarn lint:naming` before implementation, after the first such slice and at
  stage boundaries. Append display metadata with a spaced `-`. Preserve saved names.
- For new Apps and App features or refactors read [composition](docs/public/start/custom-composition.md)
  and [App optimization](docs/ai/framework/rules/app-optimization-and-maintainability.md)
  before coding. Design update boundaries and use granular subscriptions.
  Avoid React.memo and props comparisons.
- For recurring work or shared derived data apply [computation ownership](docs/ai/framework/rules/computation-ownership-and-reuse.md)
  before implementation. Prove work counts, correctness and invalidation.
- After multiple failed iterations or exceeding a user time limit stop patching,
  re-audit the bounded task and [revise and review the plan](docs/ai/framework/rules/task-iteration-replan.md).

## Module extensions

Prefer TS or TSX for product code, MJS for Node automation, CJS for explicit
CommonJS and JS for distributed code and CLI entry points. Follow runtime needs.

## Verification and delivery

- Run focused checks for affected behavior and direct consumers only. Full local
  suites, local CI and unrelated validation require explicit user scope, even for
  review, commit, push or PR requests. This overrides broader workflow defaults.
  Avoid rerunning unrelated branch changes or previously validated work.
- Follow [test ownership and environments](docs/ai/framework/rules/test-layering.md).
  Separate business logic, integration, presentation and complete browser
  journeys. Preserve each assertion and scenario when changing environments.
- Follow [test and file maintenance](docs/ai/framework/rules/file-and-test-maintainability.md).
  Split oversized files by responsibility. Use observable completion and no
  per-case or hook timeouts for functional tests. Preserve fail-fast, CPU, outer
  hang guards, product deadlines and cleanup. Mock with `instance.method = vi.fn()`.
- Apply [visual review](docs/ai/framework/rules/visual-review-microscope.md) for
  rendering claims. Prove reported geometry in source space and inspect details.
- Only explicit E2E commands and dedicated scheduled browser jobs may run browser
  checks or discovery. Keep ordinary and PR commands source-only, including aliases,
  helpers and child processes. No changed file, hook or environment can promote a
  source check to E2E. Select affected cases only within explicit E2E runs.
- **Local E2E before every branch push** applies repository-wide. Run
  `yarn validate:local --e2e --run` during the task. Before each push, opening
  or updating any PR (including drafts), marking it ready or merging, fetch both
  branches and verify the clean candidate with `yarn validate:local --verify-e2e <run-id>`.
  Follow [local validation](docs/ai/workflows/local-affected-validation.md) for
  verified reuse, manual and hardware checks. Record the commit, run ID, reused
  producers, scenarios, commands and outcomes. Explain any `not-required` result.
- **Before pushing**, complete scoped checks and the security audit. Install
  or verify the shared pre-push hook with `yarn hooks:install`. Never bypass it.
  For routing changes pass all sixteen requirements with `yarn validate:routing`. Run
  `yarn validate:delivery <run-id>` on the clean candidate against the fetched
  target and expected remote branch tip.
- **Before merging through any interface**, fetch both refs. Match the clean checkout to the
  PR head, run `yarn validate:local --check-target` and reverify E2E. Confirm
  every required check passed on that head from its expected producer. Recheck
  both tips immediately before merging. Reassess and verify if either changed.
  Confirm the integrated tree and the main integration checkpoint afterward.
- Identify the [delivery stage](docs/ai/framework/rules/release-update-guidance.md)
  before selecting checks. Validate each stage's own outputs and use local
  candidate tarballs for package integration. Report later prerequisites separately.
  Release the whole Framework allowlist at one exact version. Keep CLI, SDK, App,
  tool and root versions independent per [version topology](docs/ai/framework/rules/release-version-topology.md).
- Follow [security](docs/ai/framework/SECURITY.md). Run `yarn security:audit` before
  delivery. Direct findings and scanner failures block. Retain indirect advisories.
- Report changed behavior, exact checks, evidence and unverified limits.
