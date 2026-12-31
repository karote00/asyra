# Local affected validation

## Product contract

Use `yarn validate:local` to preview affected source checks and add `--run` to execute them.
The default base is the merge base of HEAD and origin/main. Use `--base <ref>`
for an explicit comparison. Even `--full` covers source checks only.
Normal commands cannot run E2E or browser discovery through a changed file,
an alias, an environment variable, a helper or a child process.

For changes to public pages, canonical sources, the content manifest or the
generated source map, follow the [public source preflight](../../../.agents/skills/docs-contract-sync/SKILL.md#public-source-preflight)
as soon as the affected paths are known.

### Reporting coverage

Compare selected IDs with the actual results for this candidate. Identify
missing results even when the command exited successfully. Keep failures,
skips and pending work visible. Only use a previous result through the
verified reuse path below. Explain a valid `not-required` decision separately.
For remote delivery use [Git policy](git-commit-push-policy.md#delivery-verification).

## Visual review command examples

PR guidance tests check the workspace, script and relative spec syntax.
When the visual review skill or an App spec changes, local E2E planning
also checks the referenced path against the current workspace file list.
This check reuses the local inventory after deletions. It does not discover
tests, select a suite or launch a browser.

## Local E2E before a PR

Run affected browser checks locally during the task. Preview with
`yarn validate:local --e2e` and run `yarn validate:local --e2e --run`.
Before each push, opening or updating a PR (including drafts), marking it
ready and merging, fetch the target and verify the clean candidate with
`yarn validate:local --verify-e2e <run-id>`. A new conversation must reopen
the local evidence or produce a fresh run. Follow the
[merge checks](git-commit-push-policy.md#before-merging) even with explicit
authorization and successful PR CI.

Before merging, also run `yarn validate:local --check-target`. It compares
paths, shared validation inputs, workspace consumers and repository
contracts. Fetch again if either ref moves. GitHub requires an up-to-date
branch even when the target changes are independent. For another target,
pass `--target origin/<branch>` to all three local commands. An explicit
`--base` is for local exploration and must match the main merge base for
handoff.

### Checking delivery

Verify the clone's shared pre-push hook and run `yarn validate:delivery <run-id>` as
described in [delivery verification](git-commit-push-policy.md#delivery-verification).
It rejects a dirty tree, a mismatched push, a moving candidate or target,
missing proof and unclassified PR work. The selected source map test must
still pass on the delivery inputs. The hosted collector checks the
required routing files against the PR plan. GitHub cannot attest to a local
browser run through this hook.

`scripts/ci/browser-candidate.mjs` selects browser work only for an explicit
local request. `scripts/ci/run-browser-workspace.mjs` accepts a build, a
registered SDK consumer or an exact Playwright selection. It rejects lint
and source test commands. One Turbo run builds all fresh local owners and
their combined dependencies. Its task IDs and exit codes must match the workspace
graph exactly. Each worker verifies the same run and output directories.
A typed source SDK contributes a compiler check without a build archive.
The receipt includes the build summary. Reused results supply no build files.
The runner inputs in `browserCadence.runnerInputs` distinguish shared,
workspace, Playwright, production and planning work. Recompute planning and
check effective selections on every verification. A planner edit alone does
not invalidate a matching browser result.

### Running one browser discovery contract

For a focused local check, use the repository-relative path listed in
`browserCadence.discovery` in `scripts/ci/test-cadence.json`. For example,
Whiteboard's workspace Vitest configuration collects tests under `src/`.
Its Playwright configuration test lives under `scripts/`. Run it from the
repository root with the same entry point that `e2e-discovery` uses.

```sh
node scripts/ci/run-browser-discovery.mjs apps/asyra-whiteboard/scripts/__tests__/playwright-config.test.ts
```

This checks the browser configuration. Product scenarios still require
local E2E verification. Follow [delivery verification](git-commit-push-policy.md#delivery-verification)
for the push receipt.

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

`scripts/ci/planning/sources.mjs` collects the base and candidate trees once.
`scripts/ci/operations/catalog.mjs` assigns the tests, file checks and build
operations. A dependency can be a source file, a configuration field, a
declared executable, a tool, a directory listing or the absence of an
optional file. Both ends of a rename count. A change to `.gitignore` alone
has no source work. Other dotfiles can affect a declared input.

When moving an App into `experiments/`, keep its directory name and move
the workspace in one change. The planner checks that the destination is new
and the old directory is gone. For each moved operation, the manifest and
workspace inputs must keep their contents and modes. The operation, including
its events and prerequisites, must match after changing the path prefix.
The new operation runs under its new ID. Missing or changed replacements
still require explicit retirement evidence.

## Pull request resources

`.github/workflows/main.yml` accepts ready PR events. Its plan job records
the merge commit, both parents, tree, policy, tool platform, run and attempt.
Workers and the collector reopen the same digest-bound artifact. Matrix
entries contain only group IDs. A draft defers execution. A ready PR with
no missing operations has no workers. Its aggregate still verifies the
candidate and any originals. A failed plan or worker blocks acceptance.

The planner selects Corepack setup for worker groups that run the security
audit, install missing tools or execute the real Yarn version probe. The
probe needs the pinned Yarn executable even when no packages are installed.
Restoring tools or simulating a package manager alone does not require it.

### Planning PR work once

The checkout contains the controller and the Git index. The controller
reads immutable objects by ID and can reopen previously parsed inputs.
The planner compares operations before it requests installations, producer
outputs or workers. The execution plan includes each selected operation's
reason, required inputs, dependencies, tool profile and expected results.
A group can batch several file checks. It cannot substitute a directory,
workspace script, filtered suite or another test for a declared leaf.

Group assignment keeps builds with their consumers, shared mounts and
unique installation profiles together. The planner estimates relative
work from launches and installations, packs small independent components
and assigns the largest components first, with at most four groups.
These weights decide placement only. Jobs retain every required operation
and the original dependency order. The costs include eligible prerequisite
and tool restores before placement. Every cold command remains in the sealed
plan. Small groups can share a worker but the planner, command worker and
required validator always have separate jobs. A worker cannot select the
evidence that will verify its own work.

A source reader can narrow one computed read for a specific entry using
`readsByEntry` in its access declaration. The scope must be a nonempty
subset of that expression's normal targets. New consumers receive the
full set. Independent observations must still cover the entry's real reads,
including file membership and metadata. Keep input grants per operation
even when two roles use one identical locked installation.

For Vitest and supervised tests in the Node environment, Vitest's optional
`jsdom` peer alone does not add a DOM installation. DOM tests, explicit
imports and workspace dependencies still include their locked inputs.

Within a group, independent Vitest files and independent builds can run
concurrently in separate waves. A parallel test wave prioritizes larger
known registration counts among ready files. Dynamic cases still require
their runtime registration and completion proofs.
The group prepares each verified tool and build once. Each file still gets
its own private tree, permissions, process, registration checks and report.
The limit is the lower of four slots, the available CPU count and one slot
per 3 GiB of total or constrained memory, with a minimum of one. A dependent
build waits for its prerequisites and transitive mounts. Other ready builds
in that wave can use the free slots. Next.js, supervised tests, broker
fixtures and other runners are barriers. The first failure stops admission. Active files
finish cleanup before the group can exit. Reports retain plan order.
See [test ownership](../framework/rules/test-layering.md) for environment
selection.

Use each source group artifact's `timing` record to inspect elapsed and
preparation milliseconds, each installation or restoration, each process
and its operation IDs. Summed process time includes overlapping work.
Use the hosted job duration to compare complete runs including transfer.
The plan log includes group weights, phase calls and transport totals.
The worker log separates live identity checks and transport costs.
For a completed run pass its Actions job records to `scheduleSummary`
in `scripts/ci/hosted/costs.mjs` to compare elapsed time, worker start
delays, the last dependency and total runner demand. Compare like inputs
and report modeled pool contention separately from hosted queue delays.
No functional pass criterion depends on these observations.
The [CI worker analysis](ci-worker-analysis.md) compares job placement,
command overlap and the effect of a faster test on group completion.
Its older runs lack the direct resource samples described below.

### Reading worker measurements

Use the matching `source-group` artifact and its plan. The worker logs
the capacity, group counters and a separate final directory cleanup time.
Group timing ends before publishing the result and removing the group
directory. Measurements describe the execution and never select work.

- `cpus`, `memoryBytes` and `slots` record the actual inputs and result
  of the existing concurrency calculation. Commands remain in plan order.
  Treat each as the half-open interval from `startMs` to `startMs + ms`
  relative to group start. The offset already includes preparation.
- `resources` holds deltas for the group and each command. Linux
  `cpuPressureUs`, `ioPressureUs` and `memoryPressureUs` measure host
  time with at least one task stalled. `cgroupCpuUs` and `throttledUs`
  use the visible cgroup v2 root. Missing, unreadable or reset counters
  yield `null`. These intervals can overlap and include other processes.
  Never sum overlapping samples or attribute host stalls to one test.
- In `tools[].phases`, `lookupMs` covers the restore attempt including
  transfer, unpacking and archive verification. A miss can also include
  package manager setup. Cold installs separate staging, Yarn and archive
  creation. `verifyMs` covers the consumer's independent tree inspection
  and, on cold installs, lock and root checks. Cache hits retain the
  admission check because a returned directory can change.
- Vitest command phases include private tree creation, mounts and grants,
  child execution, report verification and private cleanup. Within
  `childMs`, `harnessMs` runs from process start to the test run.
  Environment setup, harness preparation, setup files, module collection,
  tests with hooks and runner close have separate readings. Vitest's
  `transformWaitMs` measures time waiting for module fetches during setup
  and collection. It overlaps those phases and includes communication.
  It cannot isolate compiler CPU or identify identical transformed bytes.
- `workerCpuUs` and `harnessCpuUs` record process user plus system CPU
  through worker cleanup and harness reporting respectively. Their
  `PeakKiB` values are process peak resident sizes. These samples exclude
  auxiliary processes. Compare the same keys, case counts, runner class
  and restore state before drawing conclusions about resource contention.

For Vite and editor builds, resolution-only package manifests omit test
commands. The impact comparison, cache key and isolated tree must use the
same view. Preserve explicit reads, imported JSON, unknown build reads,
export order, dependencies, lifecycle hooks and non-test commands. Keep
script checks with their manifest readers. Exercise compiled products
when their inputs change.

### Reusing results on a PR update

The comparison against the target establishes obligations. Successful
attempts in the same trust domain can supply unchanged results. The
collector reopens the original reports and checks the current PR again.
A new failure for a key revokes that result. A gap in history prevents
reuse across that gap. The workflow verifies the candidate even after a
successful rebase. Forks cannot use another producer's results.

Resource reuse has a separate lifetime. A tool installation depends on
the selected lock entries, patches, configuration and environment.
Application edits alone can leave it intact. Source bytes must match Git
object IDs. Restored build outputs must match the producing report and the
archive inventory. A missing output requires a producer only if a pending
consumer needs it. A resource cannot certify a passing test.

### Shared inputs from main

Main integration publishes a bounded index of original outputs from
verified merged trees. Newest first, retain at most 512 entries, 8 MiB of
row data and 32 checkpoint generations. The index points to the original
PR artifacts and carries no test results. Only the completed checkpoint
for the exact base, repository, policy and platform can supply entries.
A fork, an uncertain request history or a rerun cannot use this index.
Existing same-request inputs take precedence.

For same-request restorations the collector checks observed work against
original receipts and records flat references. Main reopens each original
successful producer, its current attempt and the exact consumed material.
Only the matching report or installation identity can enter the index.
For operations accepted from an earlier receipt without execution,
the original signed report must identify the exact tool keys or build.
Unrelated outputs and prior main hits do not gain a new lifetime. At most
32 earlier producers are reopened per merged receipt.

The plan can carry up to 256 KiB of compressed checkpoint and evidence
archives. The validator independently checks the workflow, jobs, attempt,
artifact membership, expiry, size and GitHub digest before unpacking those
bytes. Live PR, ref and status checks are never relayed. The plan bundle
contains the lock reader for workers and validation. The full TypeScript
parser travels with the syntax index for subsequent pushes of the same PR.
Cross-request syntax reuse does not execute another request's parser.

The exact tip can additionally identify one verified parser index. This
reference is never inherited from older generations. Authenticate the original
request, attempt, index digest, scope and locked parser profile. Each syntax
record requires the same path and blob. Recheck raw control bytes by object
ID. Always recompute the candidate graph, work selection and required
results. A first attempt can use an authenticated main comparison for
the exact base tree. It carries semantic digests, transitive input
references and consumed paths, never test outcomes. Compare paths,
modes and object IDs across the entire snapshot. A missing or oversized
comparison, changed base, retirement or PR schedule removal uses a full
base graph. Invalid evidence must never authorize skipped work.
A missing index triggers fresh parsing. A job shares one main lookup between
planning and material selection. The collector checks actual material use
independently. The planning log reports exclusive phase milliseconds and
counts, including Git access, hydration, syntax, graph compilation, selection,
serialization and lookups. Unmeasured overhead remains in the elapsed total.

For worker execution only prerequisite builds and matching installation trees qualify. Workers
validate the producing attempt, archive checksum and unpacked tree. Missing,
expired or damaged optional archives leave their cold steps in place.
Real command failures still fail the job. Collection reopens the checkpoint,
checks the producer and verifies the original report against the current
operation. A changed proof during collection fails verification. The signed
plan always describes the full cold execution. Count actual work using
the worker reports, restored products and installation effects.

Separate build products of at least 8 MiB (unpacked) from smaller
products so a consumer of a small prerequisite can skip the large
transfer. Always publish the large output and verify its original
partition and contents on restore. Direct inputs are prefetched even
on a tool hit. If a tool restore misses, read its inputs through the
same checked snapshot. Online installations in one worker can share
checksum-verified package downloads. Each installation still owns a
private tree and lock validation.

Prerequisite-only installations with one direct dependency go into the
standalone artifact. Composite prerequisite installations go into builders.
Direct consumers and mixed-use profiles share the assets artifact. Restore by the recorded partition even when the consumer's group
changes. A worker with all inputs available defers Corepack. If restoration
misses, initialize it once before the first cold install. Audits and real Yarn
probes still require setup even when all archive inputs are available.

## Independent source checks

Naming, dependency analysis and lint each have their own file identities.
A repository test is a test of repository tooling, for example a manifest
generator or a workflow contract. Editing one Sim test must leave unrelated
repository tests untouched. A Node test that opens another file depends on
that file even when its filename suggests a different owner. Declare
computed reads under `scripts/ci/operations/access/`. Unknown inputs, unsafe
children, unexpected cases and incomplete evidence block the operation.

## Adjusting the test schedule

Use [test-cadence.json](../../../scripts/ci/test-cadence.json) for daily
workspace families, supervised numerical cases, dedicated runners and
manual or release assignments. Ordinary source tests inherit the runner and
events in `operations/suites.mjs`. Keep exact nonstandard access and
execution requirements with the owner. Do not add selection conditions to
the workflow, workers or collector. Update the independent expectations and
exercise both the newly selected and excluded cases.

### Source test schedules

Use `sourceTests` in the same policy for an ordinary Node or Vitest file
with a single primary trigger. Use its exact repository-relative path once.
The existing inventory resolves the runner, environment and dependencies.

- `change` selects affected local, PR and main validation. Use it for
  focused contracts that can immediately identify a regression.
- `daily` selects the complete daily checks and participates once in the
  weekly rollup. Use it for exhaustive matrices or isolated fault injection.
- `weekly` selects the weekly run. Reserve it for expensive checks with a
  justified longer feedback cycle.

The periodic release and full commands use the weekly rollup. Tests outside
these lists retain their existing assignments. Do not assign a browser,
supervised, manual or type check to a second runner. Missing, conflicting
or unsupported entries fail discovery. Run the exact scheduled files
locally before submitting a scheduling change.

Move an existing test to periodic execution separately from editing its
body. The transition runs that unchanged check once on the change path.
The test file, command and operation must match apart from the trigger.
A removal or rewrite still requires retirement evidence. To split a mixed
suite, retain focused cases on changes and give the exhaustive contracts
independent files. Compare titles, actual assertions and results before
and after. The Design API delivery audit is a worked example in the
[development plan](../framework/plans/design-contract-test-cadence.md).

### Routing acceptance

`yarn validate:routing` runs the [sixteen requirements](../framework/plans/completed/ci-routing-infrastructure-plan.md#fixed-acceptance-contract).
The local entry verifies the unfiltered project inventory first. It checks
each evidence file once, validates case identities and records the attempt.
Missing, duplicate, skipped, incomplete and failed evidence blocks delivery.
Local evidence cannot establish a hosted outcome or change a branch rule.

### Auditing CI entry points

Review every workspace and repository command, configuration, registered
test, workflow and hook. Trace indirect reads and calls in both directions.
Verify both positive and negative obligations against real worker reports.
Test cold, warm, changed, mixed, deleted, restored, rebased and superseded
candidates. Track the number of parsed inputs, object transfers, materialized
tool profiles, builds, processes, selected files and executed cases.
Measure elapsed time separately. A faster run does not establish coverage.

## Owned execution

Use the explicit browser entry during development. Scheduled and manual
work enter `scheduled.yml`. Main consumes verified source evidence and
runs pending production consumers only. See
[validation cadence](package-release-validation.md#validation-cadence).

### Supervised owner selection

Sim and FieldScope retain their workspace supervisors. An ordinary
invocation is bound to a selected file, exit code, case results, process
cleanup and evidence. Edited-only Sim numerical tests also run weekly.
Manual experiments require an explicit owner command. The FieldScope
profile workflow owns the scheduled performance groups and their reports.

### Browser selection and cadence

Local and hosted plans share dependency analysis. Browser routes apply locally and on explicit or scheduled runs. A hosted change plan must have empty browser selections. See
[validation cadence](package-release-validation.md#validation-cadence) for
scheduled and manual checks. Local full source checks never request browser work.

- Inspect `executionPlan.checks.e2e.decisions` for the input, owner, reason
  and files. `not-selected` contributes no browser command. `related` requires
  an exact nonempty list. Scheduled and manual runs also resolve explicit files.
  Add new browser files to `scripts/ci/test-cadence.json` and maintain the matching
  routes and isolated proof groups in that same file. Remove retired entries together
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

The cadence policy may declare an isolated browser proof's source inputs.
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
