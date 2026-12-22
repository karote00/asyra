# Node 24 artifact actions

## Task 1 - Migrate artifact transfers and verify their contracts

The repository CI maintainer owns this development task and eventual closeout.
Start from origin/main at `8e83e841912b498aa52d2477addf364dbb3f4b98`.
There are no predecessor changes. The reviewed planning commit on this
branch is the implementation base.

### Boundary and diagnosis

The runner selects the JavaScript action runtime from the action manifest.
The source jobs separately provision Node 24.22.3. Leave the project runtime,
the verified toolchain, package inputs and all runner settings intact.
The PR and main checks reported forced runtime substitution for pinned
artifact actions. The existing workflow tests check immutable reference
syntax and job contracts but do not identify the declared runtime.

Inspect all direct steps and reusable job calls in the 16 workflow files at
the base. Resolve each distinct external reference to its upstream manifest
at the full commit, check release provenance and compare the inputs and
outputs actually used. Keep this review separate from offline PR checks.

| Action                    | Baseline        | Reviewed Node 24 release | Full commit                                |
| ------------------------- | --------------- | ------------------------ | ------------------------------------------ |
| actions/upload-artifact   | v4.6.2, 30 uses | v7.0.2                   | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |
| actions/download-artifact | v4.3.0, 12 uses | v8.0.2                   | `9000827ccba6bdab643e8b6fd33ac0654aef8333` |

The other external actions already declare Node 24. Limit workflow edits to
the two references and their existing version annotations in `main.yml`,
`main-integration.yml`, `source-schedule.yml`, `scheduled.yml`, `e2e.yml`,
`fieldscope-profile.yml`, `cloudflare-app-delivery.yml` and
`site-cloudflare.yml`. Keep the existing source, scheduled, hardware and
manual delivery paths. Do not add triggers, dependencies, permissions,
secrets, fallback flags, caches or new runtime installers.

### Implementation and review sequence

1. Commit this plan and its index after scope and feasibility review.
   Bind the implementation to this heading. Inspect the existing workflow
   and Node tests on the unchanged definitions.
2. Add a Node contract in `.github/__tests__` with the existing YAML parser
   and the narrow computed read declaration in
   `scripts/ci/operations/access/tooling.json`. Read the workflow directory
   and each direct YAML file once. Check the actual parsed steps against
   reviewed action identities and immutable commits. Resolve local workflow
   calls within that inventory. Require review of unknown actions and new
   pins, including future automated dependency proposals. Do not query
   mutable tags or execute upstream code during tests.
3. Prove rejection of both old references before changing the workflows.
   Test altered pins and unsafe transfer options. Use test-local identifiers
   only. No public or persistent identities change.
4. Replace every affected pin. Preserve ZIP creation and extraction, strict
   digest mismatch handling, original name and pattern selection, hidden
   file policy, compression, retention, paths, merge behavior and missing
   file decisions. Do not enable direct uploads. A single file such as
   `parser.zip` must still be a member of the outer artifact.
5. Compare every workflow with the base allowing only the reviewed
   substitutions. Verify the inventory, source routing and focused consumers
   on the same candidate. Review and commit the validated local change.

### Verification matrix

| Boundary                 | Cases and required evidence                                                                                                                                                                                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime and inventory    | Resolve release tags to signed commits and read `action.yml` at each pinned SHA. Require `runs.using` to be `node24`. Parse all YML and YAML workflows, including reusable definitions. A new file, rename, removal, unreviewed SHA or mutable tag must be observable.                                                                                   |
| Source handoffs          | Run the workflow definition, CI cadence, Node runtime and hosted transfer tests. Preserve read-only planning, bounded worker jobs, per-attempt namespaces, checkout credentials disabled, and independent validation with or without workers. Rejected upstream results cannot reach publication.                                                        |
| Provenance and integrity | Exercise cold and restored material, split syntax and parser data, same-PR receipts and permitted main inputs. Keep run, repository, fork, attempt, freshness, digest, archive and member checks. Missing, stale, malformed or unauthorized evidence cannot prove success. Keep nested files and merged worker reports readable.                         |
| Integration and schedule | Run main integration and affected scheduling contracts. Preserve first-parent recovery, checkpoint permissions, scheduled aggregation and GPU isolation. Review runner support and record any unavailable live evidence. Keep browser discovery on its dedicated path.                                                                                   |
| Delivery                 | Run both Cloudflare workflow tests without dispatching a delivery. Check static bundles, guidance reports and separate upload and download locations. Compare triggers, environment protections and credential scope against the base.                                                                                                                   |
| Change selection         | Run `yarn lint:naming`, affected lint and `yarn validate:local` preview. Verify the regression is a source operation with the exact workflow inputs and directory membership. Use focused Node tests and the affected routing checks. Run explicit local E2E selection separately. Follow the existing delivery policy for subsequent remote operations. |

### Risks and acceptance

Action majors can change extraction layout, digest handling or supported
runner versions. Check upstream behavior and stop on an unsupported input,
weaker verification, unaccounted workflow edit or failed required test.
Report unrelated failures separately. The offline contract establishes
reviewed identities and configuration. It cannot establish live service
behavior. Keep the hosted PR and main results pending until separately
authorized and observed on the exact revisions. Check annotations on every
relevant job for forced Node 20 substitution, as well as actual transfers
and successful independent acceptance. Do not trigger a deployment to test
this migration.

Local acceptance requires both old actions to fail the new check, every
external action to match a reviewed Node 24 commit, no out-of-scope
workflow changes, complete input routing and passing focused tests. Record
local evidence and remaining hosted or hardware limitations separately.

### Pre-implementation review

The two release commits above have verified signatures. Their manifests
accept all six upload input names and four download input names used here.
The upload default keeps the outer ZIP. Download extracts by default,
retains named and merged destinations and fails on digest mismatch. Check
these defaults again whenever approving new pins. A digest protects the
transfer only. The separate verifier still owns acceptance of the producer,
candidate and contents.

Keep the regression independent of future workflow counts. The 42
substitutions are a migration check against this base only. Test workflow
membership with the real directory listing and declare both YAML extensions
for the same reader so a future definition cannot escape selection.

### Local source validation and PR verification

The migration exposed an existing failure on the unmodified base. Local
source validation includes its receipt UUID in every tool path. npm 11.19.1
redacts UUIDs in prefix output, so both Cloudflare tests lose the exact
working directory. Keep those tests and the actual npm command unchanged.

Extend Task 1 at the local execution boundary in
`scripts/ci/local-source.mjs`. Use the existing worker pattern for atomic
private temporary directories under the common repository's local scratch
root. Give each invocation its own lifetime, await the worker and remove
only its directory on success or failure. Preserve UUID evidence in the
worktree, exclusive file writes, the candidate identity check, authenticated
group collection, scratch grants and independent hosted verification.
Do not add configuration switches or tool-specific path transformations.

1. Reproduce the failure through the normal local command before the fix.
   Register focused permanent source directory tests in the local routing
   acceptance registry for isolation and failure handling. Exercise actual
   npm prefix resolution, simultaneous directory ownership, permissions,
   cleanup on both paths and propagation of the original failure.
2. Check naming, formatting, lint and the affected source plan. Require
   `yarn validate:local --run` to pass with every selected operation,
   including both Cloudflare consumers. Check the resulting plan, groups,
   receipt identity and file permissions. Recheck the workflow diff, the
   source and browser boundaries, and the upstream pins.
3. On the clean commit require the security audit, all sixteen routing
   dimensions, explicit local E2E selection and verification, and the
   delivery gate against fetched refs. Open one ready PR. Verify its
   current head, required checks, individual job annotations and logs for
   runtime substitution or deprecation. Keep unexecuted workflows and
   hardware coverage separate. Stop before integration or deployment.

Review confirmed that worker materialization already allocates private
task directories beneath the local parent. Only that parent's allocation
couples execution to durable evidence. The existing CLI reproducer and the
new local proofs cover complementary boundaries. Neither changes the
hosted trust model or broadens a worker's writable scope.

### Repository-wide artifact transfer contracts

The action allowlist authenticates reviewed references but cannot tell an
approved upload from an approved download in the wrong job. Extend the
offline workflow test and its local helpers in `.github/__tests__`. Keep
the same source operation, inventory, input declarations and permissions.
Cover each direct transfer in every workflow, including reusable workflows,
plus retained outputs without an in-workflow download. Keep cross-run API
authentication and material verification with their existing owners.

Define each artifact independently of the observed YAML. Derive a consumer's
exact name or matrix pattern from its producer. Match workflow, job, action
direction, dependencies, producing and consuming steps, conditions, paths,
archive options, visibility, compression, retention and missing-file policy.
Require explicit review of additional transfers and detect omissions, swaps,
duplicates, job and step error suppression and foreign sources. Keep optional
diagnostics distinct from required reports. Parse each workflow once and
use the same checker for real definitions and negative cases.

Reproduce the approved-action swap, ignored failure and incorrect destination
before implementing the contract. Include missing and duplicate transfers,
attempt and matrix drift, ordering, selection, unsafe inputs and retention
changes. Review the complete inventory against the upstream actions and
existing source, schedule and delivery consumers. Recheck affected source
execution, input routing, local routing acceptance, E2E selection, security
and delivery on the candidate. Verify all hosted jobs and annotations on the
updated PR. No trigger, permission, publication or deployment changes.

Review confirmed this extends the existing workflow test rather than adding
a runtime stage. Check the standalone CI Atlas and public website against
the four pinned examples and station descriptions. Change them only for an
observable difference in the depicted behavior. Preserve historical evidence
and versioned source links.

### End-to-end workflow contract review

Extend Task 1 from the reviewed transfer inventory at
`18a1549a575c53bd1e156d44196d5310b1290f29`. The CI owner maintains one
offline review in `.github/__tests__`. Its existing test operation already
owns directory discovery, YAML inputs and the immutable action inventory.
The missing contract connects invocations, authority, executable roles,
data bindings and consumers on both sides of each transfer. A syntactically
valid artifact step alone cannot establish any of those properties.

#### Boundaries and lifecycle

1. Read the workflow directory once per source operation and parse each
   definition once. Keep an independent declaration of required roles,
   not a serialized workflow snapshot. Reuse the deployment target registry
   and existing artifact families. A change in directory membership, an
   imported rule, a test or a workflow must invalidate the source operation.
   No download, network inspection, arbitrary shell evaluation, writable
   grant or additional job is needed by the review.
2. Resolve local calls against callable definitions. Bind the entry,
   caller, callee, selection, dependency, matrix, inputs, forwarded secrets
   and returned results. Require complete, unique coverage, including
   scheduled, post-merge and manual entry points. Reject unreviewed calls,
   disabled or redirected work and incomplete interfaces.
3. Check the authority at the workflow and job boundaries, including the
   permission ceiling across calls, checkout credentials, runtime choice,
   restricted publication environment and action roles. A reviewed commit
   alone cannot substitute for a different action. Preserve the read-only PR
   jobs, separate verifier, empty checkpoint permissions and credential-free
   builds. Keep the admission and cancellation checks with their owners.
4. Resolve producer and reader commands in their effective execution context.
   Bind output expressions, job and step environment, matrix identity and
   effective run directory, including overrides. Check the actual verification
   program and its required inputs, then the upload, direct producer dependency,
   same-attempt download, aggregation and final read or deployment. Distinguish
   diagnostic retention from mandatory reports and later authenticated history.
5. Match only reviewed equivalent representations. Treat explicit safe action
   defaults, a literal blocking failure policy and a single optional condition
   wrapper consistently. Preserve literal strings, quoted argument boundaries,
   selectors, meaningful command order and expressions. Reject unknown inputs
   and ambiguous behavior. Display names may change unless another program
   reads that name as a protocol field. Do not execute workflow text.
6. Keep candidate acceptance with the runtime owners. Check the complete
   chain through stored evidence and the original producer, including the
   zero-worker path. Static review cannot attest live GitHub state or replace
   execution. Keep local run isolation independent of durable receipt IDs.

Implementation is limited to this plan, the workflow review and its direct
owner tests where an old assertion duplicates a syntax or label constraint.
Keep all existing verification obligations. Preserve the workflows, tools,
runtime, history format and job topology. Inspect the four CI Atlas traces
and station descriptions and update their public explanation and tests only
if the depicted execution changes. No main update, release or deployment.

#### Verification matrix

| Contract                   | Accepted behavior                                                                                                                                             | Failure and regression evidence                                                                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery and invalidation | Both YAML extensions, one parse per file, shared inventory and fresh checks per candidate                                                                     | Added, removed or renamed files, stale rule inputs, missing and undeclared transfers, duplicate identities                                                                                           |
| Local calls                | Daily and weekly cadence, selected source and browser tasks, profile expansion, main integration and registered manual targets                                | Missing, duplicate, disabled and redirected calls, non-callable target, wrong cadence, inputs, outputs, dependencies, secrets or matrix                                                              |
| Authority                  | Reviewed read grants, empty checkpoint, explicit non-persisting checkout, protected publish and scoped credentials                                            | Extra grants at either level, write escalation, credential persistence or exposure, changed environment, unreviewed overrides                                                                        |
| External actions           | Immutable Node 24 pins in the expected roles, setup before use, one deployment of the selected output                                                         | Old, mutable, unknown or substituted pins, removed or duplicated roles, skipped setup and changed checkout source                                                                                    |
| Producer                   | Required commands, suites, source stamp and output directories before upload                                                                                  | Renamed display label still works, unrelated command under an unchanged label fails, missing profile execution, wrong order or suppressed errors                                                     |
| Dispatch                   | Plan outputs reach the correct matrix, worker, verifier, schedule, profile, application and result identities                                                 | Changed output source, constant worker or shard, missing result, environment shadowing, wrong default or step directory                                                                              |
| Transfer and consumption   | Required ZIP and nested files, named and merged selection, exact attempts, final report directory, CLI-relative deployment target                             | Mutate every direct transfer, reject direction, path, source, order, merge, retention, missing-file, visibility, compression and verification drift. Reject a changed reader with a correct download |
| Equivalence                | Explicit documented defaults, labels, harmless steps, equivalent conditions and safe directory spelling                                                       | Reject ambiguous wrappers, unknown inputs, weakened options, different literals, changed commands and mismatched destinations                                                                        |
| Trust and isolation        | Real npm prefix, private concurrent local paths, cleanup, exact identity, original evidence, no-worker and multi-worker collection                            | Missing, stale, altered, forked, cancelled, rerun or incomplete evidence, failed worker, changed attempt or absent producer                                                                          |
| Delivery                   | Naming, affected lint and focused tests, source plan and execution, security audit, routing evidence, explicit E2E selection, clean delivery proof, PR checks | Stop on failed gates, stale refs or mismatched head. Separate live jobs and replay from unexecuted schedules, hardware and publication                                                               |

#### Sequence and completion

First prove the uncovered failures in permanent tests against the unchanged
checker. Use the same review entry point for the repository and isolated
mutations. Separate policy data from checking mechanics and share normalized
values between the direct owners. Keep test names stable and discoverable.
Review the full diff and each direct handoff on the final candidate, including
previously passing behavior. Recheck the worktree and remote base, verify
the exact local operation keys and evidence, then push only the existing PR
branch. Confirm the remote head, every job, annotations, runtime warnings,
artifact integrity and fresh or authenticated reused outcomes. Leave the
plan open for review. Report unavailable live coverage explicitly.

#### Design review

The existing YAML reader and test graph already support the added helpers.
The deployment registry supplies application identity. The transfer inventory
supplies artifact identity and role-specific storage policy. The caller must
supply intent independently of the called definition. A programmatically
consumed job or publication name remains significant even when other labels
are free to change. A successful download cannot prove which directory a
later command reads. The matrix therefore includes both upstream changes
and unchanged transfers with altered consumers, plus equivalent rewrites.
Only the offline contract changes. No new authority or runner step is needed.

### Closure review - executable obligations and equivalence

Continue Task 1 from `97e425d9e083bc23fd9e2f6602413285b53e1ba1`. The
previous tests could accept an unchanged transfer after a required check
was disabled. A marker in a command, an unchanged job ID or the presence
of an environment map does not establish that the consumer can use the
result. Some test transformations also assumed a particular spelling of
their input. This iteration supersedes that acceptance method.

The CI owner will change only this plan, the existing offline review under
`.github/__tests__` and direct workflow assertions under `scripts/__tests__`.
Review the entire PR against its base, all YAML definitions, the reviewed
action manifests, the actual readers of selected results, and the existing
source, local, scheduling, browser and delivery contracts. Keep runner code,
grants, workflows, dependency versions, release paths and the public CI
Atlas unchanged. No additional CI operation, new dependency or live dispatch.

#### Implementation and acceptance matrix

Use one parsed inventory per review. Associate semantic roles with ordered
requirements and verify the effective inputs at execution. Share command,
condition and environment semantics across the readers. Only constrain
display text when a program looks it up. Preserve the independent runtime
decision and its authenticated history. Keep policy declarations independent
of the candidate. An unreviewed role or executable requires explicit review.

| Owner and boundary    | Positive evidence                                                                                                                                                    | Permanent rejection evidence                                                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry and dispatch    | Daily and weekly triggers, exact callable interfaces, manual choices, approved concurrency and parallel limits                                                       | Cadence drift, lost options, missing limits, wrong cancellation, missing or redirected local calls                                                         |
| GitHub protocol       | Active queued PR identities, successful publication, main checkpoint and weekly coverage names used by their readers                                                 | Renamed or ambiguous lookup identities, wrong step name, invalid matrix identity                                                                           |
| Main completion       | Admission, nonempty selection, expected skipped and successful integration on their distinct paths                                                                   | Disabled guard, missing or substituted inputs, missing outcome comparison and reordered checks                                                             |
| Authority and history | Job and step grants, scoped credentials, repository and source at both main lookup and guidance restore                                                              | Misplaced token, entire sensitive context, missing or redirected restore repository, wrong environment and changed source                                  |
| Release               | Immutable install, audit, lint and contract tests precede build, static verification, upload, authenticated restore, publish and smoke verification                  | Removed, conditional or reordered gates, changed public marker request, HTTP check, source identity or result consumer                                     |
| Runtime selection     | Actual Design bundle and native client gates, BIM hardware and production preview with separate reports, exact profile selection                                     | Silenced admission, disabled tests, wrong build or rendering mode, wrong report path and successful invalid-input exit                                     |
| Equivalent inputs     | Wrapper and safe whitespace, independent admission clauses, numeric and boolean action values, inert labels and unused step IDs                                      | Changed literals, ambiguous expressions, new selectors, broken program bindings and duplicate IDs. Run positive transformations again on equivalent input  |
| Whole inventory       | Exercise all direct actions, calls and required programs through the same policy. Recheck isolation, local receipt lifetime, tool prefix and the four Atlas examples | Delete or disable obligations independently. Reject skipped work, wrong role, failed upstream, foreign or incomplete proof, wrong attempt and stale inputs |

#### Review sequence and stop condition

1. Verify the reviewed failures against the existing tests. Add permanent
   regression cases first and observe failures on the unchanged policy.
   Exercise the real definitions and equivalent inputs through the same
   assertions. Keep tests deterministic and offline.
2. Review the complete set of role declarations and executable handoffs.
   Cross-check with independent one-change fixtures, including changes the
   old assertions accepted and innocuous changes they rejected. Review
   both original and new behavior on the final source. Do not evaluate
   arbitrary workflow text to decide whether a command is safe.
3. Require scoped naming, lint, formatting and tests, the affected source
   plan with exact inputs, routing acceptance when selected, security audit,
   local E2E selection and verified delivery. Update only the existing PR.
   Recheck its head, required checks, logs, archived members and original
   proof for every reused outcome. Do not merge or deploy.
4. Stop when all rows have evidence, no reproducible in-scope regression
   remains and the current hosted run succeeds. Report live and simulated
   coverage separately. Leave the plan open for owner review.

#### Feasibility review

The existing inventory, artifact declarations, role checker and direct
consumer tests own these checks. They already have the parsed definitions
and resolved directory set. No privileged verifier or new runtime behavior
is necessary. The principal risk is substituting a second copy of the YAML
for an independent specification. Use role requirements and shared semantic
comparisons, test legitimate alternate forms and preserve significant quoted
values, program structure and step boundaries. Keep coverage of readable
protocol names distinct from cosmetic labels. Existing local and hosted
receipt checks remain independent of this offline policy.

## Closeout

Completed: 2026-12-22
Reviewed source: 6998143d463992f6135450bebbeac9e5a7e2a937
Outcome: PR #486 migrated 30 uploads and 12 downloads across eight workflows to
reviewed Node 24 action commits. The 16-workflow inventory covers all 89 action
uses. Local execution directories are private and independent of receipt IDs.
Decision: Keep the existing job topology, permissions and independent evidence
verification. Require review of new executable roles and preserve equivalent
representations that leave the contract intact.
Exit criteria: All 113 focused tests, 68 local source operations and 443 routing
cases passed. The selected browser discovery, naming, lint and delivery checks
passed. CI run 51079016300 passed all three jobs without Node 20 warnings.
Its 40 original and 28 authenticated prior results reproduced the complete
receipt. All five archives passed integrity checks. The dependency audit
reported an indirect parse5 advisory and no direct finding. Scheduled, GPU
and production delivery contracts were checked offline. No deployment ran.
