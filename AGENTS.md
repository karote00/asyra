# Agent Protocol

**Universal AI entry point** - Classify the request before loading project context.

## Rule Loading Policy

Start every task with a brief triage based on the user's request and the files
being touched. Load only the rules needed for that scope, then expand context if
the task proves riskier than it first appeared.

For implementation, bug-fix, refactor, and documentation requests, use
`docs/ai/workflows/agent-task.md` to select the existing workflow and applicable
skills from the requested outcome. The user does not need to name a slash
command. Read-only questions keep the Level 0 path below.

### Always-On Rules

These rules apply to every task without requiring additional document reads:

- User-facing conversation may use Traditional Chinese (Taiwan usage) or English.
  Never use Simplified Chinese.
- Write all project-authored content in English, including source code, comments,
  identifiers, documentation, plans, scripts, test names, commit messages, and
  GitHub content (PR titles/descriptions, issues, reviews, and comments).
  Traditional Chinese is allowed only for required i18n parameters/resources
  or test data that genuinely needs Traditional Chinese to verify the behavior.
  These exceptions do not apply to surrounding documentation or test descriptions.
  The conversation language never overrides the project language requirement.
- Do not write, move, copy, or delete files outside the project. Read-only access outside the project is allowed.
- External links in project-authored websites and rendered Markdown must open
  in a new tab. Use an HTML anchor with `target="_blank"` and
  `rel="noopener noreferrer"` when Markdown syntax cannot express that
  behavior. Follow `docs/ai/framework/CODING_STANDARDS.md`.
- On a non-main feature branch, local commits are allowed at completed,
  validated step/stage boundaries. Never push unless the user explicitly
  requests the remote operation. Follow
  `docs/ai/workflows/git-commit-push-policy.md`.
- **Authorization never waives verification.** In every conversation, even
  for a direct request to push or merge an existing PR, read the Git policy
  above and verify the required evidence for the exact candidate. Recover
  the actual records across handoffs. A previous chat, PR summary or green
  CI alone cannot prove local validation. Stop the operation until missing,
  stale, skipped, failed or incomplete required checks are resolved.
- **Open pull requests ready for review by default.** The project owner
  explicitly requests direct non-draft creation for every authorized PR.
  Set `draft: false` when the tool offers that option. Create a draft only
  when the user explicitly requests one. Verify the resulting PR state and
  report CI for the current head separately. Skipped CI is not a pass.
- **Local E2E before every branch push** applies repository-wide. Run
  affected E2E during the task with `yarn validate:local --e2e --run`.
  Before every push, opening or updating a PR (including drafts), marking
  it ready, and merging, fetch the target and verify the clean candidate
  with `yarn validate:local --verify-e2e <run-id>`. Reuse only verified
  results. Explain a genuine `not-required` selection. Complete additional
  affected manual or hardware checks in their required environment. Record
  the commit, run ID, reused producers, scenarios, commands and outcomes.
- **Before pushing**, complete the scoped checks and security audit, install
  or verify this clone's shared pre-push hook with `yarn hooks:install`.
  Never bypass it. For routing changes, first pass all sixteen requirements with
  `yarn validate:routing`. Run `yarn validate:delivery <run-id>` on the clean
  commit against the fetched target and expected remote branch tip.
- **Before merging through any interface**, fetch both branches, match the
  clean local commit to the PR head, run `yarn validate:local --check-target`
  and reverify local E2E. Confirm the current required checks passed for that
  head from the expected producers. Recheck both tips immediately before
  merge. If either moves, reassess and verify again. Confirm the merged tree
  and, for `main`, the integration checkpoint afterward.
- Only explicit E2E commands and dedicated scheduled browser jobs may start
  browser checks or discovery. PR commands and ordinary checks must remain
  source-only in every environment, including their aliases, helpers and
  child processes. Never run SDK or production browser tests from PR jobs.
  Changed files, settings, hooks and environment variables must never
  promote a source check to E2E. Use affected paths only to select cases
  within an explicitly requested E2E run.
- Dependency security audits retain indirect-only advisories without blocking
  delivery. Direct-dependency findings and scanner failures remain blocking.
  Use the shared policy and command in `docs/ai/framework/SECURITY.md`; do not
  hide advisories or require per-advisory exceptions for indirect dependencies.
- Create new linked worktrees under the main repository's `.worktrees/`
  directory, never inside `.git/`. Follow the worktree location and collision
  rules in `docs/ai/workflows/git-commit-push-policy.md`.
- Start new main-targeting worktrees from the fetched `origin/main`. At
  worktree entry read the current target's delivery rules in `AGENTS.md`
  and the Git policy, including when resuming an older branch. Verify
  `yarn hooks:install` in the task checkout. Synchronize a missing rule or
  verifier through the task branch only. Never update another conversation's
  checkout to propagate rules.
- Do not overwrite unrelated user changes in a dirty worktree.
- Identify the current delivery stage before selecting checks or classifying
  findings. Follow this order for a coordinated release: Framework development
  → App development → CLI development → SDK development → Framework package
  release → CLI release → SDK release → website update → GitHub project release.
  A full development review covers the requested owners at the current stage.
  Use local candidate tarballs for cross-package integration and report future
  release prerequisites separately. Follow the stage criteria in
  `docs/ai/framework/rules/release-update-guidance.md`.
- Release all packages on the Framework allowlist together at one exact
  version, including unchanged packages. Keep CLI, SDK, app, tool and root
  versions independent. Follow `docs/ai/framework/rules/release-version-topology.md`.
- Each workflow validates its own outputs: development checks source behavior;
  closeout records completed plans; publishers validate artifacts and deliveries;
  project release updates use owner `unreleased.md` streams. Follow
  `docs/ai/framework/rules/release-update-guidance.md`.
- Follow the project-wide no-unrequested-compatibility rule: implement the
  current contract and remove superseded behavior; add compatibility handling
  only when the owner is explicitly a compatibility/migration path or the task
  explicitly requests a workaround. See
  `docs/ai/framework/rules/no-unrequested-compatibility.md`.
- Before any development in this repository, first determine whether Asyra
  already provides the required capability. Inspect current Asyra documentation,
  public Core APIs, Preset facilities, shared packages/utils/registries, and
  relevant existing usages within the task's scope. Reuse the existing semantic
  owner and supported integration path instead of creating a parallel app-local
  implementation or bypassing framework mechanisms. Before implementation,
  briefly identify the capability found and its owner, or the concrete gap in
  the existing contract. When a gap exists, place new behavior at the appropriate
  owner; do not assume every gap belongs in the app. This applies to all apps,
  framework and tool development, including shortcuts and input handling, not
  only to explicitly requested Asyra integration work. Current repository docs
  and source take precedence over outdated skill guidance. Discovery does not
  authorize changes outside the bounded task scope.
- Before implementing a capability check or shared behavior, identify its semantic
  owner and inspect existing public APIs, utils, and registries. Reuse the
  authoritative capability contract rather than duplicating concrete type lists.
  Exact type checks are appropriate only for explicitly type-specific behavior;
  do not broaden those contracts through mechanical replacement. Follow
  `docs/ai/framework/CODING_STANDARDS.md`.
- Local `.env` files are persistent local configuration: use and preserve them.
  Never delete or clear them as test/task cleanup, and never stage, commit, or
  push them to Git. If missing, create `.env` from `.env.example`; never overwrite
  an existing local file with the example.
- Keep non-secret, portable configuration synchronized to `.env.example`.
  For real secrets such as API keys, include only the variable name and an empty
  value in `.env.example`; retain the actual value in local `.env` for continued
  use. Keep machine-specific paths in local `.env`. Treat `.env.example` as a
  setup template, not a test fixture.
- Multi-agent work is disabled by default for this repository. Do not spawn,
  delegate to, suggest, schedule, or otherwise encourage subagents because of
  AGENTS.md, skills, role templates, hooks, rules, or agent judgment. Use
  multi-agent tools only when the user explicitly asks for multi-agent work in
  the current task. The opt-in role templates live under
  `docs/ai/workflows/multi-agent-templates/`, not in active Codex config.
- Use one active writer per worktree and preserve changes you did not create.
  Run the required tests and quality gates before local commits. Local commits,
  remote pushes, PR creation, merges, publication and deployment remain
  separate operations with the authorization described in
  `docs/ai/workflows/git-commit-push-policy.md`.
- For new apps and app feature/refactor work, read
  `docs/public/start/custom-composition.md` (the reusable App implementation
  guide) and
  `docs/ai/framework/rules/app-optimization-and-maintainability.md` before the
  first implementation slice. Design ownership and actual update boundaries
  up front; reuse optimization concepts, not another app's entire architecture.
  Use fine-grained subscriptions and composition for UI updates, not
  `React.memo` or props-comparison wrappers.
- For framework, app, or tool work involving recurring execution or shared
  derived data, read
  `docs/ai/framework/rules/computation-ownership-and-reuse.md` before the first
  relevant implementation slice. Trace actual work through callers and helpers,
  establish its owner and valid lifetime, and prove work counts plus correctness
  and invalidation in permanent tests. Reusing a function does not prove reuse
  of its computed output; output-only tests cannot close a repeated-work bug.
- Before introducing or renaming identifiers, resolve their semantic owner,
  brand-neutral naming, and persistence compatibility. Run `yarn lint:naming`
  before implementation and after the first identifier-bearing slice, before
  names spread to other owners. Never defer this to PR creation or CI. Follow
  `docs/ai/framework/rules/naming-and-persisted-identities.md`.
- Join project-authored display names and appended metadata only with `-`
  (ASCII hyphen), never a middle dot or a slash. This includes objects,
  experiments, methods/versions, runs, and reports. Preserve
  user-authored names and immutable saved evidence; do not normalize them on load.
- Follow main branch protection before making code or documentation changes.
- Obtain explicit user approval before adding any third-party package,
  dependency, binary, or development tool. Installing dependencies already
  declared by the project manifests and lockfile does not require renewed
  approval.
- Obtain explicit user approval before upgrading Node.js, Yarn, a package
  manager, or any other environment/runtime tool.
- Focused local tests for modified behavior and directly affected consumers are
  authorized without a separate request. Select the smallest relevant test files
  or cases, including regression tests needed for the current change. Do not run
  full local test suites, local CI, or broadly selected validation across unrelated
  owners unless the user explicitly requests that scope. Implementation, review,
  commit, push and PR requests do not implicitly authorize full local testing.
  This scope restriction overrides broader automatic test execution instructions
  in workflows, plans and skills. Do not select all branch-versus-main changes
  when only the current changes need verification, or rerun already validated
  unrelated work. Report exactly what ran and what remains unverified; preserve
  fail-fast, CPU, time, process-ownership and cleanup guards. Test authorization
  does not authorize dependencies, upgrades, publishing, tagging, merging or
  deployment. Required delivery checks still apply within their defined
  scope. Never use the limit on unrelated testing to skip them.
- Freeze a bounded task contract before editing. Reading may expand to resolve
  risk, but rules and discoveries must not independently expand mutation scope.
  Task prompts may reference an existing plan's explicit task contract instead
  of repeating project rules; verify that contract exists in the chosen base.
  Follow `docs/ai/framework/rules/bounded-task-scope-and-closure.md`.
- Establish explicit task/plan association at task entry and preserve it in
  handoffs and PRs. Workers verify the selected plan/task before editing;
  missing context is not an implicit standalone task. Follow
  `docs/ai/workflows/task-context.md`.
- For plan-driven work, review feasibility, ownership, handoffs, test cases
  and the preservation of accepted behavior before implementation. Verify
  new and existing behavior on the same source. Use the plan and the owning
  tests to establish completion. Follow `docs/ai/workflows/task-context.md`.
- For every bug fix, first verify whether existing formal tests detect the bug; if not, add or strengthen the formal regression test before implementation.
- Split oversized files by responsibility. Before fixing a slow or timed-out
  test, assess its necessity, oracle, local/CI environment and failure owner;
  use observable completion and deterministic assertions. Disable per-case
  and per-hook time limits for functional tests, including runner defaults.
  Preserve outer job hang guards, cleanup, actual product deadlines and
  explicitly controlled performance contracts. Follow
  `docs/ai/framework/rules/file-and-test-maintainability.md` across all owners.
- Follow the Critical Rules section in this file.

### Module extensions

Prefer TypeScript for Framework, Apps and SDK source, TSX for JSX, .mjs
for Node automation and build scripts, .cjs for explicit CommonJS and .js
for distributed JavaScript and CLI entry points. Developers and AI agents
may choose another extension when the runtime, package type, build tools or
local conventions warrant it. These are defaults, not lint requirements.

### Triage Levels

#### Level 0: Read-only or direct answer

Examples:

- Answer a question.
- Explain existing behavior.
- Inspect one or a few files.
- Run a read-only command.

Required context:

- `AGENTS.md`
- Directly relevant files only. For a read-only review of a Framework change,
  include the [composability review](docs/ai/framework/rules/composability-review.md)
  and use the relevant questions.

Do not load the full framework or app docs unless the answer depends on them.

#### Level 1: Low-risk local documentation or text change

Examples:

- Edit a small section of documentation.
- Fix wording, formatting, or a narrow instruction.
- Update non-behavioral metadata.

Required context:

- `AGENTS.md`
- The file being edited.
- Any directly linked source-of-truth document whose rule is being changed.

Run a focused diff review before finishing.

#### Level 2: Code, tests, or behavior change

Examples:

- Modify implementation code.
- Add or change tests.
- Change package behavior.
- Touch build, lint, or runtime configuration.

Required context:

1. **[docs/ai/framework/README.md](docs/ai/framework/README.md)** - Framework context index and read order.
2. **[docs/ai/framework/FRAMEWORK_ESSENTIALS.md](docs/ai/framework/FRAMEWORK_ESSENTIALS.md)** - Core framework rules and constraints.
3. **[docs/ai/framework/CODING_STANDARDS.md](docs/ai/framework/CODING_STANDARDS.md)** - **MONOREPO IMPORT RULE** and implementation standards.
4. Relevant package, app, or workflow docs based on the touched files.
5. For Framework implementation and review, read the
   [composability review](docs/ai/framework/rules/composability-review.md)
   and apply only the questions relevant to the change.

#### Level 3: Architecture, cross-package, or product-flow change

Examples:

- Change event contracts, package boundaries, or public APIs.
- Change rendering, persistence, transactions, active plans, or workflow behavior.
- Fix bugs that could be hidden by fallback output or patch-specific logic.

Required context:

1. Everything from Level 2.
2. **[docs/ai/framework/ARCHITECTURE.md](docs/ai/framework/ARCHITECTURE.md)** - Framework architecture contracts.
3. **[docs/ai/framework/WORKFLOW.md](docs/ai/framework/WORKFLOW.md)** - Framework execution workflow.
4. **[docs/ai/apps/README.md](docs/ai/apps/README.md)** and the relevant app docs when the task is app-specific.
5. **[docs/ai/tools/README.md](docs/ai/tools/README.md)** and the relevant tool docs when the task changes project-owned development tooling.
6. Relevant files under **[docs/ai/framework/rules/](docs/ai/framework/rules/)**, **[docs/ai/skills/](docs/ai/skills/)**, or **[docs/ai/workflows/](docs/ai/workflows/)**.

## Context Routing

- **Framework tasks**: follow `docs/ai/framework/*` as source-of-truth.
- **SDK tasks**: start with [the SDK documentation](docs/ai/sdk/README.md) for embedding contracts, plans, and packed-consumer verification.
- **App tasks**: follow `docs/ai/apps/<app>/*` as source-of-truth.
- **Tool tasks**: follow `docs/ai/tools/<tool>/*` as source-of-truth.
- **Legacy reference only**: `docs/ai/project/*` (use for historical context, not primary contracts).

## Quick Reference

- **Testing**: `yarn test:workspaces:local` / `yarn test:workspaces:ci`
- **Lint**: `yarn lint` (check) / `yarn eslint . --fix` (fix)
- **Build**: `yarn react:build`
- **Architecture**: Communication-Driven Development (CDD) with typed events

## Operational Diagnostics Hygiene

Codex renderer CPU, agent UI load, terminal log volume, dev-server CPU, test
runner CPU, browser CPU, and project runtime CPU are separate signals. Do not
infer product owner step, correctness, or runtime performance conclusions from
Codex UI CPU behavior.

Diagnostics must stay narrow and accountable:

- Store generated temporary test and diagnostic output under the main
  repository's `tmp/<task-name>/`, including logs, screenshots, recordings,
  scratch data and command-output files. In a linked worktree, resolve this
  against the main repository root, not the worktree root. Do not place these
  outputs directly in the repository root, `tmp/`, `.worktree/` or `.worktrees/`.
- Remove temporary test outputs when they are no longer needed and no process
  uses them. Preserve referenced evidence under its task directory with a
  traceable path mapping when relocating historical records; update current
  references. Never treat formal test sources or fixtures, persistent App data,
  local `.env` files or their configuration backups as disposable test output.
- Every diagnostic command must answer one explicit question.
- Command output must be proportional to that question.
- Inspect large diffs through `git diff --stat`, `git diff --name-only`, `rg`,
  and bounded `sed` ranges by default.
- In a heavily dirty worktree, use Git diff only as an inventory tool unless a
  specific current-task file must be reviewed. Prefer `git status --short`,
  `git diff --stat`, `git diff --name-only`, and
  `git diff --cached --name-status`. Do not run raw `git diff`,
  `git diff --cached`, or `git show` without explicit path limits and bounded
  context.
- When dirty files exceed 30, do not inspect large raw diffs. Build a file
  inventory first, then read only current-task files. For deleted files, inspect
  filenames only unless the user explicitly asks to audit deleted content.
- Deleted diff content is not source-of-truth. Do not use deleted code,
  historical diff hunks, or removed tests as behavior authority. Current files,
  active specifications and formal tests are the authority.
- When active specifications exist, they override historical diff
  content. Do not resurrect removed behavior from deleted files or old tests.
- Full stdout is opt-in, not the default.
- Long gate failures must be summarized first: failing test name, assertion
  error, relevant stack frame, budget summary, and artifact path.
- When a test or gate takes too long to report useful progress, pause and
  consider splitting it into smaller focused files, describe blocks, or exact
  test titles before continuing broader validation. Slow geometry or visual
  contracts must be isolated so one expensive case does not hide unrelated
  failures or waste repeated verification time.
- Performance gates must extract budget summaries instead of dumping full logs.
- Process diagnostics must use fixed-width, bounded output.
- Dev servers and test processes started by the agent must be PID-tracked.
- Extra ports must be cleaned up after use.
- Same-project port takeover is pre-authorized by the user. Verify the current
  listener PID, cwd, service version and project ownership, then replace that
  service directly without asking again, including across worktrees/tasks in
  this repository. Record the successor PID and clean up temporary ports. This
  does not authorize stopping services belonging to another project.
- Progress updates must describe the current gate, purpose, and current finding,
  not raw logs.
- If work must stop for discussion, user input, or a user-requested inspection
  checkpoint, send a system notification when the host environment supports it.
- If the user asks to inspect a milestone, notify only after the required
  evidence for that milestone is complete.
- If Codex renderer CPU spikes, stop issuing large-output commands, inspect a
  short top-CPU view, and report whether agent-started server or test processes
  are still running.

Log is evidence, not a context dump.

## Universal Workflows

For guaranteed process execution, use these workflows:

- **`/feature <description>`** - New feature development with automatic CDD compliance
- **`/refactor <description>`** - Code refactoring following architecture patterns
- **`/bugfix <description>`** - Systematic bug fixing with regression prevention
- **`/docs <task>`** - Comprehensive documentation updates with quality standards

Each workflow automatically loads appropriate skills and should follow the active context contracts in `docs/ai/framework/*` and `docs/ai/apps/*`.

### Skills & Capabilities

For available AI agent skills and domain expertise, see **[docs/ai/skills/](docs/ai/skills/)**.

### Quick Skill Usage

- **List skills**: `npx openskills list`
- **Load skill**: `npx openskills read <skill-name>`
- **Install project skills to runtime**: `./scripts/install-skills.sh`

> ⚠️ **Important**:
>
> - **For workflows**: Use `/feature`, `/refactor`, `/bugfix`, or `/docs` commands for guaranteed process execution
> - **For skill installation**: Use:
>
> ```bash
> ./scripts/install-skills.sh
> ```
>
> Running `npx openskills sync` without output flag will overwrite AGENTS.md with skills data.

### Key Skills Available

- **git-operations** - Git/gh CLI separation rule
- **frontend-design** - React/Next.js UI design
- **webapp-testing** - Playwright testing
- **mcp-builder** - MCP server creation
- And more... see SKILLS.md for complete catalog

## Common Commands

### Testing

```bash
yarn workspace @asyra/<app> test:local  # One app, local format
yarn workspace @asyra/<app> test:ci     # One app, CI format
yarn test:workspaces:local              # Workspace source tests
yarn test:workspaces:ci                 # Workspace source checks in CI mode
```

### Linting & Formatting

```bash
yarn lint  # Lint the repository
yarn lint:asyra-fieldscope     # Lint one app
yarn eslint . --fix      # Auto-fix repository lint findings
```

### Building

```bash
yarn react:build    # Production build
yarn workspace @package/name build  # Package-specific build
```

## Key Principles

- **Event-Driven Architecture**: No direct package dependencies, use `@asyra/reactive-events`
- **Behavior-Focused Tests**: Document behavior, not coverage
- **Check Config Files**: Never hardcode formatting preferences
- **Quality Gates**: Tests pass + lint clean + build succeeds

## Critical Rules

- **🚨 NAMING BEFORE IMPLEMENTATION**: Choose identifier ownership, neutral names, and persisted/wire compatibility before implementation. Run the formal naming gate before propagating new names and at completed stage boundaries; do not defer naming review until PR creation. Follow `docs/ai/framework/rules/naming-and-persisted-identities.md`.
- **🚨 BOUNDED TASK SCOPE AND CLOSURE RULE**: Before editing, freeze the objective, authorized mutation scope, fixed discovery methods for audits/reviews, required gates, exclusions, and stop conditions. Project rules may block, require evidence, or stop in-scope work, but they cannot independently authorize out-of-scope implementation. After editing begins, final review is limited to the diff, direct consumers, regressions caused by the diff, and the frozen gates; do not open new repository-wide discovery. Follow `docs/ai/framework/rules/bounded-task-scope-and-closure.md`.
- **🚨 NO UNREQUESTED COMPATIBILITY RULE**: Apply the current contract and remove superseded behavior. Do not introduce compatibility handling for an old version unless the owning path is explicitly for compatibility/migration or the task specifically requests a workaround. Follow `docs/ai/framework/rules/no-unrequested-compatibility.md`.
- **🚨 BUGFIX TEST-FIRST RULE**: Before any bug-fix implementation, verify whether existing formal tests detect the reported failure. If they do not, add or strengthen formal tests/oracles first and prove they fail on the current behavior before changing production code (see `docs/ai/framework/rules/bugfix-test-first.md`). Manual screenshots, one-time diagnostics, and visual inspection are not enough.
- **🚨 MONOREPO IMPORT RULE**: **ALWAYS** use `@asyra/package-name` for cross-package imports, NEVER use relative paths like `../../../other-package` (see `docs/ai/framework/CODING_STANDARDS.md`)
- **Main branch protection** - Work on feature branches only. Never push
  directly to `main`. Explicit merge authorization still requires every
  check in `docs/ai/workflows/git-commit-push-policy.md`.
- **Product verification** - Identify the owner and formal tests before implementation. Run focused checks and verify changed handoffs.
- **🚨 TASK ITERATION REPLAN RULE**: If the current plan has multiple failed implementation iterations, or exceeds a user-provided time limit when one exists, stop local patching and perform a task iteration inside the frozen task contract: re-audit the relevant contracts, owner boundary, tests, and implementation state, then write and self-review a bounded revised plan before starting the next implementation iteration (see `docs/ai/framework/rules/task-iteration-replan.md`). This applies whether or not an explicit goal or plan tool is being used.
- **🚨 NO PATCH FIXES RULE**: NEVER hide a product bug with patch geometry, patch state, patch routing, fallback product output, fixture-specific exceptions, or app-specific visual output. Identify and fix the first incorrect canonical owner step instead (see `docs/ai/framework/rules/no-patch-fixes.md`). This applies to framework code, preset defaults, all apps, visual review, export, hit testing.
- **🚨 VISUAL REVIEW MICROSCOPE RULE**: For visual/rendering closure, follow `docs/ai/framework/rules/visual-review-microscope.md`. Do not claim correctness from low zoom, one overview screenshot, one endpoint, or pixel-existence checks. User-reported exact geometry must become a formal source-space oracle first whenever possible; E2E screenshots are later-step evidence, not stroke semantics authority.
- **Context Priority**: Use `docs/ai/framework/*` and `docs/ai/apps/*` first; treat `docs/ai/project/*` as legacy reference
- **External APIs**: Use Context7 MCP server for libraries/frameworks/APIs (see `.antigravity/rules.md`)
- Read `docs/ai/framework/FRAMEWORK_ESSENTIALS.md` before framework work
- Use direct assignment for mocking dynamic methods: `instance.method = vi.fn()`
- Local step/stage commits are allowed after scoped validation and staged-diff
  review. Push authorization includes necessary task-branch fetch/rebase and
  exact lease-protected updates without renewed approval; other history rewrites,
  releases and merges retain their separate authorization requirements. Follow
  `docs/ai/workflows/git-commit-push-policy.md`.
