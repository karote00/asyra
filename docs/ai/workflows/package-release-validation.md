# Package and Release Validation

Use this workflow's checks for its own outputs. Project release updates follow
[Release Update Guidance](../framework/rules/release-update-guidance.md).

This workflow owns the repository automation contract between workspace
manifests, Turbo, generated app templates, CI, and the explicit release
command.

## PR Checks and App Deployment

### Development checks and generated release artifacts

Use Node.js 24.x and the package manager pinned in the root manifest.
Preview affected development operations with `yarn validate:local`.
`yarn validate:full` explicitly runs the full development source selection.
Neither command starts browser work. Follow the
[local E2E gate](local-affected-validation.md#local-e2e-before-a-pr)
during the task and verify delivery before pushing.

Source validation covers the current workspace inputs and contract tests.
An isolated generator fixture can exercise its output without synchronizing a
shipping template. Validate the actual release artifact at its release gate.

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

Run `yarn workspaces:sync` after a manifest or task change and
`yarn workspaces:check` to verify the generated graph. A workspace with
typed source exports can provide compiler inputs directly. A workspace
that emits a distribution needs a declared producer and a clean command.

### Validation cadence

| Entry | Work and evidence |
| --- | --- |
| Task owner | Run the affected source and consumer checks. Verify local E2E before each push, PR creation or update, ready transition and merge. Follow the [merge checks](git-commit-push-policy.md#before-merging). |
| Ready PR | Compute one source plan and execute only missing operations. The `validate` job verifies the plan, actual results and original reports. |
| Main push | Check the integrated tree against the PR result. Recover pending first-parent changes, combine affected production consumers and advance the checkpoint after success. |
| Daily | Run daily source owners, selected browser suites, normal profiles and production checks. Reuse a verified weekly run on the same tree and Taipei date. |
| Weekly | Include daily coverage, remaining workspace families, supervised numerical proofs, heavier profiles, command fixtures and larger browser inventories. |
| Manual | Dispatch Scheduled validation with an explicit cadence and revision. Hardware measurements require the configured main runner. |
| Release | Check the selected package or template and its consumers through the release workflow. Publishing and deployment require separate authorization. |

The [planning and resource contract](local-affected-validation.md#pull-request-resources)
explains how changes, artifacts, check results and scheduling interact.

Office, Quake and Relief use `fullSceneFiles` in the browser inventory. Each
scheduled job builds that workspace's dependencies and runs one exact
scene file with one Playwright worker. Daily selects two Office, five Quake
and five Relief files. Weekly selects eight Office, eight Quake and ten
Relief files. Each job compares the result with discovery for that file.
Local and scheduled validation keep screenshots beside the individual
report so another worktree cannot clear them. Software rendering uses the
full-scene process guard within the workspace job. Local review keeps each
app's default guard and hardware selection.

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
| Weekly, manual full and release | Include daily coverage and `weekly` in one browser inventory of up to 47 groups. It includes full-scene interaction, storage, precision, sampling, visual comparisons, work counts and large drag handoffs. Keep both independent model checks. |
| Trusted hardware | Daily, weekly and release on main can run `hardware` on a dedicated `bim-gpu` runner with hardware WebGPU and Chrome when `BIM_GPU_CI` is true. The two files in `timingOnHardware` repeat the weekly creation and navigation checks with hardware-only timing assertions enabled. The multi-drag job also runs `drag-preview` against the production build. PR and manual full runs do not use trusted hardware. A skip supplies no FPS evidence. |
| Manual evidence and experiments | `creation-recording` needs an explicit recording session with `MODEL_RECORD_CREATION=1`. The automated default creation proof runs in the large inventory. `spatial-sampling` and `temporal-sampling` evaluate experimental alternatives. The shipped renderer retains its scheduled sampling and depth checks. |

The scheduled browser matrix runs up to four workers concurrently. Every
discovered case must have exactly one passing result on the selected revision
and run attempt. Each tagged full-model case gets an isolated process under
the 30-minute job guard. Full scenes include dual-model responsive widths,
both batch raster comparisons, both landmark orbit traces, the exposed
slab and full-scene depth comparisons.
Software workers measure all 24 bridge views in five consecutive windows.
The first renders the six warm-up frames. Later workers replay preceding
inputs together and present the preceding view once before measuring.
Each worker checks movement, geometry uploads, rebuilds, element updates
and revisions. Hardware timing keeps one continuous 24-frame sample after
six warm-up frames. Modifier selection and disclosure drag have separate
full-scene workers.
The depth probes record raw provider controls, exercise the Preset triangle-depth
material and require zero leaks on protected surfaces. The App pixel check
reads the native frame before presentation. Ordinary browser processes keep their five-minute
hang guard. Missing, skipped, duplicate, retried or failed cases block validation.
A green PR does not certify scheduled visuals or the 60 FPS hardware target.

### Input ownership

The current Git trees, manifests, project references, imports, data reads,
tool profiles and [cadence policy](../../../scripts/ci/test-cadence.json)
supply the operation graph. Maintain access declarations beside the
operation that reads the data. Update the corresponding formal contracts
and [routing acceptance](local-affected-validation.md#routing-acceptance).

```bash
yarn gen:turbo        # intentionally rewrite turbo.json
yarn gen:turbo:check  # verify the committed graph without changing files
yarn react:build      # check the graph, then build the app dependency closure
yarn start:asyra-design # start only the Asyra Design app
yarn test:asyra-design # run its local formal tests
yarn test:asyra-design:ci # run its CI test task
yarn lint:asyra-design # lint only its maintained app files
yarn test:workspaces:ci # run workspace source test tasks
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

Only explicit browser and scheduled entries may start browser discovery,
browser commands or production checks. No PR worker may invoke them, even
through a package lifecycle hook, another test or an environment flag.
The separate main workflow owns post-merge smoke checks. Draft PRs defer
the source plan until they become ready.

## Script Tests

Run a repository contract directly with `node --test <file>`. PRs select
the affected files through the same source plan as workspace checks.
A weekly command fixture owns the subprocesses it verifies. A release
fixture requires its prepared package inputs and cannot certify ordinary
source validation. See [independent source checks](local-affected-validation.md#independent-source-checks).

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
