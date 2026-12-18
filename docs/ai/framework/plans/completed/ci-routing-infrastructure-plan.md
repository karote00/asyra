# CI routing infrastructure replacement

Proposed on 2026-12-16 for the repository tooling on PR #447.
The Framework CI maintainer owns closeout. This proposal changes no running
workflow, branch setting or delivery rule. It supersedes the incremental
routing strategy for future implementation. The existing
[delivery contract](../../../workflows/local-affected-validation.md) remains in
force until the replacement is verified locally.

**Readiness on 2026-12-16.** Start Tasks 1–3 locally. Task 4 requires proof
for each runner family. Task 5 switches callers on the feature branch.
Task 6 separates hosted observation, enforcement and merge. Deleting three
jobs with the current rules would block merging. This document authorizes
no remote changes.

## Decision

Replace path buckets, job-specific selectors and revision-specific reuse
branches with **one plan of required operations**. An operation is the smallest
independently runnable check with a meaningful result. A GitHub job groups
compatible operations for execution. A worker receives an exact list and
cannot add work. Remove a check when its only purpose is to preserve a retired
implementation detail.

For example, editing the Sim supervisor contract should run that contract and
applicable checks on the edited file. The contract needs Node, the workflow and
the manifest it reads. It needs no Sim app build, unrelated tooling tests,
browser or project installation. Changing the workflow's worker ordering must
also select the contract. Both directions are acceptance cases.

**Success means all and only the required work, once.** Record queue time,
execution time, transfer bytes and cost to explain results. Elapsed time and a
target number of jobs never determine acceptance.

## Why replace the current infrastructure

The observed implementation baseline is `3c2820795`. Derive expected
behavior independently of historical output.

| Evidence                                                                                                                                                                                 | Design consequence                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Hosted runs `49726546056` and `49727694809` took 7m05s and 1m32s. The latter changed one Sim test and ran six repository files with 113 cases.                                           | Prove exactly which files and cases ran, including work inside a job.  |
| At the local baseline, replay of the follow-up with matching evidence narrowed to one file. A cold plan could still request a full install for it.                                       | Cold selection must be minimal even without history.                   |
| Single-path simulation across 8,605 tracked files included 84 hosted repository test files. Editing each selected itself. Editing helpers, fixtures or workflow inputs missed consumers. | Construct and verify both input-to-check and check-to-input edges.     |
| One fixture harness launched install, test, type check, lint and build in two consumers. Build repeated the type check. Static traversal missed wrapped commands.                        | Enforce the execution boundary at runtime and split compound commands. |
| A synthetic fresh report excluded a present Design source from lint and naming. Both validators accepted it.                                                                             | Use the same positive evidence rules for fresh and reused work.        |

The simulation, fixture trace and synthetic report are local evidence.
No hosted false pass was established. Recount the inventory at the
implementation base. Historical counts, old test titles and job names are
never acceptance targets.

A direct Node 24 probe at `e573e525e` passed with read access to just the
Sim test, `.github/workflows/main.yml` and `apps/asyra-sim/package.json`.
Removing either data input separately produced `ERR_ACCESS_DENIED` at the
corresponding read. Invoke the file directly for this probe. Test discovery
can require extra directory access. Account for separate lint tools under
their own operations.

## One source of decisions

```mermaid
flowchart LR
  A[Candidate and target trees] --> P[Plan once]
  B[Owner contracts and dependency graph] --> P
  C[Verified prior results and artifacts] --> P
  P --> R[Required operations and reasons]
  R --> H[Valid prior results]
  R --> M[Missing operations]
  M --> W[Prepare and execute exact work]
  W --> V[Verify actual operations]
  H --> V
  R --> V
  V --> G[Candidate status]
```

1. **Declare once.** Use one versioned operation format under `scripts/ci/`,
   organized by owner. Derive workspaces, scripts and build edges from the
   project manifests, workspace catalog and Turbo tasks. Derive file edges
   from imports, re-exports, aliases, setup, project references and config
   inheritance. Declare data reads, glob membership, environment, generated
   outputs and dynamic edges that cannot be inferred. Key the generated
   index by tree and derivation rules. Update changed subgraphs and rebuild
   missing indexes from authoritative inputs. Never maintain a second
   editable copy of derived edges.
2. **Plan once per candidate.** A small trusted bootstrap reads Git metadata
   and the inputs needed to resolve the graph. Capture base, head, integrated
   tree, event, policy and attempt. Compare the base with the integrated tree
   for obligations. Use prior input identities only to decide reuse. Read old
   and new edges for moves, deletions, new members, file modes and links.
   Follow former edges to surviving consumers. Require evidence that a
   deleted check's obligation was retired or reassigned.
   Union by operation identity, remove reverted obligations and deduplicate
   prerequisites. Emit one immutable plan with a digest, reasons for every
   decision and a record of any unresolved input. No worker, workflow
   condition, cache lookup helper or collector reclassifies changes.
3. **Choose resources last.** Remove proven work before forming a matrix.
   Traverse prerequisites only for remaining consumers. A producer supplies
   a required output once per compatible environment. A prior test result
   cannot provide missing build files. Group compatible operations for
   execution without expanding their file lists. With no work, only admission
   and the required status remain.
4. **Execute exactly.** Resolve each entry to executable, arguments, working
   directory, allowed inputs, environment, children, expected cases and
   outputs. Give each worker only its declared files and tools. Split shell
   chains, implicit pre/post scripts and nested package commands into explicit
   operations. Prevent unauthorized launches and restrict inputs before
   execution. Reconcile observed processes, reads, runner events and outputs
   afterward. A trace alone cannot prevent an effect. An opaque command
   blocks admission.
5. **Reconcile once.** For each required identity accept exactly one current
   execution or one verified prior success. Compare actual work with the
   dispatched list in both directions, including multiplicity. Verify every
   edge that needs output bytes. An exclusion must be decided in the plan
   with a reason. Workers cannot mark a required input inapplicable.

The PR planner computes four sets.

```text
required = affected contracts for the integrated change allowed on PR
reused   = required identities with verified matching evidence
execute  = required minus reused
prepare  = unsatisfied prerequisites of execute, deduplicated transitively
```

A check that is itself a required deliverable stays in the required set even
if its output is unused. Union producers and executable checks by key.
If a reused build needs to run for missing bytes, count it once as fresh
and remove it from the reused set. Preparation cannot start another test.
Show operation IDs, evidence sources, invalidation reasons and dependency
chains. Keep the summary short and reference the full plan for details.

Missing proof for known work schedules that work. Unknown ownership, unresolved
reads, contradictory evidence or a moving candidate block acceptance with an
owner and path. For an archive lost after planning, allow only the
materialization branch predeclared for that resource. Otherwise abort
the attempt. A worker can never widen its selection.

### Granularity and reuse

Each operation declares a stable ID, owner, purpose, cadence, executable,
input closure, prerequisite IDs, outputs, resource requirements and evidence.
An indivisible group requires an explicit shared setup or invariant and a test
showing why it cannot be split. Directory membership alone is insufficient.

| Unit                                             | Reuse boundary                                                                                                                                                                                                                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace test, tooling contract, lint or naming | File or independently runnable group plus its actual inputs, rules, toolchain, setup and relevant project context. Include type-aware dependencies when required.                                                                                         |
| Type check or build                              | Project, target, effective config, sources, dependency interfaces and declared output digests. Use a public interface alone only when the consumer truly reads only that interface.                                                                       |
| Dependency validation                            | Separate manifest rules, resolved dependency checks and advisory scans. Include the relevant resolution graph, policy and advisory snapshot or freshness window. Report indirect-only advisories. Preserve blocking direct findings and scanner failures. |
| Checkout and tools                               | Fetch a verified sparse input set. Reuse verified objects and tools by digest, platform and version where available. A fresh hosted runner still needs its bootstrap and any missing bytes.                                                               |
| Installation                                     | Exact workspace closure, effective dependency and resolution fields, relevant lock entries, patches, Yarn settings, runtime ABI, platform and lifecycle inputs. Ordinary source edits keep the installation. Unbounded install effects prohibit sharing.  |
| Artifacts                                        | Check provenance, content and safe extraction before use. Produce a missing artifact only for a pending consumer. Never reuse publication, deployment or a mutable working directory as proof.                                                            |

Separate the **semantic key** above from the **run identity** that proves who
produced it, for which repository, candidate, policy, run and attempt.
Rebind verified evidence to the current plan without trusting a previous SHA
alone. Limit hosted reuse to authenticated successful attempts in
the same repository, PR and trust domain. Search prior successes across
pushes, rebases and reverts. Never skip over a later failure or revocation
for the same key. Incomplete history is a miss for that key. A changed
target or policy requires a new decision. Expire only affected results.
Check the original producer behind reused results and reject corrupt proof.
Keep local, hosted and scheduled trust domains distinct.
Bound scheduled evidence by the requested period. Treat a cache as a source of
bytes, never as a passing check.

### Maintenance example

A new Node contract under an existing owner inherits its runner and default
cadence. Discover its imports automatically. If it reads a fixture through a
computed path, declare that input alongside the contract. Changing the fixture
now reaches the contract. Moving the contract to weekly changes one cadence
field. No workflow edit, cache exception or second test list is needed.
Verify the behavior with a checked-in example independent of the planner.

## Execution boundaries

| Entry                        | Work admitted                                                                                                                                                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local source                 | Preview or execute the same source selection against the local snapshot, including staged, unstaged, untracked and deleted paths. An explicit full source command still excludes E2E.                                                                                      |
| Local E2E and delivery       | The task owner explicitly runs affected product E2E, discovery, SDK browser consumers and applicable production preflight before push and PR creation or update. Verify current results against the clean candidate and target. Record a reason for an empty selection.    |
| PR                           | Affected ordinary source, tooling, workspace, dependency and build contracts only. No product E2E, browser discovery, browser source reads, performance profiles, hardware probes or production artifact verification. A workflow edit can select its own contract checks. |
| Main                         | Verify the integrated tree and trusted PR coverage. Coalesce pending production checks per affected consumer across the merge batch. Run only uncovered integration obligations. An unproven or direct push cannot inherit an unrelated PR success.                        |
| Daily                        | Explicit scheduled smoke, browser journeys, designated profiles and regular integration checks.                                                                                                                                                                            |
| Weekly                       | Complete scheduled coverage, including expensive fixtures and extended suites. When weekly covers daily for the same period, dispatch the overlap once.                                                                                                                    |
| Manual, hardware and release | Explicit target, environment and owner. Preserve required packed-consumer and release verification. A skipped hardware probe supplies no success.                                                                                                                          |

Separate entry points at the workflow and executable level. The PR entry cannot
import or invoke the browser runner, including through a helper, fixture,
environment flag or command alias. Classify browser paths from metadata only.
Checks that read browser sources move to the dedicated local or scheduled
entry. Preserve ordinary tests of the routing boundary with synthetic inputs.
Keep the source of cadence declarations shared without loading every runner.
Assign edited profiles, probes and browser runners to explicit local or
scheduled owners even when the PR requires no source operations.

Daily and weekly currently call `main.yml` independently. On the Taipei
weekly date, let weekly own common checks. At daily dispatch verify the
covered period, tree and keys. Recover any uncovered daily work after a
missed or failed weekly run. Serialize overlapping dispatch by period and
recheck coverage before starting work. Test delayed starts and changed
inputs before switching callers.

### Merge and trust

On 2026-12-16 the effective `main` rules came from repository ruleset
`11441653` (`protect-main`). The classic protection endpoint returned 404.
The ruleset was active, strict, had no bypass actors and required four
checks from GitHub Actions integration `15368`. All four were present at
#447 head `2c01e8c80`. The last three report selection outcomes. Success
does not attest to a local browser run.

- `validate` remains the source aggregate.
- `e2e-tests`, `collaboration-e2e-tests` and `production-artifact-tests`
  retire through the coordinated transition in Task 6.

Run the aggregate after failures as well as successes. Reject any missing
required result. Only a ready PR may publish its required name. Keep manual,
draft, main and scheduled names distinct. Verify event, head, target, tree,
attempt and producer even on success. See
<a href="https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks" target="_blank" rel="noopener noreferrer">GitHub required check behavior</a>.

A required Actions name alone does not identify a protected workflow.
For web merge enforcement use a separately controlled producer with its
own required check identity, provisionally `delivery-evidence`. It must
verify the approved planner and worker versions, execution provenance,
coverage and local delivery attestations outside PR-controlled code.
Give no privileged credentials to candidate code. Bind evidence to the
repository, inputs, policy and producer. Re-attest the current candidate
after verifying unchanged inputs. A developer signature proves who asserted
a result. Independent proof of execution requires a trusted runner.
PR source commands never load browser evidence or code.

The four required checks do not establish this independent gate. Identify
the producer, approval path, signing authority, expiry and revocation in
Task 1. If unavailable, keep enforcement and merge blocked.
A new App, service or rule change requires explicit authorization.

## Retirement decisions

**Repository Tests** currently groups checks of the repository's own tooling,
workflows, configuration, documentation, packaging and fixtures. Retire it as
a scheduling unit. Keep useful assertions under their real owners. For example,
the Sim supervisor test lives under `apps/` and verifies CI infrastructure.

The following names identify the baseline to remove or split. These are
migration instructions, never a list of files the new system must preserve.

| Baseline                                                                                                                                | Required end state                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/ci-scope.mjs`, `ci-input-impact.mjs`, `test-impact*.mjs` and separate local, main and hosted selectors                         | Retire independent selection paths. Keep only event input adapters and one graph traversal.                                                                                                                                                                 |
| `scripts/ci-relationships.json`, `scripts/ci/test-cadence.json`, duplicated workspace lists and workflow conditions                     | Migrate unique owner declarations to one schema. Delete broad path buckets, precedence tables, copied lists and old readers.                                                                                                                                |
| `revision-groups.cjs`, `revision-impact.cjs`, `target-sync.mjs`, `workspace-reuse.cjs`, `check-reuse.cjs` and `checkout-validation.mjs` | Remove previous-push, test-only, rebase and special checkout shortcuts. One comparison of required operation keys handles every change shape.                                                                                                               |
| `installed-tools.cjs`, checkout and workspace installation helpers                                                                      | Retain validated content handling as resource providers. Delete decisions about which checks run and assumptions that a whole project install is required.                                                                                                  |
| `scripts/run-repository-tests.mjs`, `run-ci-checks.mjs`, `run-workspace-checks.mjs`, `validation-checks.mjs` and `test:scripts*`        | Retire blanket dispatch and duplicate command aliases. Bind surviving focused commands to leaf operations. Keep deliberate full runs at explicit entry points only.                                                                                         |
| `source-test-*.mjs`, `source-test-*.cjs` and ad hoc command parsers                                                                     | Keep useful static dependency extraction. Replace command spelling checks as enforcement with restricted execution and independently observed effects.                                                                                                      |
| `check-receipts.cjs`, `scope-results.cjs`, `workflow-results.cjs`, `routing-contract.cjs` and reporter special cases                    | Replace divergent acceptance logic and title matching with one verifier, stable requirement IDs and observed runner case outcomes. Reject old receipt formats at cutover.                                                                                   |
| `.github/workflows/main.yml` and its callers                                                                                            | Delete dormant PR browser, profile and production branches, skipped placeholder jobs and repeated selection expressions. Keep scheduled and delivery entry points separate. Never recreate `shared-validation`.                                             |
| Tests tied to old YAML step labels, script strings, file counts or retired components                                                   | Delete obsolete assertions. Replace behavior-bearing assertions first. Remove retired tool references from active commands, hooks, templates, rules and guides. Keep standalone tool source outside workflow admission. Leave historical records untouched. |

For every existing test and command record **keep, split, move, merge or
delete**, its unique failure condition, owner and replacement evidence.
Merge duplicate checks only when one detects both failures. Delete a test with
no surviving obligation. A check with an unknown purpose blocks removal until
its owner is resolved. Discard the migration inventory as a routing input.

## Fixed acceptance contract

Freeze the same gates for every iteration. Preserve the ten original dimensions
and add explicit checks for the failure modes they missed. Expected results
come from reviewed fixtures and owner contracts independent of production
selection. For each scenario compare expected obligations, the plan, observed
processes and files, and the final accepted identities. Check positive and
negative expectations, including zero work. A green job alone proves none of
these comparisons.

| ID  | Dimension                | Required proof                                                                                                                                                                                                         |
| --- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | Completeness             | Enumerate every tracked path, workspace, script, workflow, config, test, nested fixture and explicit exclusion. Each has an owner or reviewed reason for no execution.                                                 |
| 02  | Necessity                | Every scheduled operation and prerequisite has a causal path to a required outcome. Unrelated edits yield no new work.                                                                                                 |
| 03  | Required coverage        | Every obligation has exact passing evidence. Missing, empty, skipped, duplicated or substituted cases fail.                                                                                                            |
| 04  | Isolation                | The PR command graph and actual process tree have zero browser, performance, hardware and production work. Verify dedicated entries still cover these obligations.                                                     |
| 05  | Recursion                | Exercise wrappers, package prefixes, lifecycle scripts, aliases, shell chains, computed calls, cycles and implicit whole-suite discovery. Reject unauthorized expansion before launch.                                 |
| 06  | Composition              | Permutations of mixed changes produce identical obligations. Shared prerequisites run once and distinct contracts survive deduplication.                                                                               |
| 07  | Freshness                | Change each effective input independently, then unrelated inputs. Only affected evidence expires. Include tool, policy, target, platform and advisory changes.                                                         |
| 08  | Failure handling         | Propagate failed, cancelled, stale, inconsistent and untrusted results. A moving candidate cannot pass using an earlier status.                                                                                        |
| 09  | Work counts              | One impact decision per event, zero consumer replans, one execution per missing identity and no workers or resource preparation for fully proven work.                                                                 |
| 10  | Cross-push reuse         | Test every workspace group, tooling contract, lint, naming, dependency validation, checkout, installation, tool and build with cold, warm and partial evidence.                                                        |
| 11  | Reverse coverage         | Perturb each input edge in graph fixtures. Verify both directions independently and compare observed reads with declarations for each runner family. Include additions, deleted dependencies, globs and renamed files. |
| 12  | Actual effects           | Compare real child processes, file sets, case IDs and output digests with the approved operations. Detect hidden fixture installs and repeated type checks.                                                            |
| 13  | Exclusion integrity      | Feed the same invalid fresh and reused reports to the verifier. A present required file cannot disappear through `not-selected`, an exclusion list or zero matches.                                                    |
| 14  | Resource necessity       | Count fetched paths and bytes, restores, installs and builds. Node-only checks require zero project installs. A missing archive regenerates only required resources.                                                   |
| 15  | Revision sequences       | Exercise broad → narrow → metadata → mixed → revert, multi-commit pushes, reruns, target movement, rebases, force pushes, forks and missing history. Verify remaining obligations at every step.                       |
| 16  | Independent verification | Deliberately remove an edge, add a stray test, reuse a stale key, skip an assertion and forge a success. Each fault must make the independent acceptance suite fail.                                                   |

### Mandatory examples

Run the same inventory procedure across all owners, including new ones. The
examples below are permanent regression cases, never special path rules.
Each case specifies both required and forbidden work. Include the applicable
file checks in each positive expectation.

| Edit or sequence                                                                                                                                          | Expected observation                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs` alone, cold and after a broad push                                                         | One tooling file. No other test, app suite, full project install or build. Account separately for file check tools. Reuse unrelated proven obligations.               |
| Worker ordering in `.github/workflows/main.yml`, then an unrelated workflow change                                                                        | Exercise the worker handoff contract on the relevant change. Avoid Sim product tests, FieldScope profiles and production artifacts.                                   |
| `ci-hardware.cases.mjs`, `workspace-build-validation-helpers.mjs` and `fixtures/security-audit/picomatch.ndjson` under `scripts/__tests__/`, individually | Exercise the cadence, affected build and audit consumers respectively. No execution of the hardware probe itself.                                                     |
| `packages/render-engine-pixi/vitest.config.ts` or the AI runtime equivalent                                                                               | Exercise the applicable Vitest exclusion contract, without invoking excluded suites.                                                                                  |
| `packages/utils/src/index.ts` and an internal implementation edit separately                                                                              | Derive the actual downstream consumers for each. Release guidance needs an independent causal edge.                                                                   |
| `apps/asyra-design/src/index.tsx` with unchanged dependencies                                                                                             | Verify actual lint and naming coverage. Reuse a compatible installation. Never start unrelated app groups.                                                            |
| `apps/asyra-bim/e2e/batch-output.spec.ts`                                                                                                                 | Select its local browser obligation. Zero browser file access or execution by PR source commands.                                                                     |
| `create-app/starter-app/template/gitignore`, a CLI entry and a nested fixture separately                                                                  | Validate the relevant distributed file, generator or fixture owner. Keep generated consumer work explicit and scoped.                                                 |
| Each tool's own command and each SDK entry, including `sdk/simulation/src/index.ts`                                                                       | Exercise only the consuming contracts. No unrelated product validation or implicit packed browser consumer.                                                           |
| `.yarnrc.yml`, `.github/dependabot.yml`, effective root configs, then a literal `.gitignore` at any depth                                                 | Re-evaluate matching installation or workflow contracts for effective inputs. An isolated ignore change requires zero validation workers, tools, installs and builds. |
| Documentation contract, inert asset, deleted helper and a previously unseen path                                                                          | Select actual readers, do nothing for reviewed inert data, retain former consumers for deletion and block unresolved ownership.                                       |
| Broad success → one test → ignore edit → helper plus source → revert only the helper                                                                      | Compare exact retained, removed and fresh identities at every revision. No reset to cumulative execution and no use of reverted evidence for a sibling.               |

## Implementation sequence

Use `codex/ci-workspace-commands` for #447 while it remains the open source
branch. Follow [task context](../../../workflows/task-context.md). Start Task 1
from a commit containing this revision. Each later task selects a base that
includes its accepted predecessor commits. Refresh the inventory if the
integration base changes. These are local milestones. Ship one implementation
without two active planners or an intermediate compatibility layer.

The scope covers CI scripts, their tests and fixtures, validation commands
and configs, workflows, hooks and current documentation. Preserve product
behavior, publisher policy and historical records. No new dependency,
runtime, service or infrastructure change is assumed. All tasks are pending.

### Handoff and acceptance

Use the existing tooling test area for permanent fixtures. Each fixture
supplies its own input trees, event, available evidence and expected sets.
Use the following data at component boundaries. These are fields in the
plan and results, not separate configuration files.

| Producer | Output consumed by the next task                                                                                            |
| -------- | --------------------------------------------------------------------------------------------------------------------------- |
| Task 1   | Reviewed expected IDs, excluded IDs and reasons, permissible effects and deliberate faults per fixture.                     |
| Task 2   | Operation IDs, prerequisite edges, input selectors, expected case identities, runner and cadence.                           |
| Task 3   | Candidate identity and plan digest, required IDs, reuse sources, dispatch groups, material inputs and reasons.              |
| Task 4   | Plan digest and attempt, per-operation key, actual cases, process and resource counts, output digests, result and blockers. |
| Task 5   | One tested change set, removal inventory, local evidence and a rehearsed rollback.                                          |
| Task 6   | Two hosted comparisons, rules before and after, and independent main and scheduled observations.                            |

Use the existing `yarn validate:routing` name as the final local entry.
During construction, run the exact new test files directly with Node.
A stage proves its own outputs. No stage requires a downstream component
that has yet to be built. The inventory replay evaluates graph mutations
in memory. It never runs every product test for every file. Runtime probes
exercise each distinct runner and boundary with focused fixtures. Hosted
checks compare actual execution for each dispatched operation.

## Task 1. Freeze independent expectations before replacing code

**Owner and scope.** Framework tooling tests in `scripts/__tests__/` and
direct owner fixtures. First reproduce the missing Sim workflow consumer,
the unnecessary cold install and the accepted empty Design report. Prove
each failure before changing production code. Retain the input and expected
result, without requiring the retired planner to reproduce bugs forever.

**Exit.** Enumerate tracked files, manifests, scripts, Turbo tasks, workflow
callers, test roots and nested fixtures. Trace imports, data reads, glob and
config inheritance, lifecycle and child commands. Link every current routing
assertion to an obligation or a justified retirement. Prove the independent
fixture comparator rejects missing, extra, duplicated and stale observations.
Rehearse the three-file Node probe from the repository root at the baseline.

```sh
test_file=apps/asyra-sim/scripts/__tests__/supervise-tests-ci.test.mjs
node --permission --allow-fs-read="$PWD/$test_file" \
  --allow-fs-read="$PWD/.github/workflows/main.yml" \
  --allow-fs-read="$PWD/apps/asyra-sim/package.json" "$PWD/$test_file"
```

Require one passing case. Repeat twice, omitting one data grant each time.
Expect denial at the corresponding read. Record trusted verification and
runner availability separately. The comparator and inventory must pass.
Known production failures remain open until their owning stages. Never
commit a failing check as the stage boundary.

## Task 2. Build the operation graph and split the commands

**Owner and scope.** `scripts/ci/`, workspace catalog, root and owner
manifests, Turbo tasks, test configs and affected harnesses. Give every
surviving check one executable entry. Split the app-update fixtures by
consumer and remove repeated type checking. Add focused entries without
breaking current callers before Task 5.

**Exit.** Compare forward and reverse graph queries with independent
fixtures for every owner. Verify new workspaces, glob membership, moves,
deletion and transitive config changes. Collapse cycles in source imports
into one dependency component. Reject cyclic execution prerequisites,
undeclared dynamic reads and ambiguous ownership. Show that an unrelated
workspace stays outside the result. Prove graph portions of 01–06 and 11.

## Task 3. Plan required work and resources once

**Owner and scope.** Planner, event adapters, history reader and resource
providers in `scripts/ci/`. Start with Git tree metadata, control files and
a verified graph index. Prove a literal ignore-only edit using both sides
of the diff before loading parsers. Preserve cumulative obligations on a
mixed PR. Without prior proof rebuild its required set. Never treat a move
to or from an ignored path as an ignore-only edit.

The current `scripts/test-impact.mjs` needs TypeScript for import analysis.
Use the locked parser as a separate tool when necessary. On index loss read
the applicable source and configuration blobs. Measure this bootstrap cost
separately. A metadata-only change with no outstanding work must require
neither the parser nor a project install.

Keep the full plan in a digest-verified artifact. Send only its identifier,
digest and bounded group IDs through workflow outputs. Batch compatible
operations within <a href="https://docs.github.com/en/actions/reference/limits" target="_blank" rel="noopener noreferrer">Actions limits</a>.
Test zero groups, more than 256 operations and oversized plans. No group
may silently lose or widen a file list.

**Exit.** Prove one Git input collection and impact decision per event.
Compare planned obligations, keys, group membership and deduplicated
resources for 02, 06–10, 14 and 15 against synthetic histories. Test the
same obligations with a missing archive and a missing result separately.
Task 4 measures actual materialization and invocation counts.

## Task 4. Enforce execution and verify evidence

**Owner and scope.** Workers, restoration, reporters and verifier under
`scripts/ci/` with focused runner tests. Use Task 3's exact dispatch. Start
with the Node contract. Then cover Vitest, type checks, lint, dependency
scans, builds, shell and native supervisors, and fixture package commands.
Keep case discovery inside a bounded runner. Give dynamic cases reviewed
parameter identities or a verifiable membership rule. A runner's own green
summary cannot define what was required.

Use a read-only input tree with a separate writable output directory.
Run child-free Node contracts with process creation denied. For tools
needing subprocesses, launch fixed commands through the worker and
isolate nested runners from unrelated test files. Verify the observer
against a harmless denied child and an unexpected read before relying on
it. Test allowed and denied reads, wrapped commands, environment changes,
lifecycle scripts and duplicate launches. For each family specify the
permitted file set, launch mechanism, observer and failure signal. Check
that the denied child never starts. The
<a href="https://nodejs.org/download/release/v24.20.0/docs/api/permissions.html" target="_blank" rel="noopener noreferrer">Node permission model</a>
helps test accidental access. It cannot isolate hostile code. Prove stronger
containment on an isolated Linux runner with independently controlled
inputs before accepting hosted enforcement. The reviewed macOS environment
had no reachable Docker daemon. A local Node probe cannot certify hosted
Linux isolation.

**Exit.** Require exact runner cases, fresh and reused evidence parity,
actual process counts and verified artifact restoration for gates 03–05
and 07–16. Reject mismatches, missing observers and incomplete case lists.
If a required operation cannot be contained, split it and retest or block
the cutover. Never silently remove it from PR coverage. Record platform
claims still awaiting the first hosted run separately from local results.

## Task 5. Switch all entry points and delete the old implementation

**Owner and scope.** Workflows, root commands, hooks, validation scripts,
direct tests, documentation and active rules. Prepare the following edits
together on the feature branch. Do not push an intermediate state.

1. Point `validate:routing` and `scripts/ci/delivery.mjs` at the new acceptance
   runner before removing `run-repository-tests.mjs routing`. Update the
   hook, local inputs, browser freshness and verification readers together.
   Keep `validate:local`, `validate:delivery` and the pre-push contract. Delivery
   stores verified evidence. Pre-push checks the exact tip, clean tree,
   target, original results and ref update without starting the tests again.
   Mismatches block delivery. Update rules requiring ten gates to cover all
   sixteen.
2. Split `main.yml` into PR-only orchestration and separate scheduled and
   manual callers. Rewire `daily.yml` and `weekly.yml` in the same change.
   Preserve manual cadence choices. Keep local and scheduled browser
   execution separate.
   Test ready, draft, reopened, failed, cancelled and no-work candidates.
3. Migrate `scripts/ci/main-integration.mjs` with its PR result reader.
   Preserve first-parent recovery since the last verified main checkpoint.
   At cutover verify the checkpoint immediately before the transition.
   Drain older pending work or account for it explicitly. Never accept
   legacy receipts as new proof. Test squash, merge, rebase, intervening
   pushes, missing history, superseded runs and failed artifact publication.
   Advance the checkpoint only after all required integration work succeeds.
4. Delete the retired paths and incompatible evidence readers. Check imports,
   executable strings, hooks, workflow calls and active documentation. Run
   the focused successor entry points from a clean checkout to expose lost
   imports and undeclared local files. Preserve cleanup and job hang guards.

**Exit.** All 16 local gates must pass, including negative fixtures,
delivery and pre-push simulations with no network writes, exact operation
counts and zero active legacy routes. Rehearse the ruleset transition
offline. Preserve a known-good rollback revision and the current policy
snapshot. Separate completed local evidence from pending hosted evidence.

## Task 6. Verify hosted behavior and close the migration

**Owner and scope.** The Framework CI maintainer coordinates #447 and
the repository administrator owns enforcement. The steps below require
authorization for the relevant remote operations. A push never implies
permission to change rules or merge.

1. **Preflight.** Re-read the PR, target, effective branch rules, bypass
   actors, check producers and all open PRs targeting main. Read
   `repos/karote00/asyra/rules/branches/main` and the referenced rulesets.
   Compare required context and integration pairs with check runs on the
   current candidate. Never infer protection from the classic endpoint
   alone. Confirm a trusted producer can report the independent check
   for this repository.
   If unavailable, keep current protection and limit any authorized pushes
   to source CI observation. Enforcement and merge remain blocked.
   Rehearse missing, wrong-source and stale results.
2. **Observe under existing rules.** After local gates and delivery pass,
   push the complete cutover. Keep strict protection active. Expect the
   three retired contexts to remain unmet during observation. Do not add
   placeholder successes. Wait for the new source checks and compare
   expected, planned, executed and accepted operations. Record run IDs,
   attempts, trees, queue and execution times, job creation, bytes and
   resource counts. Mark unobservable metrics explicitly. A missing
   mandatory measurement fails its gate.
3. **Verify reuse.** After the first new checks pass, validate and push one
   meaningful isolated test improvement. Keep the first revision complete.
   Verify both observed deltas and absent jobs. Record why each key changed
   or survived. Repeat the pair after any correction. Pending retired
   contexts are never a successful merge verdict.
4. **Switch enforcement.** Require both new results on the current #447
   candidate first. Verify the independent producer rejects controlled
   negative cases before relying on it. Prove coverage on every other
   PR or document that it must synchronize before merge. Obtain the
   administrator's decision on the impact of any outstanding PRs.
   After approval, recheck the policy snapshot and replace the three retired
   requirements with the verified independent context and producer in one
   ruleset update. Preserve `validate`, strict mode, bypass restrictions and
   every unrelated rule. Read back effective rules and verify the candidate
   and other PRs. Check that missing, skipped, stale or wrong-source evidence
   cannot produce an accepted verdict. The independent producer must
   explicitly reject a skipped aggregate even if GitHub accepts that status.
5. **Closeout.** Report PR readiness separately from merge. After an
   authorized merge verify the main checkpoint. Observe real daily and
   weekly executions before closing their obligations. Two PR runs cannot
   prove those schedules or every local fault-injection case. Keep the
   relevant gate open until its evidence is observed.

On discrepancy stop rollout. Before a rule change the original rules remain
in force. After a rule change, block merging, retain the trusted gate and
prepare a reviewed revert that emits the original four contexts. Verify
those results before any separately approved restoration of the original
rules. Keep protection active throughout. Never leave a dormant planner,
fake status or permanent compatibility switch.

## Closeout

Completed: 2026-12-18
Reviewed source: cfcd816994ae13195d868ce3d353455823fa3651
Outcome: PR #447 replaced the selectors with one operation plan per candidate. PR #450 established the delivery rules. PR #453 added the shared push hook. PRs #456, #459–#463 and #465 resolved failures exposed by the scheduled runs. Both manual workflows passed on the reviewed tree, including the BIM SDK added in #464.
Decision: The owner superseded the separate hosted verifier proposed in Task 6. Ruleset `11441653` requires strict `validate` from GitHub Actions (app `15368`) with no bypass actors. Humans and agents must verify the applicable local E2E evidence before delivery, even with explicit authorization. GitHub's merge UI cannot attest to those local results. The three retired browser and artifact checks stay outside PR CI.
Exit criteria: The routing receipt for tree `0718ebb868294ccf00202e71de2959b7cb18d7b3` passed all 16 requirements across 73 files and 365 cases. The hosted pair below verified selection and reuse. Main checkpoints <a href="https://github.com/karote00/asyra/actions/runs/50047057610" target="_blank" rel="noopener noreferrer">50047057610</a> and <a href="https://github.com/karote00/asyra/actions/runs/50257928751" target="_blank" rel="noopener noreferrer">50257928751</a> passed. Both schedules matched the regenerated selections, job identities and final coverage stamps.

### Hosted observations

| Run | Elapsed including queue | Observed work |
| --- | --- | --- |
| PR #447 baseline <a href="https://github.com/karote00/asyra/actions/runs/50026216885" target="_blank" rel="noopener noreferrer">50026216885</a> | 43m 10s | 24 jobs executed 16,191 required operations and 5 prerequisites. |
| PR #447 isolated Sim test <a href="https://github.com/karote00/asyra/actions/runs/50037148470" target="_blank" rel="noopener noreferrer">50037148470</a> | 1m 32s | 4 jobs executed 5 operations and reused 16,186 matching results. Two tool restores, no installs, builds or E2E. |
| Daily <a href="https://github.com/karote00/asyra/actions/runs/50259099967" target="_blank" rel="noopener noreferrer">50259099967</a> | 1h 00m 40s | 55m 44s from scope start. 68 jobs passed, 2 skipped. All 902 source results accepted. |
| Weekly <a href="https://github.com/karote00/asyra/actions/runs/50259887605" target="_blank" rel="noopener noreferrer">50259887605</a> | 3h 07m 40s | 2h 12m 05s from scope start. 126 jobs passed, 1 skipped. All 16,416 source results accepted. |

Both PR runs passed on their first attempt with zero initial queue time.
The follow-up fetched 3,140 bytes of changed worker source. The changed test
invalidated its own checks and the advisory scan required fresh data.
Transfer counters exclude setup and artifacts. Total network traffic and
billing were unavailable. Elapsed times describe these runs only.

Both schedules exercised Design native focus, Sim wafer pause and replay,
BIM SDK consumption and production artifacts. Command fixtures ran weekly.
The optional BIM hardware runner was not requested on either schedule.
The browser results do not establish that hardware-specific performance passed.
