# Agent protocol

Load by outcome and owner. Current contracts and source override cached skills,
examples and history.

## Language and files

- Reply in Traditional Chinese (Taiwan) or English. Never use Simplified Chinese.
- Write project content in English, including commits and GitHub. Traditional
  Chinese is limited to required localization or necessary test data.
- Never write, move, copy or delete outside the project. Preserve other changes,
  formal tests and fixtures. Keep evidence in the main checkout's `tmp/<task-name>/`.
  Follow [diagnostics](docs/ai/workflows/diagnostics.md) for output, processes and cleanup.
- Preserve local `.env` files and backups. Create missing files from `.env.example`.
  Never clear, overwrite, stage or share them. Keep portable examples with
  blank secrets. Keep machine paths local.
- External links in rendered Markdown and websites require `target="_blank"`
  and `rel="noopener noreferrer"`. Use HTML when needed.

## Authority

- One writer per worktree. Use feature branches only. Check branch, worktree,
  status and collisions. Create linked worktrees under the main repository's
  `.worktrees/`. Base main-bound work on fetched `origin/main`. On entry and
  resumption compare checkout and target rules including Git policy. Sync
  missing rules or verifiers here only. Preserve other checkouts.
  Check worktree isolation before installs or tests. Never borrow `node_modules`,
  workspace links or `dist`. Verify the shared pre-push hook via `yarn hooks:install`.
- Single agent by default. Do not spawn, suggest, dispatch or schedule agents
  unless the user explicitly requests multi-agent work for this task.
- Require explicit approval for new packages, dependencies, tools, binaries or upgrades
  to runtimes or tools. Allow installs declared in manifests and lockfile.
- Apply [Git policy](docs/ai/workflows/git-commit-push-policy.md). Local commits
  may close validated steps after staged review. Require separate authority
  for push, PR, merge, history rewrites, tags, publication and deployment.
  A PR request permits only its minimum push unless forbidden.
- **Authorization never waives verification.** Recover exact candidate evidence
  at every request or handoff. Stop on missing, stale, skipped, incomplete or
  failed checks. Never push to main.
- Open authorized PRs ready for review unless the user requests a draft.
  Verify state and CI on the exact head. Pending is not passed.

## Task entry

- Level 0 reads need this guide and relevant sources. For edits follow
  [agent task](docs/ai/workflows/agent-task.md). Verify [task context](docs/ai/workflows/task-context.md)
  and plan at entry and handoff, including PRs. Never infer standalone.
- Freeze the [scope](docs/ai/framework/rules/bounded-task-scope-and-closure.md)
  before editing. State objective, owners, allowed changes, invariants, checks,
  exclusions and stop conditions. Bound audits to a revision and discovery method.
  New findings cannot expand scope. Review only the diff and direct consequences.
- Review feasibility, handoffs, failures and tests first. Verify old and new
  behavior on the same source. Only the named owner may close a reviewed plan.
- Level 1 text edits need the file, its authority and focused diff review.
  Level 2 code and tests use [Framework essentials](docs/ai/framework/FRAMEWORK_ESSENTIALS.md),
  [standards](docs/ai/framework/CODING_STANDARDS.md) and the affected owner.
  For Level 3 architecture, public API or cross-owner changes also read relevant
  [architecture](docs/ai/framework/ARCHITECTURE.md) and [workflow](docs/ai/framework/WORKFLOW.md).
- Route through [Framework](docs/ai/framework/README.md), [Apps](docs/ai/apps/README.md),
  [SDK](docs/ai/sdk/README.md) or [Tools](docs/ai/tools/README.md). Check nested
  instructions from any entry. Use the [skill index](docs/ai/skills/README.md).
  Use Context7 for external APIs per `.antigravity/rules.md`.
  Treat `docs/ai/project/` as historical.

## Implementation

- Before development name the existing capability and owner or specific gap.
  Inspect docs, public Core APIs, Preset, utilities, registries and callers,
  including shortcuts and input. Reuse supported paths. Check capabilities
  semantically. Use exact type checks only for type-specific contracts.
- Use public `@asyra/package-name` imports across packages, typed events and
  App-owned domain behavior. No unrequested [compatibility](docs/ai/framework/rules/no-unrequested-compatibility.md).
- For a [bug fix](docs/ai/framework/rules/bugfix-test-first.md), check existing
  tests first. If needed, add a permanent regression and prove failure before
  production edits. Fix the first incorrect owner. Never hide defects with
  [patches or fallbacks](docs/ai/framework/rules/no-patch-fixes.md).
- Before introducing or renaming identifiers resolve [ownership, naming and persistence](docs/ai/framework/rules/naming-and-persisted-identities.md).
  Run `yarn lint:naming` before implementation, after the first such slice and at
  stage boundaries. Append display metadata with a spaced `-`. Preserve saved names.
- Before App features, refactors or new Apps read [composition](docs/public/start/custom-composition.md)
  and [App optimization](docs/ai/framework/rules/app-optimization-and-maintainability.md).
  Design update boundaries and granular subscriptions. Avoid React.memo and props comparisons.
- For recurring work or shared derived data plan [computation ownership](docs/ai/framework/rules/computation-ownership-and-reuse.md)
  first. Prove work counts, correctness and invalidation.
- After multiple failed iterations or exceeding a user time limit stop patching,
  re-audit the bounded task and [revise and review the plan](docs/ai/framework/rules/task-iteration-replan.md).

## Module extensions

Prefer TS or TSX for product code, MJS for Node automation, CJS for explicit
CommonJS and JS for distributed code and CLI entry points. Follow runtime needs.

## Verification and delivery

- Focus checks on changed behavior and direct consumers. Full local suites,
  local CI and unrelated checks require explicit scope even for review,
  commit, push or PR. This overrides workflow defaults. Reuse valid evidence.
- Follow [test layers](docs/ai/framework/rules/test-layering.md) and
  [maintenance](docs/ai/framework/rules/file-and-test-maintainability.md).
  Split by responsibility. Functional tests use observable completion without
  case or hook timeouts. Keep fail-fast, CPU and outer hang guards, deadlines
  and cleanup. Mock with `instance.method = vi.fn()`.
- Apply [visual review](docs/ai/framework/rules/visual-review-microscope.md) for
  rendering claims. Prove reported geometry in source space and inspect details.
- Only explicit E2E commands or dedicated scheduled browser jobs may run
  browser checks and discovery. Ordinary and PR commands stay source-only
  through aliases, environments, hooks, helpers and child processes.
- **Local E2E before every branch push.** Run affected cases during the task.
  Before push, PR creation or update (even drafts), ready or merge, fetch
  both refs and reverify E2E on the clean candidate. Use
  [local validation](docs/ai/workflows/local-affected-validation.md) for commands,
  evidence, verified reuse, manual and hardware checks. Explain `not-required`.
- Enforce [delivery verification](docs/ai/workflows/git-commit-push-policy.md#delivery-verification).
  Before push require scoped checks, audit, all sixteen routing checks when
  selected, and a valid delivery receipt. Never bypass the shared hook.
- Before merge through any interface follow [source synchronization](docs/ai/workflows/git-commit-push-policy.md#source-synchronization).
  Require a clean exact head, target and E2E verification, expected producers
  and passing checks. Recheck both tips immediately, revalidate any change
  and confirm the integrated tree and main checkpoint afterward.
- Verify [this stage's outputs](docs/ai/framework/rules/release-update-guidance.md).
  Use local candidate tarballs. Report future prerequisites separately. Release
  the Framework allowlist together at one version and keep other owners
  independent per [version topology](docs/ai/framework/rules/release-version-topology.md).
- Apply [security](docs/ai/framework/SECURITY.md) before delivery. Direct
  findings and scanner errors block. Retain indirect advisories.
- Report each requested outcome, actual checks, evidence and remaining limits.
