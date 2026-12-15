# Package and Release Validation

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

This workflow owns the repository automation contract between workspace
manifests, Turbo, generated app templates, CI, and the explicit release
command.

## PR Checks and App Deployment

### Development checks and generated release artifacts

`yarn validate:full` executes the complete local development inventory. Preview
that same inventory with `yarn validate:local --full --json`. The command owner is
`scripts/validation-checks.mjs`; `scripts/ci-scope.mjs` and
`scripts/ci-relationships.json` supply its workspace, profile and browser owners.
Local execution and CI consume the same versioned plan and command definitions,
including the complete workspace build/test selections in full mode.

| Check family           | Canonical execution                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| Security               | `yarn security:audit`                                                                           |
| Dependencies           | Selected workspace scans or `yarn deps:validate`                                                                            |
| Build graph            | `yarn gen:turbo:check`                                                                          |
| Framework declarations | Declared Turbo tasks with concurrency 2                                                         |
| Source checks          | `scripts/run-ci-checks.mjs`: one selected lint, naming or repository test owner                      |
| Workspaces             | `scripts/run-workspace-checks.mjs`: each manifest's build, type/lint and test contracts         |
| FieldScope profiles    | The policy's supervised profile command and complete selected file inventory                    |
| Browser suites         | The policy's three E2E command contracts and their result evidence                               |

Change runs lint literal changed source files once. Shared ESLint rules, their
runtime dependencies and scheduled checks require complete lint. Workspace
commands with additional responsibilities keep their own gate. Naming and home
path checks use changed files and retain the manifest identity index. Changes
to naming policy require complete naming checks.

The relationship map selects repository tests by input. Deployment admission,
release, Turbo graph and dependency tests have separate owners. Daily validation
runs shared contracts without the serial workspace build fixtures. Weekly,
release and explicit full validation include those fixtures. Unresolved
relationships block execution. See [independent source checks](local-affected-validation.md#independent-source-checks)
for the execution and evidence rules.

CI retains its platform setup, distributed jobs and
production artifact verification. These adapters do
not replace the development inventory or make release/template synchronization
part of local development validation. Existing supervision, concurrency limits,
deadlines, cleanup, evidence identities and final aggregation remain required.
Full means all owners are selected, not unlimited runtime or disabled guards.

Ready PRs use change selection. Main runs only production integration. Draft PRs defer execution
until ready. For full validation, explicitly dispatch the CI workflow with
the desired revision and cadence.

`yarn validate:local --full --run` and shared CI run the registered development
contracts through `yarn test:scripts:ci`. The naming and workspace jobs run
their own fixtures once. Generator behavior is tested
with isolated fixtures; these checks do not require the checked-in app template
to be synchronized during development.

`yarn test:release-artifacts` checks the existing Asyra Design template, its
release configuration, standalone manifest, synchronized source copies and
package inventory. It neither generates templates nor publishes packages.
`yarn release:validate --prod=asyra-design` runs this gate after the template
synchronization check. Framework-only validation does not require app templates.
Deferred template failures remain failures in this release gate; they are not
skipped or converted into passing development evidence.

### CI and deployment boundaries

PR validation is independent of hosting and release preparation. Ready PRs
require the development aggregate, selected workspace tests and repository
contracts. The owner completes affected E2E locally before opening a PR. The create-app archive dry run checks package
contents without generating templates, querying a registry or publishing.
Package release readiness runs only in the explicit package release workflow.
The three hosted Apps use [Cloudflare App delivery](app-cloudflare.md).
The website has its own manual Cloudflare workflow. A push, PR or merge does
not request a deployment. Package registry publication remains separate.

## Workspace Build Graph and CI Scope

Each framework package keeps its canonical package-specific build command,
such as `build:factory` or `build:collaboration`. Asyra Design uses
`react:build`.

`scripts/gen-turbo.js` derives package-qualified Turbo tasks and exact
package-qualified dependencies from workspace manifests. A dependency edge has
the form:

```text
@asyra/asyra-design#react:build
-> @asyra/collaboration#build:collaboration
```

Package-specific task names must not use a `^build:<package>` dependency.
Turbo interprets `^` as the named task on every dependency package, which is
not the Asyra package-specific task contract.

`scripts/ci-relationships.json` is the single CI relationship policy.
`scripts/ci-scope.mjs` discovers first-level workspaces under `apps/`,
`packages/`, and `tools/`, and reads each workspace's declared dependencies and
canonical build/test scripts. The same versioned relationship map produces the
affected workspace matrix and the evidence consumed by the final `validate`
aggregate. Dependency edges from both the base and candidate revisions are
included, so a removed or renamed workspace still selects its former
downstream consumers. New workspace names do not require CI job or owner-list
edits.

### Validation cadence

| Trigger | Required verification |
| --- | --- |
| Before opening or updating a PR | Complete [local E2E](local-affected-validation.md#local-e2e-before-a-pr) on the candidate commit. |
| Ready PR | Run affected builds, source tests, static checks and repository guards. No E2E, Playwright discovery, SDK browser tests or production browser verification. |
| Push to main | Coalesce pending changes and build only outstanding production consumers. BIM uses smoke mode. No PR, workspace, browser matrix or scheduled workflow is called. |
| Daily at 05:00 Taipei time (21:00 UTC on the preceding day) | Run App, SDK and Preset owners, runtime consumers, standard FieldScope profiles, all Design browser suites, production artifacts and both editable BIM models. |
| Sunday at 00:00 Taipei time (Saturday 16:00 UTC) | Run the full workspace graph, including unchanged Framework packages, heavy profiles, large BIM work-count contracts and repository tests. |
| Manual | Dispatch Daily or Weekly directly, or select daily, weekly, full or release in CI. Full and release run the complete development inventory for the chosen revision. |

Direct production consumers run locally. Main owns affected production smoke. Verifier,
registry and workflow edits select their command and evidence tests. Product
changes in the same diff retain their independent artifact selection.
The artifact reporter counts actual passing cases per selected App. A successful
runner exit with an empty filter match, missing owner, duplicated case, skipped
case or failed assertion cannot certify an artifact.

The workflow passes its trigger cadence to selection, execution and aggregation.
Weekly, full and release require a full plan. Daily requires its registered script
inventory. PRs require a change plan. A mismatched plan fails before execution.

`main-integration.yml` selects outstanding `productionArtifacts.postMergeApps`.
It follows first parents since the last successful integration, starting at the
introduction of the workflow. A newer pending push may replace an older one.
Collect direct and transitive consumers across pending changes. Run each App
once on the latest tree. PR receipts can only add pending work. A receipt
claiming a completed browser check cannot clear any pending smoke.

The receipt must identify the merged PR, repository, head, successful CI run
and attempt, base and integrated tree. Validate the change cadence, selection
digest and disjoint registry IDs. Missing or mismatched evidence on a successful
PR cannot clear pending work. Without an exact successful receipt, recompute
both direct and transitive artifact consumers and run only their smoke tests.
A failed history lookup or unresolved change fails selection. A main result
does not attest to PR checks or replace release evidence.

For the browser decision trail and runner contracts, see
[browser selection and cadence](local-affected-validation.md#browser-selection-and-cadence).
The scheduled workflows call the same CI workflow. Each run records its cadence,
revision, selected files and relationship digest. Review the scope summary and
the final aggregate together. A skipped check supplies no passing evidence.
Inspect a scheduled failure at its failing owner, reproduce it with the relevant
manual run and require passing evidence for the candidate revision before
releasing affected deliverables. The release selection neither publishes
anything nor replaces the publisher's artifact checks.

CI verifies the selected tests, builds and artifacts directly. The required
`validate` job uses `scripts/ci/workflow-results.cjs` to check the plan,
workspace receipts and Playwright reports. Only a successful main integration run can clear pending smoke.
GitHub requires the current main branch before merging. A same-repository
branch update with the previous PR head and current base as its two parents
can reuse the latest successful attempt for that PR head. The scope job checks
the previous integrated tree, exact selection, environment, original artifact
and disjoint inputs. The required aggregate verifies the current tree, run,
attempt, job outcomes and evidence digest. A missing proof selects normal
affected validation. A damaged proof after dispatch fails the aggregate.
Security audits and selected profiles stay on the ordinary path. No branch
update authorizes browser checks on a PR or clears pending main smoke.

### BIM test selection

The BIM entry in [test-cadence.json](../../../scripts/ci/test-cadence.json)
assigns each BIM browser file to one group. Scope selection checks the file inventory
even on a test-only PR. New, missing and multiply assigned specs fail that check.
Run the E2E cases affected by the task locally and require them to pass before
pushing. For a move change, run
`yarn workspace @asyra/asyra-bim test:e2e:ci e2e/move-completion.spec.ts`.
An empty BIM CI file selection fails before Playwright starts.
Record the executed cases. Test discovery alone does not prove behavior.
PRs have no browser exceptions.

| Run | BIM coverage |
| --- | --- |
| Ready PR | Keep affected builds, lint, inventory and source tests. All browser, production, landmark and GPU checks stay outside PR CI. |
| Daily at 05:00 Taipei time | Run all BIM unit tests and the PR checks. Run `daily` for input, single and multi-selection drag completion, creation, resizing, selection, panels, history and lifecycle in 12 browser groups. Check instance edits, sparse uploads and reopening separately for Taipei 101 and Danjiang Bridge. The production artifact opens both models. |
| Weekly, manual full and release | Include daily coverage and `weekly` in one browser inventory of up to 40 groups. It includes full-scene interaction, storage, precision, sampling, visual comparisons, work counts and large drag handoffs. Keep both independent model checks. |
| Trusted hardware | Daily, weekly and release on main can run `hardware` on a dedicated `bim-gpu` runner with hardware WebGPU and Chrome when `BIM_GPU_CI` is true. The two files in `timingOnHardware` repeat the weekly creation and navigation checks with hardware-only timing assertions enabled. The multi-drag job also runs `drag-preview` against the production build. PR and manual full runs do not use trusted hardware. A skip supplies no FPS evidence. |
| Manual evidence and experiments | `creation-recording` needs an explicit recording session with `MODEL_RECORD_CREATION=1`. The automated default creation proof runs in the large inventory. `spatial-sampling` and `temporal-sampling` evaluate experimental alternatives. The shipped renderer retains its scheduled sampling and depth checks. |

The scheduled browser matrix runs up to four workers concurrently. Every
discovered case must have exactly one passing result on the selected revision
and run attempt. Each tagged full-model case gets an isolated process under
the 30-minute job guard. Ordinary browser processes keep their five-minute
hang guard. Missing, skipped, duplicate, retried or failed cases block validation.
A green PR does not certify scheduled visuals or the 60 FPS hardware target.

### Input ownership

Reference-only asset handoffs under `assets/<app>/models/` are recognized by
`internalDocumentationAssetPatterns`: Markdown, PNG/JPG drawings and `*-spec.json`
reconstruction specifications. They do not select runtime workspaces. Executable
files, arbitrary JSON and exported model binaries are not covered; introducing
runtime consumers requires an explicit CI relationship at that consumer boundary.

One PR scope calculation selects workspaces, repository contracts and
dependency checks. It records pending production consumers for main. Branch
protection checks confirm that browser producers stayed skipped. The aggregate
rejects browser selections and local plans even when a producer claims success.

| Changed input                                                                    | Required checks and propagation                                                                                                            |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan/closeout Markdown, PLANS index, decision records                            | Plan/task contracts; no App build, E2E, dependency audit or API analysis                                                                   |
| Workflow/rule Markdown                                                           | Applicable workflow contracts; no product workspace propagation                                                                            |
| Package/app README                                                               | Public README/API contracts where declared; no downstream App build, E2E or package release readiness                                      |
| Registered test file                                                             | That formal test; workspace tests stay with their owner and do not propagate to runtime consumers                                          |
| App implementation/configuration                                                 | Owning App and declared runtime consumers for builds and affected source tests                                      |
| Framework implementation                                                         | Package plus transitive consumers from both Git snapshots for builds and affected source tests                                    |
| Root package scripts                                                             | Script/workspace contracts; no automatic product selection                                                                                 |
| Root engine, package manager, workspace layout, compiler/build-runner dependency | Actual shared consumers; global toolchain changes select all workspaces                                                                    |
| Yarn resolutions or patch bytes                                                  | Traverse both resolved lock graphs, including resolution overrides, and select consuming workspaces; a Next.js-only update selects Website |
| Turbo task configuration                                                         | Changed qualified task owners; shared build/test task or global configuration selects its consumers                                        |
| CI implementation/workflow                                                       | CI execution and aggregation contracts; no blanket all-App selection                                                                       |
| Production artifact verifier/workflow                                            | Verifier, registry and command contracts only. Scheduled validation covers the supported artifacts                                               |
| Changeset metadata                                                               | Changeset admission/contracts; no unrelated App work                                                               |
| Public content or generated indexes | Website checks for public content. A source map or package reference alone selects its own consistency checks. |

`scripts/ci-relationships.json` declares registered repository tests and their
input groups. Mixed edits take the union of checks. Public API checks select
Framework declaration prerequisites; CI-only or plan-only checks do not.
Explicit full validation selects the complete scheduled inventory. Each browser
runner still requires a nonempty list of admitted files. Unknown paths,
malformed lock input and unresolved dependencies block
classification before product jobs can start.

Public documentation and the website share the same source digest. Keep exact
bytes for guides, source and contracts. For package manifests, retain public
fields and conditional entry order. Ignore formatting and standalone internal
`test:ci` and `test:e2e:ci` commands. A script referenced by another command
remains an input. The workspace test owner still validates CI command changes.
These rules do not apply to archive hashes or release provenance.

The scope phase reads Git and the generated Yarn records before installation.
It resolves base and candidate dependency closures once per scope invocation;
all producers consume its immutable execution plan and digest. Package test and
document changes cannot become runtime dependency changes. Deleted/renamed
runtime owners retain their base-snapshot consumers.

Each scope records workspace input paths and root field/resolution reasons.
The final aggregate binds security, dependency/Turbo checks, repository tests,
workspace receipts, E2E suites and production artifacts to the selected plan.
A required producer skipped or failed, an unexpected producer, and incomplete
script-file receipts cannot pass. Changeset admission remains a PR-wide metadata
check. Security, dependency and Turbo checks run only when their inputs changed
or daily, weekly, full or release validation was selected.

PR scope and the source workers fetch the integration and its parents. Scope
keeps Office image and Blender paths in Git while omitting their binary payloads.
Workers retain the full checkout for archive checks and edits under
`assets/`. The aggregate checks out scripts and the BIM verifier and reads
the original Git tree and current receipts.

`scripts/ci/test-cadence.json` assigns root tooling in `repository.rootToolGroups`
and `repository.rootToolTests`. Use `repository.toolWorkspaces` to add a workspace
when a specific contract loads its runtime. The BIM display test needs Playwright
and the timeout tests load Vitest configs. Their imports belong to those tests,
so editing general workflow logic does not load either runtime. A workspace
dependency scan uses root tooling. An empty plan skips installation. Unlisted
tests, full checks, declarations, package archives and scheduled plans use the
project installation. Setup cannot remove a selected check or supply its result.

The workflow schedules pending workspaces through a dynamic matrix.
On a PR update the collector reconciles inherited receipts and fresh workers
against the complete selection. Only verified predecessor evidence can
replace work. The summary separates executed and inherited counts. Each
pending entry completes its canonical build before any selected tests. A
browser-only change can omit the source-test command. Each entry uploads a
run-bound result record. The `validate`
aggregate checks the exact selected matrix, relationship-map digest, execution
identity, task order, and every required job outcome. A missing matrix result,
omitted workspace, failed task, or skipped selected gate cannot satisfy the
required aggregate.

FieldScope runs only directly edited standard profiles on a change. Ordinary
source edits retain affected source tests. The workflow, supervisor and grouping
script select their own contract tests. Daily runs the source and remaining
groups. Weekly, full and release add heavy profiles. Nonempty groups keep
their own runners and supervision. The aggregate requires a result for each
selected group.
Internal `bdd-features/*.feature` specifications and supported reference images
under `docs/ai/**/references/` are document inputs. This does not admit executable
files in those directories or turn them into App runtime changes.

Keep the build and test commands sequential because the test task has no build
dependency. Vitest owns test discovery and the empty-run failure. A directory
scan cannot prove that a case executed. Repository script runs and SDK CI
commands require a successful Node summary for every file. An empty filter
match, duplicate file, cancellation, skipped case or pending test fails the run.
Each Canvas consumer case must match exactly one SDK title filter.

Use the [validation inventory](local-affected-validation.md#auditing-ci-entry-points)
to trace command aliases and review conditional test coverage before changing a
schedule.

Commands:

```bash
yarn gen:turbo        # intentionally rewrite turbo.json
yarn gen:turbo:check  # verify the committed graph without changing files
yarn react:build      # check the graph, then build the app dependency closure
yarn start:asyra-design # start only the Asyra Design app
yarn test:asyra-design # run its local formal tests
yarn test:asyra-design:ci # run its CI test task
yarn lint:asyra-design # lint only its maintained app files
yarn test:workspaces:ci # run script tests and all workspace CI tests
yarn lint # lint the repository
```

The same `start:<app>`, `test:<app>`, `test:<app>:ci`, `lint:<app>`, and
`test:e2e:<app>` commands are available for `asyra-framework-site`,
`asyra-sim`, `asyra-fieldscope`, and `starter-app`.

Any root, app, CI, E2E, or deployment command that directly depends on a
package-specific Turbo task must first pass `gen:turbo:check` or call a root
command that does.

Each app has a dedicated root start command. For example, Asyra Design starts
without launching unrelated package watchers. Build workspace packages first
from a fresh clone:

```bash
yarn install
yarn react:build
yarn start:asyra-design
```

After `yarn clean`, recreate the outputs before restarting the watchers:

```bash
yarn react:build
yarn start:asyra-design
```

`clean` remains a Turbo workspace command; every package that emits `dist` must
provide `clean`.

## CI Lane and E2E Split Rules

Root commands name the app and the operation they perform. Use
`start:<app>` for one app, `test:<app>` for its local formal tests,
`test:<app>:ci` for its CI test task, `lint:<app>` for its lint task, and
`test:e2e:<app>` (with `:ci` where defined) for its browser suite. Use the
explicit workspace commands for repository-wide work. Do not restore an
ambiguous command that starts or validates several unrelated apps at once.

Keep change selection and execution in their current owners:

- `scripts/ci-relationships.json` owns workspace relationships, shared inputs,
  and specialized E2E suite inputs.
- `scripts/ci-scope.mjs` derives the affected workspace matrix and selected
  gates from the base-to-head change set and those relationships.
- `.github/workflows/main-integration.yml` owns the main checkpoint and residual artifact checks.
- `.github/workflows/main.yml` executes the selected workspace and specialized
  gates; its required aggregate rejects missing, failed, or skipped selected
  results.
- Each app's `test:e2e:ci` runner and group manifest own that app's browser
  suite boundaries. The reusable Design workflow owns its functional,
  collaboration and render-contract jobs.

Do not copy workspace or E2E file inventories into the workflow. When an app
uses CI groups, group cases by a coherent product or runtime responsibility,
not by an arbitrary test count. The app's group-coverage contract must prove
that every discovered spec is assigned exactly once. Keep expensive or
resource-sensitive cases in bounded groups of their own when evidence shows
they could consume the enclosing group budget. Keep hang guards at the group or
process level. Disable individual functional test and hook deadlines,
including implicit defaults, following the
[functional test timing rule](../framework/rules/file-and-test-maintainability.md#functional-test-timing).
Host-dependent performance observations remain diagnostic unless they run
against a controlled performance contract.

Browser E2E uses the runner's installed Google Chrome channel. Keep Playwright
configs on `channel: 'chrome'`; CI must not download Playwright-managed
Chromium. The browser channel and installation contract are checked by the
repository automation tests. App-specific E2E configuration and budgets remain
with the app that owns the suite.

## Script Tests

`yarn test:scripts` verifies:

- the committed Turbo graph against workspace manifests;
- root/CI/deployment command wiring;
- release command ordering and restoration behavior;
- that a committed generated template remains standalone with exact package
  pins without requiring Framework source-version parity between release
  stages;
- the non-mutating generated-template synchronization command contract;
- monorepo unit, integration, and contract test placement through
  `scripts/__tests__/test-file-placement.test.mjs`.

The general `docs:readme:check` command checks package READMEs and public
documentation. It does not select an App or impose that App's generated
template version on unrelated work. Template synchronization belongs to the
explicit target release validation commands below.

`yarn deps:validate` verifies declared workspace dependencies for source imports.
CI selects validator fixtures separately through the test registry.

Both `yarn build:production-artifacts` and `yarn test:production-artifacts`
require a nonempty JSON array of registered target IDs in `ARTIFACT_APPS`.
For example, `ARTIFACT_APPS='["asyra-bim"]' yarn build:production-artifacts`
checks the graph and builds only the BIM target and its dependencies.

Package tarball, entrypoint, and clean-consumer validation is deliberately
owned by Framework Release Gate 5. It must cover every published framework
package under one release contract rather than introducing a package-specific
publication rule for Collaboration.

Gate 5 uses these artifact-only commands:

```bash
yarn release:packages --prebuilt
yarn release:consumer
yarn release:template --prod=asyra-design
yarn release:records
```

`release:packages` creates and validates exactly 19 tarballs in the ignored
project-local artifact directory. `release:consumer` and `release:template`
install only those tarballs in isolated Yarn `node_modules` consumers; neither
may resolve monorepo workspaces, aliases, private source paths, or hoisted
dependencies. `release:records` reports manifest-owned candidate versions and
Changesets configuration. It does not require documentation phrases, completed
plans, release notes or historical readiness declarations.

The version PR commits one exact version across the Framework allowlist.
Scoped Changesets advance the entire fixed group, including unchanged
packages. `yarn release:records` rejects any patch drift. Changelog generation is disabled;
owner decision streams supply project release updates. After
that PR merges, the separately authorized Framework stage uses the fixed
`packages/*` allowlist and each manifest's exact version as its release set. It
checks all exact versions in the registry before publishing any package, skips
versions already present, and publishes only missing versions from the same
validated tarballs used by the local packed-consumer gate. Registry errors other
than an exact-version `E404` fail the stage. The stage does not require pending
Changesets to remain after the version PR.

Guidance preparation distinguishes an unchanged package already published from
an earlier source from a same-source partial retry. The former uses its actual
published source/version as the baseline even when an older candidate file is
present; the latter requires the retained candidate and keeps its original
predecessor. Both require identical registry and candidate integrity. Missing
source/tag evidence or missing same-candidate guidance stops the release. The
shared rule also applies to create-app; it does not change package versioning.

Historical prerequisite decisions are resolved from Framework
`decisions/releases/unreleased.md` and all direct `vX.Y.Z.md` archive files,
independently of the current root version. New unreleased entries never hide
older completion records. Each prerequisite returns its matching `decisionPaths`
for provenance; missing required decisions still fail. This checks the existence
of historical authority, not current test execution or fresh release approval.
General package validation does not require an empty `unreleased.md`; clearing
that file belongs only to the release-cut lifecycle. No manually maintained
summary duplicates the historical source.

The formal commands require Node.js 24.x to report `READY`. The explicit
`--allow-unsupported-node` option is local diagnostic evidence only and cannot
authorize the release decision.

After publication, `yarn release:consumer:registry` derives every Framework
version from the current package manifests and installs the fixed allowlist
directly from the public npm registry. It permits no workspace, tarball, link,
portal, patch, source-directory, or resolution substitution, and records the
registry lockfile checksums before running the same typecheck, build, and
behavior gates as the artifact consumer.

## Generated App Template

Only `create-app/<app>/template` is generated output. The surrounding CLI
package remains directly maintained source.

```bash
yarn release:app --prod=asyra-design
yarn release:app:check --prod=asyra-design
yarn release:app:build --prod=asyra-design
```

The first command synchronizes the committed template from the source app. The
second generates into project-local `tmp/`, compares it with the committed
template, removes the temporary output, and never changes the committed
template. The third builds the framework dependency graph, compiles that
generated template against those local builds, and removes its temporary build
output. General feature/refactor PR CI does not require current template parity;
that would expand ordinary source work into generated output contrary to the
generated-artifact rule. Exact dependency equality against the frozen
Framework release set is checked by `release:template` and the release
validation path when template/CLI readiness is required. A prior-stage template
may therefore retain older exact package pins; it cannot pass the later
readiness check until synchronized with the frozen release set.
App and CLI readiness own the synchronization check and reuse their immediately
preceding clean Framework build for the same template compilation. The
Framework-only validation path does not synchronize, compare, or build an app
template.

After the Framework versions are published, a Generic Starter registry
consumer check can use the actual `npm pack` CLI tarball before the CLI itself
is published. Run the packed CLI through both its npm and Yarn creation paths,
then verify each fresh consumer's Framework packages resolve from the public
npm registry in its lockfile and are installed as non-symlink package
directories. Run the consumer's formal tests, typecheck, lint, production
build, and applicable Starter interaction tests. Bind the recorded results to
the source SHA and CLI tarball SHA-256. An HTTP response or the Framework-only
registry consumer does not prove this generated Starter path.

## Release Validation and Publication Boundary

```bash
yarn release:validate --framework
yarn release:validate --prod=asyra-design
yarn release:framework
yarn release:create-app --prod=asyra-design
yarn release:full --prod=asyra-design
```

`release:validate --framework` runs clean, build, lint and workspace tests for
the fixed public Framework package allowlist. It also checks release inventory and publisher contracts. The packed consumer
runs after the tarballs exist. The immutable install,
security audit, generated Turbo graph check and dependency declaration check
use the shared repository configuration. Framework validation can run in a
clean checkout with no SDK build output. SDK builds and product tests belong
to their own SDK release workflow.

The App validation path (`release:validate --prod=<app>`) runs, in order:

1. copy repository sources and version-controlled environment defaults into an
   ignored project-local isolated workspace, excluding `.git`, dependencies,
   build/test output, local `.env.local` overrides, and other temporary state;
2. immutable dependency installation;
3. Turbo graph check;
4. clean workspace build;
5. root production build;
6. repository lint and script tests, then formal CI tests for the selected
   App and its transitive workspace dependencies;
7. workspace dependency validation;
8. app-specific collaboration browser E2E on isolated ports, when an app is
   selected;
9. generated-template synchronization check, when an app is selected;
10. generated-template production build, when an app is selected;
11. remove the isolated workspace whether validation passes or fails.

Release validation never cleans or builds the developer's active workspace, so
an active app server or package watcher is not interrupted and
cannot rewrite artifacts during validation.

`release:framework` validates Framework packages without entering an App or
template stage. It preserves the isolated validation workspace, builds and packs
the Framework packages there, checks workspace dependency ranges, and runs the
packed consumer against those tarballs. After a separate invocation following
merge and publication authorization, it publishes those exact validated
tarballs in dependency order and proves the versions through the registry-only
consumer. On failure it retains the isolated artifacts for diagnosis; successful
registry verification cleans them up.

`release:create-app` begins with that registry-only Framework proof, regenerates
and validates the selected app template, verifies the CLI pack inventory, and
publishes only `create-app/<app>`. It never discovers or publishes Framework
workspaces. `release:full` is the explicit synchronized orchestration: it runs
the Framework stage first and enters the create-app stage only after Framework
publication and registry verification succeed. This app stage remains separate
from the Framework version PR and Framework package publication stage.

The generic unscoped `changeset publish` command is not a project release
entrypoint because it would also select any unrelated unpublished public
workspace, including a manually versioned create-app CLI.

These commands do not create changesets and do not authorize a push, tag,
registry publication, or deployment unless the user explicitly invokes and
authorizes the corresponding remote operation.

## Release Version Topology

Changesets version only fixed-allowlist Framework packages under `packages/*`.
Root `asyra`, private apps, `create-app/*` CLI packages, and generated templates
must never appear as Changeset release entries. Development PRs and closeout
require no Changeset. An early merge can be followed by a separate closeout;
CI does not enforce the order of those administrative steps.

Root `asyra` is the `a.b.0` main release identity. Framework packages iterate
together within that family at one shared version `a.b.n`. Changing `a` or `b` requires explicit user
authorization and runs in the fixed order: public Framework packages and
registry proof, then the manually versioned create-app CLI, then root `asyra`.
The complete authority is
`docs/ai/framework/rules/release-version-topology.md`.

Scheduled and explicitly requested broader runs call the Design workflow with the selected suites and relationship digest.
The functional job reads the run-bound scope artifact and validates the
digest before resolving its Playwright files and journeys. A missing or
unresolved plan blocks execution. Only a direct dispatch or an explicitly
broader validation cadence can authorize unfiltered functional execution.
Collaboration, rendering and ordinary interactions have separate jobs.
A direct Design dispatch retains the complete selected suites. Daily and Weekly
own the schedules, so there is no duplicate Design timer.

Draft PRs defer validation. Opening or updating a ready PR and marking a Draft
PR ready for review trigger validation. Label changes alone do not rerun CI.
Main pushes and manual or scheduled runs remain independent of PR readiness.

## Independent Knowledge release

Use [the Knowledge release workflow](../knowledge/README.md#publish-the-knowledge-package)
for the root data-only workspace. Its plan, tarball, npm publication and public
consumer verification use the version from `domain-knowledge/package.json`.
