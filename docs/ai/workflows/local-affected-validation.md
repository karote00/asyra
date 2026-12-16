# Local affected validation

## Product contract

Use `yarn validate:local` to preview affected source checks and add `--run` to execute them.
The default base is the merge base of HEAD and origin/main. Use `--base <ref>`
for an explicit comparison. Even `--full` covers source checks only.
Normal commands cannot run E2E or browser discovery through a changed file,
an alias, an environment variable, a helper or a child process.

## Local E2E before a PR

The task owner runs affected browser checks locally before every branch push,
including the first push, and before opening or updating a PR, including a draft. Preview with `yarn validate:local --e2e` and run
`yarn validate:local --e2e --run`. Fetch the target and use
`yarn validate:local --verify-e2e <run-id>` on the clean candidate. This
recomputes current obligations and also checks the target. Use
`--target origin/<branch>` for another target. An explicit `--base` is for
local exploration and must match the main merge base for handoff. Run
`yarn validate:local --check-target` before merging. It compares paths,
shared validation inputs, workspace consumers and repository contracts.
Fetch again if either ref moves. GitHub requires an up-to-date branch even when the target changes are independent. See [source synchronization](git-commit-push-policy.md#source-synchronization).

### Checking delivery

Install the worktree hook and run `yarn validate:delivery <run-id>` as
described in [delivery verification](git-commit-push-policy.md#delivery-verification).
It rejects a dirty tree, a mismatched push, a moving candidate or target,
missing proof and unclassified PR work. Changes to a canonical public
source, its manifest or the generated source map also require the selected
source map test before delivery. The hosted collector checks the
required routing files against the PR plan. GitHub cannot attest to a local
browser run through this hook.

For multiple fresh local browser workspaces a single Turbo run builds their
combined dependencies. Its task IDs and exit codes must match the workspace
graph exactly. Each worker verifies the same run and output directories.
The receipt includes the build summary. Reused results supply no build files.
The runner inputs in `browserCadence.runnerInputs` distinguish shared,
workspace, Playwright, production and planning work. Recompute planning and
check effective selections on every verification. A planner edit alone does
not invalidate a matching browser result.

### Reusing local results

A new commit, rebase or changed index alone does not expire browser results.
The input digest includes relative imports of selected runner and browser
modules. A retry must have intact results, logs and evidence before an earlier
pass for the same inputs can be reused.
For each currently selected command, compare its executable, arguments,
selectors, runner, relevant configuration, working files, transitive workspace
and resolved lockfile inputs. Keep the same runtime and browser environment,
including `CI` and `PLAYWRIGHT_CHANNEL`. Changes to external services, browser
installations, hardware or test accounts require a fresh run when they can
affect the scenario. No elapsed-time shortcut certifies those inputs.

If only some commands still match, run
`yarn validate:local --e2e --run --reuse <run-id>`. This explicitly selects
one previous successful local run. The runner records each original producer,
executes missing or changed checks and rebuilds prerequisites for fresh tests.
Each real attempt supersedes earlier success for the same command and input
key while pending or unsuccessful. It leaves other keys usable. Keep the
original directories and the local attempt index intact. Missing, failed, partial, cancelled,
altered or unverifiable evidence cannot supply a passing result. Run without
`--reuse` to start fresh. Logs and hashes are local integrity checks, not
signed attestations. Hosted CI, release and publication receipts stay separate.

An empty selection records `not-required`. Explain it in the PR and check the
task's acceptance scenarios. Discovery, skipped cases and software companions
cannot certify missing behavior, manual checks or hardware results. Run any
additional required scenarios locally. Record the commit, run ID, scenarios
and outcomes. A failed or stale result blocks handoff. GitHub cannot inspect
these local files. PR CI independently enforces zero browser execution.

## Local inputs

Inputs union the base-to-HEAD changes, staged changes, unstaged changes and
non-ignored untracked paths. Renames contribute both old and new paths; removals
remain inputs. Git paths are NUL-delimited. Resolve commits before classification;
an invalid base is an error, never an empty successful plan. Record content
fingerprints and Git identities without retaining file contents or local secrets.

## Shared selection

Use `ci-scope.mjs` and `ci-relationships.json` with current and base manifests.
Workspace discovery includes apps, packages and tools plus declared downstream
consumers. Reuse CI's reliable related selection and full-owner fallback.
No separate dependency graph or workspace-name allowlist is permitted. Workspaces
without an E2E contract report not-defined. Existing separately-owned E2E groups
use local command contracts in the same relationship map. Unknown relationships
or missing command contracts block execution rather than silently skipping work.

## Pull request resources

Use `workspaces.checkout` in `scripts/ci/test-cadence.json` to declare
workspace input needs. Dependencies inherit their own policy and each consumer
uses the most inclusive checkout it needs. The default omits Office binary
models and images, large Design samples and Design browser fixtures. The
source checkout retains the Design inputs. Office and scheduled workspaces
use complete checkouts. Classification retains the Git index for every path.

Source changes install root tools and the selected workspace dependency
closure. Resolution changes, Yarn configuration and patches require the
immutable project install. Workers may still use a focused install for script
edits and verified development type declarations. The latter require unchanged
lock descriptors, metadata and resolutions, with every lock change accounted
for by the matching workspace declarations. The shared immutable install and
dependency audit still run for the lock change. An empty check and archive plan skips tool preparation. The aggregate rejects a missing selected job.

On PRs, the scheduler distributes workspaces across the worker limit in
`workspaces.pullRequest` in `scripts/ci/test-cadence.json`. Keep this limit aligned
with the matrix concurrency in `.github/workflows/main.yml`. The scheduler assigns
the heaviest tests first. A missing weight or a build without tests costs one
unit. Weights affect placement only. Each worker checks out the most inclusive
inputs of its members, installs their combined dependency closure once, and
verifies its membership against the original plan. Each member keeps its own
commands and result. Local and scheduled checks keep separate workspace entries.

A single dependency chain with at most one test owner runs in one worker.
A single Turbo invocation builds the chain and each selected owner still
produces its own result. For overlapping parallel workers, one prerequisite
job builds all required parents. Each worker verifies the graph, run, attempt,
source identity, runtime and output digest before using those files. Only
remaining leaf builds use `--only`. The aggregate checks every worker against
the producer digest. Independent builds and scheduled runs use the normal
Turbo dependency graph. No test result is shared by this mechanism.

Ordinary runners exclude manual files even when their environment is inherited.
Use `yarn workspace @asyra/asyra-framework-site test:artwork:local` for artwork.
Run `node --test apps/asyra-framework-site/__tests__/social-preview-live.test.mjs`
with `SITE_URL` set to a running site. The website delivery job checks the
built export explicitly with `STATIC_EXPORT_TEST_ENABLED=1`.
With `NATIVE_DELIVERY_CODEX` configured, use
`yarn workspace @asyra/ai-agent-runtime vitest run --mode native` for native
runtime integrations. Design keeps the native provider cases in its explicit
`test:server-response-harness`. Source validation runs `test:server`.

## Independent source checks

For a fresh installation, the scope job schedules separate `lint`, `naming` and `repository-tests`
workers. Each one runs its own `node scripts/validation-checks.mjs --check`
command, reports elapsed milliseconds and uploads a single result. The
`dependency-validation` job prepares the selected tools once and runs the
selected audit, dependency scans, graph check, declarations and archive
checks. Workers verify the installation archive digest from the same run
before extraction. The built-in naming tests use Node directly when the
manifest command exactly matches the registered tests. They need no tool
archive. Each worker checks out its own source. Partial retries may retain
earlier successful receipts only within the same run and selection. A
later failure, cancellation or missing producer always blocks the aggregate.
`validate` checks the matrix outcome, job identity, exact membership and
per-owner coverage. A sibling's success cannot replace a missing result.

### Planning PR work once

The scope job owns the integration diff. Parser setup and classification share
one file list bound to the base, integration, head, cadence, run and attempt.
The planner resolves each changed input against the manifest snapshots and
indexes its downstream consumers once. The relationship map contains the
selected checks, workspace inputs, build groups, checkout and worker jobs.

The previous push has a different comparison base. Scope projects that delta
onto the admitted inputs once. It records the outstanding workers, retained
builds, type checks, source checks and dependency decisions in the authenticated
history. Each worker and the collector verifies its own inputs and receipts
against these decisions. They never reconstruct the impact from Git.

A literal `.gitignore` at any depth is excluded from the project inputs.
Config files such as `.yarnrc.yml` and the distributable `template/gitignore`
remain distinct. An isolated ignore edit selects no install, scan, test or
build. Required status reports still run. In a PR with other changes, an
authenticated metadata-only update preserves the prior validation selection
and post-merge work. The next update can still use the original receipts.
Missing or stale evidence requires the ordinary cumulative PR plan.

### Reusing results on a PR update

For an ordinary synchronize event the scope job looks up the latest run
for the previous head in the same workflow, repository and PR. Its attempt
must have passed with the same base and a verified integration tree.
A missing parent, different base, failed rerun, partial history or unreadable
artifact forces fresh execution. Target synchronization has its own proof.
Local and scheduled checks never consume PR history.

Scope fingerprints installation inputs once on the integrated checkout.
Root and registered workspace manifests supply Yarn resolution and linking
fields. Ordinary command edits, documentation, tests, source files and
unregistered template manifests do not invalidate dependencies. The lockfile,
Yarn configuration and patches, installer implementation, workflow, file
modes and links participate in the key. Unbounded local inputs such as
workspace install hooks and file dependencies disable sharing.

The parser, dependency job, prerequisite builder and individual workers may
restore an installation from a verified successful PR revision. A full
project installation serves project requests. Focused archives include
the exact worker members and root tools. Script tools have a distinct
profile because lifecycle execution differs. Never restore a parser-only
skip-build tree for a worker. Recheck the runtime and checkout before
extraction. The installed state and linked modules are captured before
checks or builds. Framework declarations are only shared within their run.
Missing, expired or mismatched archives use the selected Yarn install.
A failed extraction stops the job before a partial tree can be used.

Scope classifies the complete PR and the verified difference from its
previous successful head once per comparison. Workers and collectors read
the resulting decisions from the same authenticated history. When the
installed tools match and the remaining workers have verified independent
test selections, the integrated checkout can run the selected source
commands alongside the workspace schedule. A prior successful create-app
archive check covers only the same package list after independent registered
test or inert edits. Installation reuse alone cannot satisfy a check.
A selected security audit still queries the live advisory database. The collector verifies the command
list, per-check receipts and job outcomes. Duplicate producers, a failed
step or a missing receipt block delivery. Other changes keep the
independent jobs. A checkout from a previous run never replaces the
current integration tree.

The scope artifact binds the previous receipts and the complete Git delta
to a digest. Both the worker and the collector check that digest. Each
owner compares its command selection and runtime. The required workspace
matrix stays intact. The scheduler removes a worker only when a successful
receipt covers the same selection and its inputs remain valid. Production
changes invalidate downstream consumers. Test leaves and app documentation
invalidate their owning suites. Framework Site also consumes the sources
listed in the public content manifest. Unknown inputs and shared tooling changes
force fresh results. The collector rejects a missing worker, an extra worker
or a skipped producer without complete inherited coverage.

Only pending workers request prerequisites. The build job verifies the
source run, archive digest, environment and task identities before restoring
still-valid outputs. It builds the remaining tasks in dependency order.
An unavailable archive yields fresh builds. A later push cannot revive an
invalidated owner. For a registered split suite, a change confined to an
ordinary unit test outside its type inputs can reuse the type check. Direct
test results retain the files and passed and skipped case counts.

For a remaining workspace, dispatch the existing runner with just its
affected tests, suites or related inputs. Check the previous contract
against the selection digest and require coverage of every added group.
A direct test must not invoke its cumulative parent command. The collector
checks the physical selection, origin, environment and actual results
before carrying the current contract forward. A direct Node test outside
compiled sources can also use the owner's verified build archive.

Repository Tests runs newly selected files and the files owned by the current
revision. An edit to an existing test can reuse the previous routing and
inventory results when the regular file mode is unchanged and scope proves
the current file passed its source checks. Scope checks syntax, functional
deadlines, imports, indirect commands and file-specific rules on the same
source. The import roots for the additional driver and launcher checks live
in the validation inventory group in `scripts/ci-relationships.json`.

With the same relationship map, runtime and successful source review, scope
follows only the modified test roots and their dependencies. Adding, deleting
or renaming a test, changing its mode or changing shared helpers invalidates
this shortcut. Missing proof requires fresh checks. Ordinary workspace tests
and naming tests stay with their own runners. The Node reporter checks the
actual file summaries against the requested files. The collector verifies
the physical delta separately from cumulative coverage, including every
inherited routing case. File lint and naming retain only coverage outside
the new delta. The root naming checks own repository text rules. Product
suites own their local rules.

Dependency validation scans changed import sources within covered owners.
An uncovered owner or a source deletion requires a scan of that directory
without widening other owners. Manifest and dependency resolution changes
use the baseline classifier. Turbo generation depends on manifests and
graph tools. The security audit queries the current advisory database
whenever selected.

Full ESLint and naming checks use the verified previous tree and apply
their policies to independent changed paths. A delta receipt lists every
checked file and proves deletions from the same Git diff. Configuration, plugin, lockfile, command, workflow, unsupported path
or environment changes require fresh lint. A failed delta blocks delivery.
The original selection, inherited coverage and work performed on this
attempt are visible separately. No runner can substitute a cache entry
from a different PR or a failed attempt.

Local and hosted runs use the same plan and check catalog. File ESLint runs
without glob expansion. It reports checked files and explicitly accounts for
deleted or ignored inputs. A skipped check never implies a full command.
Naming checks read scoped inputs from the digest-verified plan file, including
documentation for the home-path rule. Identity resolution still reads the
manifest index. The aggregate requires exact coverage of selected inputs.

Dependency validation discovers all manifests for import resolution and scans
source only in selected workspaces. Changes to the dependency validator or the
workspace inventory require full scans. Repository tests use isolated dependency
fixtures. Workflow edits do not implicitly invoke deployment, release, dependency
or Turbo graph checks. The normal audit and Turbo checks retain their independent
input guards. The shared plan owns graph validation for PR jobs. Design,
FieldScope and selected production artifact builds call Turbo directly.
Standalone artifact builds and Pages publication retain the graph precheck.
Daily validation includes shared contracts and the dependency scan. Weekly,
release and explicit full runs add the serial build fixtures. The naming gate
owns its two tests. The repository test worker owns the Sim and FieldScope supervisor
contracts. It runs each selected contract once, including on mixed changes.
The product commands invoke the supervisor directly. Public API inventories
resolve source exports. Only scheduled and explicit full validation request a
separate Framework declaration build.

Git ignore rules control version control visibility. The ESLint configuration
owns generated output exclusions independently, so an ignore edit cannot hide
authored code or initiate a full lint. The relationship registry separates
metadata from product inputs. Preserve specific contracts for environment
examples, templates and fixtures. Formatting and installation policies still
invalidate their consumers.

Compare all fields in both workspace manifests. Independent test command changes
in a single file retain each command's contract checks. Adding result reporting
or removing a redundant file probe preserves the actual invocation. A change to
case selection still runs the owning workspace tests. A simultaneous build,
dependency or export change retains product propagation and graph validation.

## Adjusting the test schedule

Edit [test-cadence.json](../../../scripts/ci/test-cadence.json) to change
when a test runs. [ci-relationships.json](../../../scripts/ci-relationships.json)
owns the links between changed inputs, registered tests and their consumers.
Each command reads its selection from the plan or the same registry.

For compound workspace commands, declare the independently runnable tasks in
the workspace manifest and register their order and input routes under
`workspaces.suites`. Change validation runs the union of the selected tasks.
The Design DOM command narrows its declared files with the shared import graph.
Missing or unresolved input coverage retains the owning suite. The three
production bundle probes have their own command for scheduled runs, build
configuration changes and direct edits. The ordinary scheduled command
composes all registered tasks. Keep source command contracts in
`repository.commandGroups`. A contract check belongs to the repository test runner
only once, even if several modified files select it.

| Area | Change validation | Scheduled coverage |
| --- | --- | --- |
| Workspaces | Affected owners and runtime consumers | `workspaces.daily` and consumers first. Weekly adds remaining workspace families. |
| Repository scripts | Registered input groups and directly edited contracts | `repository.weeklyGroups` adds expensive fixtures to daily coverage once a week. Standalone and release tests stay separate. |
| Sim supervised proofs | Directly edited numerical proofs. Other source tests follow their consumers. | `supervised` adds the three numerical proofs weekly. Every cadence passes a file list that excludes the manual experiments. |
| Edited source tests | `workspaces.direct` maps test directories to Node, Vitest with Node or Vitest with jsdom. Test-only changes select the files. Mixed changes retain the normal suite and add files missing from its list. | The scheduled workspace command owns its fixed set. An edited-only file has no implied nightly coverage. |
| Environment-dependent tests | Edits to `workspaces.manual` files check the registration and its conditions. | The named environment enables the native client or browser probe. A skipped probe provides no coverage. |
| FieldScope profiles | Directly edited files from daily groups | `profiles.daily` and `profiles.weekly` use the group names returned by the profile runner. |
| Production artifacts | Local preflight checks direct consumers. Main checks affected direct and transitive consumers once per batch. | Assign each target ID to one of `production.daily` or `production.weekly`. |
| SDK browser consumers and discovery | Local preflight uses `browserChecks`, including Design discovery. PRs keep builds and static contracts. | Daily and weekly cover the consumers and discovery. `browserChecks.localTests` identifies separate manual Chrome tests. |
| Browser files | PRs run no E2E. Local preflight uses affected routes or the scheduled owner's `localSmoke` and directly edited specs. | Each App lists relative paths in `daily`, `weekly`, `hardware` or `manual`. Weekly includes daily. |

Use `yarn workspace <sdk-name> test:e2e:consumer` for an explicit packed SDK browser
check after its build. For Design recording or capture work, run `node --test <file>`
for the affected paths in `browserChecks.localTests`. The knowledge source command
excludes those files. Scheduled discovery uses `node scripts/ci/run-browser-discovery.mjs`.

For example, move one Office spec from `weekly` to `daily` in its App entry.
Keep a single copy. A new browser spec needs a group and any applicable local
routes. Design functional journeys and Sim isolated proofs inherit their
existing case registries. Design lists explicit-environment files in `manual`
and individual case exceptions in `manualTitles`.
BIM landmarks, preview and hardware timing overlays
keep dedicated runners. Hardware and manual entries require the appropriate
environment. Only the BIM hardware lane has an automatic GPU schedule.

Use `node scripts/ci/cadence-inventory.mjs --files` for each file's
`pullRequest` and `local` rules, earliest schedule and owner. Omit `--files`
for counts. The `affected` rule follows consumers, `edited` means a direct
edit, `companion` selects a software proof and `none` excludes execution.
A scheduled owner's registered smoke also runs locally for runtime changes.
The report describes
selection policy. Actual execution requires the corresponding runner evidence.
`owner-only` files have a separate command or sit outside the default test
entry. Template archives have a separate release check.
Run `node --test scripts/__tests__/cadence-inventory.test.mjs` to check
assignments and rejection of malformed selections. Preview local browser work
with `yarn validate:local --e2e` before running affected checks.

### Routing acceptance

Run `yarn validate:routing` from the repository root before accepting a
routing change. The command and the PR selector share the two test files in
`repositoryScriptGroups.routingAcceptance`. Edit that group's inputs when
adding a routing owner. A direct edit to one registered test still selects
that file alone. Product edits and deployment-only workflow changes do not
request the repository-wide replay.

The reporter records the passing case names from the acceptance suite and
its proof helpers. The collector compares those names with the reviewed
list in `scripts/ci/routing-contract.cjs`. Change that list together with
an intentional acceptance change. The collector rejects omitted routing files. A missing
dimension, skipped case, duplicate, cancellation or empty summary blocks
acceptance. The source runner prevents browser source imports and reads
even when child processes construct file names at runtime. Browser-specific
type proofs and source checks run through explicit discovery. Ordinary tests
can still consume shared non-executable fixtures. Run
`node scripts/ci/e2e/check-browser-sources.mjs` to lint browser sources
and check their internal workspace imports. Scheduled browser verification
runs this command independently of product test execution.

Use the same ten checks on every revision.

| Check             | Required evidence                                                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Completeness      | Reconcile repository files, manifests, commands, workflows, tools, configurations and tests with the inventory. Replay each validation input separately. |
| Necessity         | A metadata edit, browser-only input or focused product change must not expand the ordinary suites.                                                       |
| Required coverage | Each edited test reaches its assigned runner or stays excluded as declared. Explicit local discovery selects the affected contracts.                     |
| Isolation         | PR and local source plans exclude browser work. Daily, weekly and release plans retain their assigned checks.                                            |
| Indirect calls    | Follow imports, aliases, package commands and literal subprocess arguments. Reject nested repository runs and implicit test discovery.                   |
| Combined changes  | Mixing independent changes in either order preserves each owner's expected selections.                                                                   |
| Freshness         | Changing a consumed input invalidates its result. Unrelated edits preserve it.                                                                           |
| Failure handling  | Reject empty, partial, duplicate or expanded results and propagate runner failures.                                                                      |
| Work counts       | Schedule a prerequisite build once and pass each selected file to its runner once.                                                                       |
| Cross-push reuse | Compare two consecutive revisions. Prove the retained coverage, invalidated owners, actual commands and origin of each reused result. |

Keep a failing example and a passing counterexample for each new routing
defect. Compare the reported inventory counts and failing paths between
revisions. A new owner needs an assignment even if older counts still match.
The replay constructs plans and uses controlled fixtures. It does not execute
the product suites it inspects. Run the affected local checks separately.

### Auditing CI entry points

Run `node scripts/ci/validation-inventory.mjs` from the repository root for a
read-only JSON report. It enumerates package commands, direct script calls,
workflow triggers, jobs, steps, test assignments, tool sources and configuration
paths. Follow the `calls` identifiers to check indirect commands. The risks of a
nested command propagate to its callers. Fixture and template manifests cannot
replace a workspace with the same name.

The `sourceTests` section records ordinary entry points, configurations,
reachable commands, files and rejected paths. PR classification follows
imports, re-exports, aliases and literal child-process arguments before
scheduling. Node workers also preload a guard for computed module loads and
explicit Vitest file arguments. A test may only delegate to a fixture through
its registered runner. Each `fixtureTests` pattern belongs to one repository
group and the inventory identifies that runner in `via`.

Register browser contracts under `browserCadence.discovery`. Run selected
files explicitly with `node scripts/ci/run-browser-discovery.mjs <files...>`.
Scheduled discovery uses `--all`. In `browserCadence`, `discoveryEntry` is
shared by all discovery contracts. Each file must match one suffix in
`discoveryRunners`. The Node reporter and Vitest configuration affect only
their respective discovery files. A change to a selected adapter or its
imported helpers invalidates that local result. Use
`yarn validate:local --base HEAD --e2e` to preview uncommitted changes and
add `--run` to execute the local selection.

The Design mock database is available
through `yarn workspace @asyra/asyra-design start --config e2e/vite-document-database.config.ts`.
The default Vite configuration never loads that middleware.

An inspection marked `syntax` records JavaScript or TypeScript declarations,
assertion calls, conditional test controls and child-process call sites. A
`path` entry records presence and classification only. Dynamic commands,
generated cases and assertion quality require separate review. Use the report
to locate controls and compare them with run evidence. The report never starts
a product test, browser or build.

Keep files with unconditional cases in the ordinary schedule. List only
environment-dependent files in `workspaces.manual` or the supervisor's
`manual` list. A change to these files selects the inventory test. The Sim
worker independently checks scheduled file lists against the checkout before
starting the supervisor. A missing ordinary file fails validation.

## Owned execution

Local and hosted checks validate shared and workspace receipts against the same
plan, run identity, selected tasks and exact inputs. Local commands carry their
own cadence, including an explicit full run. Every selected Playwright case
must pass on its only attempt. A skipped, retried, expected-failure or incomplete
case invalidates the report even when the process exits successfully.

Run selected checks and their declared build prerequisites sequentially through
existing CI runners or the E2E owner's local command. Keep owner resource guards
and zero-test checks. Selected failure, missing result, zero tests or cancellation
cannot produce a passing aggregate. Unselected checks are explicit. This command
runs the selected security audit first using `yarn security:audit`, with the same
selection and severity threshold as CI. The [dependency audit policy](../framework/SECURITY.md#dependency-audit-and-delivery-policy)
retains recursive findings but blocks delivery only for direct-dependency findings
or an incomplete/failed scan. Transitive-only findings remain visible without
stopping subsequent checks. Blocking outcomes remain in the run evidence. Unselected audits do not query
the registry. Audit results depend on the live advisory database; rerun before
push rather than treating an earlier pass as permanent. This command does not
certify release, publication, production artifact or hosting gates.

```sh
yarn validate:local
yarn validate:local --json
yarn validate:local --run
yarn validate:local --base origin/main --run
yarn validate:local --full --run
```

The JSON preview includes each CI selection reason and the exact local command.
Default base uses the existing local origin/main reference; this command never
refreshes it over the network. A wide branch diff can legitimately select many
owners. `--full` intentionally selects all source owners. Run from the repository
root. Press Ctrl+C to cancel; the result retains cancellation and completed-check
evidence. A failed check stops later commands and its numbered log remains in the
reported evidence directory. Recheck current coverage before handoff.

Existing CI runner identity fields
are used only as an adapter format with repository authority `local`; no GitHub
check, artifact upload or successful remote run is created.

Each run stores the plan, command logs, child process IDs and results under
`tmp/local-validation/`. Cancellation stops only the owned process groups, waits
for cleanup and prevents subsequent commands. No global process/port cleanup.
Recheck the input identity after execution. For browser-only runs, recompute
the affected commands and their input digests. A change to required coverage
or consumed inputs makes the result unverified. Logs are evidence files; terminal output stays concise. Local results
are never represented as GitHub CI evidence.

## Acceptance

Formal tests cover dirty/staged/untracked/deleted/renamed paths including spaces,
invalid refs, package/downstream selection parity, new workspaces, docs-only and
shared inputs, missing E2E, failure/zero tests, cancellation and changed inputs.
Preview the actual task changes and run that plan. Required task-specific gates
remain required even when not selected by this general adapter.

### Supervised owner selection

Registered supervised owners in `scripts/ci-relationships.json` use one
invocation-owned TypeScript syntax dependency graph. Ordinary and profile test
files are discovered from the owner source tree, including nested tests. Relative
imports, re-exports and literal dynamic imports propagate to transitive consumers;
unresolved dynamic edges retain their consumer tests. Known upstream source
changes resolve discovered workspace exports and subpaths through the compiler's
source-to-output mapping, including when dist artifacts do not exist. Runtime
imports and re-exports propagate upstream changes; explicit type-only declarations
do not execute the imported module. Owner-local edits retain type and value edges,
and owner builds remain complete. The lint worker owns changed-file ESLint.
The parser retains import syntax for up to 4,096 files per process. Reuse
requires the same absolute path, source digest and type-erasure policy.
Rebuild resolution, workspace output maps, uncertainty and test selection
for every query so that additions, deletions and changed exports take effect.

Missing or unsupported package entry mappings retain their importing consumers.
Owner-local or unknown-workspace deletions, shared configuration and unknown
non-code resources retain complete owner coverage. The schedule owns the
explicit proof and experiment lists. The classifier never executes app modules or reuses a graph across source revisions.
CI installs the declared parser for executable inputs and routing configuration
before classification. Documentation-only edits skip it. Browser inputs are
separated before combining source selections. A deleted test keeps the normal
fallback unless Git proves an identical move into a registered browser contract
in the same app with the same file name.
Source-only plans can focus Yarn on the root workspace. Scheduled runs,
resolution changes and root install hooks use the immutable parser installation
with lifecycle builds disabled.

Asyra FieldScope's ordinary files run through `test:affected` and its existing
supervisor. Profile selection is partitioned by the existing profile owner;
CI runs nonempty groups on independent runners, while local validation consumes
the same selected files sequentially. Each process remains single-worker for
profiles with unchanged guards. Empty selections are explicit, never empty test
invocations. Selected profile runs cannot claim full-suite coverage.

Each changed input contributes its declared browser contracts. The planner
unions them independently of the affected build graph. A workspace may build
and run source tests with zero browser cases. A missing browser relationship
blocks the change before execution.

Workspace-local tests and registered `workspaceLocalInputPatterns` remain inputs
of their own validation owner. They do not broaden a downstream runtime owner's
selection when mixed with source changes. Coverage/navigation flow manifests
use this relationship-map contract. Unknown runtime inputs require classification.

A removed source in a known upstream workspace broadens to all value-import
consumers of that workspace, including subpaths and transitive re-exports.
It never assumes that a removed file was unused. Owner-local or unknown-workspace
deletions still select the full source-test owner. Browser selection stays separate.

### Browser selection and cadence

Local and hosted plans share dependency analysis. Browser routes apply locally and on explicit or scheduled runs. A hosted change plan must have empty browser selections. See
[validation cadence](package-release-validation.md#validation-cadence) for
scheduled and manual checks. A local full run keeps its explicit full scope.

- Inspect `executionPlan.checks.e2e.decisions` for the input, owner, reason
  and files. `not-selected` contributes no browser command. `related` requires
  an exact nonempty list. Scheduled and manual runs also resolve explicit files.
  Add new browser files to `scripts/ci/test-cadence.json` and maintain the matching
  routes in `scripts/ci-relationships.json`. Remove retired entries together
  with their files. A deletion needs evidence from the base revision.
- Design uses registered functional journeys for mapped implementation paths.
  Direct spec edits retain the file's ordinary cases. Some cases require an
  explicit environment or recorded document. The deletion check applies when
  its file is selected. Each suite declares the setup files it consumes in
  `e2eSuites[].supportInputs`. The ordinary configuration selects functional
  cases and render contracts. The collaboration configuration selects only
  collaboration. CI wrapper edits run their contract tests. Shared App
  environment changes select all three suites with an explicit functional
  file list. Run the status toast experiment through its own App command.
- A new package subpath leaves unchanged import contracts intact. Changes
  to existing exports, wildcard conflicts and other manifest changes require
  the declared package boundary checks. Transitive consumers keep their
  builds and relevant source tests.
- Spatial changes select the relevant interaction and rendering consumers.
  FieldScope desktop GPU files stay in the hardware group. A direct edit
  selects their software-renderer companion locally.
  The plan records the desktop requirement separately. A passing interaction
  does not certify GPU performance or pixel equivalence.
- BIM keeps its dedicated [test schedule](package-release-validation.md#bim-test-selection).
  PRs check the inventory and affected source tests. The owner runs the
  local smoke, edited browser cases and applicable production reopen check.
  Daily, weekly and explicit larger runs have separate browser and model jobs.
- A site browser spec under `__tests__/e2e/` and a named Playwright config
  select their browser owners independently from source tests and production
  artifacts. Site analytics registers only the configured mode. Starter touch
  cases run on the narrow viewport. Design collaboration recordings require
  their explicit opt-in flags.
- Before a related run, Playwright discovery must match the selected files
  and any named journeys. The report must contain exactly the discovered
  identities, each passing once. A missing, additional, duplicated, skipped or
  retried case fails verification. The standard profile inventory runs daily.
  Heavy FieldScope profiles run on weekly, release and explicit full validation.

### Isolated browser proofs and supervised consumers

The relationship map may declare an isolated browser proof's source inputs.
Those inputs describe its tested computation, while ordinary App E2E retain
startup and rendering integration coverage. The shared source graph selects
isolated browser proofs per input. A domain that supplies its own worker
proof, such as Sim wafer processing, does not also select general solver
experiments for that input. Other edits in the same change retain their own
obligations. Unregistered specs block classification. Workspace lint and
build obligations remain separate.

Supervised test owners declare their existing task and argument style. Exact
file selections preserve the supervisor's resource limits and full-file proofs.
Without a separate profile runner, profile-named tests remain in that owner's
supervised selection.
Grouped browser runners must consume the exact selected files, reject duplicate
or unknown paths, and retain their process isolation and result checks.
