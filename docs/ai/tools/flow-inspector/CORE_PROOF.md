# Flow Inspector Core Proof

The current-file task workflow is defined by [Flow Document Contract](FLOW_DOCUMENT.md)
and its public schema. The contracts below remain authoritative for the existing
static/proof tooling. They do not require history, proof admission or a test
runner for an ordinary public flow document. The one-time transition and current
producer mode are documented in the [authoring guide](../../../../tools/flow-inspector/flow-files/README.md).

## Scope

Phase 3 is implemented on 2026-09-07, extending its completed first checkpoint.
It verifies two real Factory flows in this repository and exposes their concrete
steps on a local board. It does not complete the full Control Plane roadmap.
Static schema version 2 and the static workspace remain read-only.

The supported flows are deferred transaction publication and immediate delivery
followed by cancellation. Both reuse the existing transaction Inspector's
`record-reversible-journal`, `finalize-transaction-state`, and
`settle-local-shared-projection` steps. Their semantics remain owned by
[Factory](../../framework/packages/factory.md) and the
[transaction contract](../../framework/plans/completed/transaction-atomicity-and-rollback-plan.md).
The tool never reimplements Factory, changes its runtime, or becomes its dependency.
The cancellation case explicitly selects `batchPublications: false` so its
forward publication crosses the existing Factory handoff before cancellation.

## Admission

### App flow correction contract

App feature and cross-owner integration flows are intended development targets.
The package-only execution restriction below is a known implementation defect
being corrected under
`docs/ai/apps/asyra-design/plans/completed/ai-execution-flow-plan.md`, Task 0; App runtime
verification is not complete until its source and execution gates pass.

A product proof manifest may declare its canonical repository-relative
`manifestPath`. Admission retains that path, and explicit loading must match the
declared location. Historical Factory manifests without this field retain their
original manifest identity. Selecting another product cannot silently select
Factory. Manifest, architecture, spec, test and configuration identities stay
bound to their owning proof.

Negative transformations select an exact runtime file within a selected step's
implementation boundary. They cannot change a verification-role file, test,
undeclared runtime or escaped path. Contract admission checks the declared
boundary; source admission must additionally establish real captured runtime
membership before execution. Existing Factory demonstrations remain ordinary
instances of this rule, with unchanged required failing obligations.

The source owner must resolve actual workspace identity and inputs for App and
integration targets; a public package entry or a `packages/*` path cannot be a
universal feature requirement. This correction does not relax source identity,
containment, case completeness or retained-evidence checks.

Mappings for workspace features declare `workspaceSources`: an array of unique
workspace `name`, workspace-relative runtime `inputs`, and nullable source
`entry`. Inputs are exact source paths or directory `/**` patterns; the entry,
when present, must belong to those inputs. Source ownership resolves the actual
workspace path from root-declared manifests. Selected owners and their declared
runtime workspace dependencies form the capture closure; undeclared dependency
source overrides use their existing `src/**` source convention. Extra declared
owners outside that closure are rejected. A private App needs no public export
or package entry. This explicit source declaration binds runtime scope format 2;
retained format 1 evidence is not reinterpreted as workspace evidence.

### Existing proof obligations

The product-owned proof manifest names each flow's goal, its ordered selected
steps, the existing architecture source, the formal test file, and exact required
case names. The manifest is an explicit test mapping, not another architecture.
The selected slice must resolve every step and its owner, artifacts, routes,
conditions, bypasses, failure owner, and implementation boundary. External inputs
to the slice must be declared. Unknown steps, missing producers, contradictory
ownership, duplicate cases, empty requirements, and broken routes reject admission.
Preflight establishes structural readiness only, not behavioral correctness.

Mapping format 2 declares every incoming artifact route of the selected steps.
Each handoff identifies its architecture route, a `required` or `bypassed`
decision, and the same flow's behavioral cases that prove the decision. A bypass
also needs an explicit reason and a consumer with a declared bypass contract.
Unknown decisions, missing routes, inconsistent artifact producers/consumers,
duplicate routes, and unproved assumptions reject admission. Route predicates
remain architecture-owned; the tool does not interpret natural language as code
or claim to prove arbitrary plan feasibility. The selected commit flow requires
validation; direct rollback bypasses commit validation with its outcome case.

The admitted contract identifies the mapping and architecture by separate content
digests. It retains resolved route predicates and their case references, so
consumers do not reconstruct handoffs. The product-owned manifest also registers
the baseline and negative scenarios, exact expected failing case ids, and isolated
runtime transformations. Transformations may affect only the declared Factory
runtime source, never assertions or test discovery. All required case identities,
owners, goals, routes, scenarios, and source boundaries stay fixed during the
Phase 3 mapping-review action.

Each flow has three independent obligations: mutation-time journal isolation,
commit or inverse-replay outcome, and publication timing/compensation. Formal
Factory tests exercise its real public API and channel, observing outputs and
replay boundaries. Test configuration may change runtime code only for the
explicit negative demonstration; it must never change the assertions.

## Source and Evidence

New contract admission also publishes a detached `runtimeScope` format 1.
Its steps are the union selected by all mapped flows, retained once in the
architecture's step order, with each step's owner package and exact implementation
boundary. A separate digest binds this authority. Mapping format 2, Inspector
schema 2 and the existing mapping/architecture contract digest retain their
original meanings. This descriptor does not grant every selected package to
every task: a task still requires one retained step's primary package and exact
boundary. Historical records cannot acquire non-Factory permission merely by
re-admitting their saved definitions with newer code. Source capture owns public
package admission and dependency closure; contract admission does not read them.

Every attempt copies the declared Factory, Reactive Events, Utils, and Persistence source
closure plus test mapping, architecture, runner configuration, and package/lock
metadata into a task-owned snapshot under `tmp/flow-inspector/`. Symlinked inputs
are rejected. Vitest resolves those package imports to that snapshot's source;
undeclared project dependencies fail instead of using installed workspace output.
Installed third-party dependencies are reused; their lockfile and runner version
are recorded. This is a trusted local-development proof, not a sandbox for hostile
code or a verification of the entire dependency installation.

Evidence identifies the attempt, actor, scenario, selected flows, Git HEAD,
captured source digest, contract digest, runner version, and start/finish times.
The digest identifies the exact copied inputs, including uncommitted content;
Git HEAD alone is never presented as the tested source. Results describe that
snapshot, not deployment status or a continuously current working tree.

The source snapshot writes an immutable `source-manifest.json` containing each
copied path, size, and digest. Evidence also carries mapping, architecture,
runner-configuration, and lockfile digests. The runner records its Node version,
platform, architecture, and Vitest version; no environment secrets are copied.
The report artifact receives a content digest. Missing or mismatched provenance
cannot grant conformance. Reads and UI refreshes consume admitted records and
do not recapture source or revalidate the accumulated history inventory.

One invocation runs the required cases together. Results require exactly one
recognized observation per expected case, successful runner exit, and no suite
or runner error. Missing, duplicate, skipped, pending, malformed, unexpected,
and failed observations cannot pass. A successful wrapper is not evidence of
successful assertions. Infrastructure failures remain distinguishable from a
failed product obligation; the tool reports an observed failing obligation and
its contract owner, not an inferred universal root cause.

The negative scenario changes the built-in inverse's restoration value in the
isolated Factory source. The ordinary commit flow must still pass, while the
retained cancellation flow must fail its inverse/compensation obligations.
A subsequent baseline run must pass unchanged assertions. Negative proof is
successful only when those precise outcomes are observed, not on any error.

Phase 3 retains five applicable negative scenarios against these same assertions:
omitted inverse replay fails `cancel.outcome`; corrupt inverse handoff fails
`cancel.outcome` and `cancel.delivery`; premature immediate delivery fails
`deferred.delivery`; taking commit instead of rollback fails `cancel.outcome`
and `cancel.delivery`; omitted compensation fails `cancel.delivery`. Each runs
both flows, requires the exact failure set with no evidence/infrastructure error,
and preserves the unaffected obligations. The proof ends with a baseline on the
same captured input digest. Scenario names and expected failures are owned by the
manifest; runner, CLI, and board consume that registration.

## Controlled Actions and Retention

A local service may select a canonical product proof `manifestPath`; the CLI
exposes this as `--manifest <repository-relative-path>` before its command.
Fresh candidate reads and restart use that same product identity. An explicit
store belonging to another product is rejected; implicit product stores are
isolated by manifest identity. With `--url`, selection belongs to the running
service and cannot also be supplied by the client. An absent selection keeps
the existing Factory entry point. Retained workspace runtime authority format 2
remains versioned and bound to its source; unknown versions remain errors.

Registered verification, negative demonstrations, cancellation, mapping-diff
preparation, and explicit mapping acceptance/rejection are supported. CLI and HTTP
use the same action service and verifier. Unknown
actions, flows, scenarios, malformed bodies, and unauthorized requests are rejected
before creating a run or child process. The local server binds only to loopback,
checks Host and Origin, and requires a per-start capability for mutations.
It has no arbitrary command, path, upload, or external delivery endpoint.

The first opening of a new local store imports the trusted repository mapping as
its explicit initial baseline. Thereafter, verification requires the working
mapping and architecture to equal the accepted contract. Preparing a diff reads
only the registered mapping path and admits its candidate against the architecture.
Phase 3 permits test-name changes for existing obligation ids only. Deleting,
moving, adding, or changing an obligation, owner, route, goal, scenario, or source
boundary requires later contract-evolution work and is rejected here.

A review records its base revision, candidate digest, exact before/after mapping,
actor, and decision reason. Accept checks permission, the current base revision,
the exact candidate still on disk, and absence of an active runner. It atomically
persists the accepted mapping and decision together, then invalidates current
evidence projections. Reject preserves the accepted mapping. Neither action edits
the user's source or test file. Repeating the same decision is idempotent; a
conflicting or stale acceptance has no effect. A restart preserves accepted
mapping and pending/final decisions; incomplete temporary writes cannot accept a
candidate. This is local explicit review, not protected-main policy or a security
boundary against code running with the user's OS authority.

The service admits one run at a time. Every run has a bounded deadline and output
size. Cancellation and shutdown terminate the owned process group and await
settlement before another run starts. Timeouts, signals, spawn failures, and
missing reports are non-passing results. A denied process-group cleanup signal is
not a spawn failure. EPERM is treated as an already-settled group only when a
bounded independent process-table observation proves that the owned group has no
members. A transient exiting member must actually disappear within the existing
250 ms cleanup grace; its state alone is not settlement.
A surviving group or unavailable/malformed observation remains a non-passing
cleanup error; cancellation and timeout retain their original reasons. The actual
child exit code is never replaced with success. Child environments omit ambient secrets;
the runner leader terminates its group if its service owner abruptly dies.
Trusted tests still execute with the user's OS authority. Source-writing agents,
network containment, token budgets, tickets, and PR mutation are unsupported.

New format-2 attempt records bind their request, mapping revision, contract,
source and runner provenance. Format-1 historical records remain readable with
their original values; they do not acquire the new provenance guarantees.
An attempt record contains its state and audit events in one atomically replaced
JSON file. A final record is immutable. Interrupted records are marked interrupted
when the store is reopened after obtaining exclusive ownership; restart cannot
turn them green. Late completion cannot overwrite another attempt. Persisted
records are validated when admitted from disk, not recomputed on every board read.
Versioned passes require a successful runner exit with no interruption, and
current-contract evidence must match its mapping and architecture versions.
Raw reports and the captured source are local
artifacts, never committed test results. Only explicit local cleanup removes them.

## Board

The existing workspace canvas is the board. Preserve its catalog, architecture
cards, routes, positions, zoom, lane filters, selection, and detail panel. Do not
replace it with a separate dashboard or duplicate cards for each test flow.
The control-plane server composes verification into that same workspace;
direct-open static entries remain read-only and independent of the server.

Supported cards expose a context menu and verification badges; the existing
detail panel shows linked flow goals, required cases, results, and actions.
The adapter projects only the selected flow's assessed cases onto matching
architecture steps. Other steps and other targets remain unverified. Selecting a
different flow, attempt, card, or target must not leak evidence across identities.
If the loaded canvas's selected step contracts differ from the admitted
verification steps, clear successful badges and disable launch until the
workspace is regenerated and reloaded.
Cards launch the related flow's verification and show its outcome and failures.
The all-flow button runs the complete supported set of two flows. A negative run
is prominently labeled and never counted as current successful evidence.
A newly selected failed attempt selects the first failing flow when the current
flow has no failures. It requests the viewer to fit that flow's failed cards
with padding through the existing bounded zoom owner. This happens once per
changed result; unchanged polling or refresh does not override subsequent manual
pan or zoom. Success and unknown evidence do not move the viewport.
Subsequent manual flow selection remains respected.
Confirmed failed cards are highlighted without changing their geometry. A
run-level failure alert remains visible independently of the selected card,
flow, or collapsed verification controls, with named actions to locate each
failed owner step. Recovery clears the alert and failed highlights.

Progress means observed verification progress, not task completion or deployment.
Untested steps remain unknown. Source identity and attempt history stay visible;
changing selection does not mutate or reinterpret evidence. Historical evidence
with a different contract digest stays in its original artifacts and cannot mark
the current cards as passed. A pending run can be
cancelled. A failed run can be followed by a baseline verification from the board.
The linked flow selector identifies potential cross-flow impact; failed assertions
identify confirmed violations. This proof protects only its declared obligations.

The scenario selector exposes all registered demonstrations. A collapsed mapping
review section prepares the current diff, selects retained reviews, and accepts
or rejects with an explicit reason through the action service. The source section
shows mapping revision and version, architecture/configuration versions, runner
environment, and named report/source-manifest links. These links open in a new
tab and verify the artifact digest before serving only that attempt's registered
file. No arbitrary filesystem URL is accepted. Work completion and delivery
remain explicitly untracked/not assessed; a verification pass cannot set them.

CLI commands may attach to a running loopback service with `--url`, sharing the
same requests and evidence instead of opening a competing store. An optional
UUID `requestId` makes a verification retry return its original attempt; conflicting
reuse is rejected, and caller-owned arrays are detached before asynchronous work.

The server URL is owned by `FLOW_PROOF_URL`, shared by the server and browser tests.
Copy `tools/flow-inspector/.env.example` to the ignored local
`tools/flow-inspector/.env`, then load it with Node's `--env-file` option when
running the CLI or browser regressions. Keep local values; never commit `.env`.
The optional browser channel selects an already installed browser for headless
regressions and does not change the proof runtime or provider configuration.
The server serves the existing committed workspace assets from an explicit
allowlist and loads the proof adapter only in its target documents. `/` serves
Overview; `/<catalog-slug>` serves the selected Inspector with the same workspace
shell and a server-supplied asset base and explicit path-routing marker. The
catalog route table is prepared once per server lifetime. Known trailing-slash
routes redirect to the canonical path. Unknown single-segment public pages return
HTTP 404 and the explicit workspace route error, never a default selected flow.
API and source/resource namespaces retain their existing request restrictions.
Legacy workspace hash links load the same shell and are canonicalized by the
workspace, since URL fragments are not sent to the server. It
preserves catalog-declared local source and documentation links as plain-text
read-only resources (including declared TypeScript test sources), without exposing
arbitrary repository files. Catalog-declared standalone HTML paths redirect to
the exact corresponding short workspace route. Document and source links open in a
new tab, so their restrictive frame policy does not replace or block the canvas. The adapter
uses the existing tool's theme; it does not own canvas geometry or rendering.
It observes completed graph DOM replacement to bind current cards, then updates
only evidence badges and its detail controls. Polling never rebuilds the graph
or its bindings, resets the viewport, or captures source. Target replacement
disconnects observers and cancels pending reads and timers. Idle views do not poll.
Source capture and test execution occur once per admitted action. No computation
cache or workspace watcher is added.

## Cases and Completion

- Baseline: both real flows and all six obligations pass.
- Negative: all five registered scenarios fail their exact declared obligations
  with no infrastructure errors; unaffected cases pass and a baseline recovers.
- Preflight: missing input producers, invalid owners/routes, unknown steps,
  duplicate/empty requirements, and missing case mappings reject admission.
  Every incoming conditional handoff requires a case-backed decision; bypasses
  need an explicit reason and unresolved routes cannot silently disappear.
- Evidence: zero-match, missing, duplicate, skipped, runner error, malformed
  report, mismatched provenance/environment, and successful wrappers or report
  summaries around failing cases reject completion. Persisted evidence cannot
  shrink the required inventory or conceal an unsuccessful execution.
- Actions: denial has no execution side effect; one request starts one runner;
  duplicate admission, timeout, cancellation, restart, and late completion are safe.
- Mapping: prepare has no acceptance side effect; explicit acceptance binds the
  exact base and candidate, rejection retains the accepted contract, stale review
  and obligation weakening are refused, and decisions survive interrupted writes.
- Retention: request retries reuse their original attempt across restart; repeated
  reads perform zero source/history reads, inventory recomputations, or history
  sorts. Named artifact routes verify the retained file's fingerprint.
- Browser: original canvas geometry, routes, controls and selection are retained;
  baseline, negative failure details, recovery, mapping acceptance/rejection,
  retained attempt identity, unsupported
  targets, and narrow layouts pass a permanent test and screenshot review.
  Verification updates cause zero graph replacements or binding reconstruction.
  Hosted root/short routes, legacy hash conversion, reload, back/forward, and
  explicit unknown-route errors preserve target identities and source links.
- CI runs the focused tests, baseline gate, and all five negative proofs as failing
  commands inside `validate`; existing static compatibility checks remain green.
- The PR's checks pass and the README provides reproducible local commands.

Remote required-check policy is a repository setting, not implied by this code.
The merged Phase 3 completion claim does not include general mapping evolution,
protected accepted-base policy, remote CI ingestion, or team sharing. The active
Phase 4 extension below has its own completion boundary.

## Phase 4 Activation - Operational Contract

Phase 4 is active work, not a completion claim. Its support boundary remains the
same two Factory flows and six obligations on Node.js 24, Vitest, and GitHub
Actions. No arbitrary repository coverage, source-writing agent, token budgets,
ticket synchronization, account system, or hosted tenancy is implied.

### Contract evolution

An accepted version is immutable. A draft comparison identifies rename, move,
content change, split, merge, deletion, missing selector, and unknown evidence.
Matching is deterministic by stable obligation identity and explicit successor
relations; ambiguous observations stay unresolved. No confidence score grants
permission. Rename/move preserve obligation identity; changed contract content
requires review and fresh proof. Splits and merges list exact predecessor and
successor ids and never erase history. Deletion without explicit retirement is
blocked. Retirement requires a separate capability, exact base/candidate
identity, a nonempty reason, and explicit removed obligation ids. Retired
versions remain readable; they cease current regression support only after the
recorded decision. A missing selector or unknown evidence cannot be accepted as
verified. Completed work and supported regression coverage are separate facts.

The version owner produces the immutable comparison and accepted history once
per action. API/CLI/board consume it without rescanning source on reads. Review
binds all evidence observations and successor/retirement inputs, not only the
candidate mapping digest. Changes invalidate prior conformance; no equivalence
shortcut preserves a green result after contract changes.

### Version verification references

A version may retain `verificationSource: {attemptId, repository, head,
sourceDigest, configurationDigest, descriptor}`. The descriptor is the source
owner's admitted `verificationSource`; the surrounding tuple binds the trusted
service attempt, repository, captured HEAD, full snapshot and actual execution
configuration. This reference contains no client-selected filesystem path. Only
that service and repository may resolve the attempt's retained artifacts.

The version owner consumes a service-admitted reference. Its structural and
contract checks do not make caller-supplied content authoritative: the service
must have completed source admission and execution-configuration binding before
passing the reference. The descriptor's contract/mapping/architecture identities
and five role paths must agree with the version's admitted contract; every
selector must match the descriptor's captured test path and byte digest. The
version owner neither rehashes manifests nor reads bytes. The reference is copied
into immutable candidate/accepted history and participates in the existing
candidate and exact-base fingerprints. On reload, the reference remains a
historical fact; replay requires fresh source-owner admission of the retained
artifacts through the same trusted repository boundary.

Verification-content changes must be visible in the comparison even when test
selectors are unchanged. Changes to the descriptor digest or actual execution
configuration use the existing `content-change` observation with
`subject: 'verification-source'` and the affected flow identities. A different
attempt or full snapshot reference with identical verification bytes changes
review identity without falsely claiming a behavior-content change. Acceptance
still requires the existing explicit reason, exact base/candidate, capability
and retirement authority; retaining a reference proves neither target integration
nor acceptance eligibility.

A candidate cannot silently remove a reference from a version that already has
one: acceptance is blocked, while an explicit rejection may retain its audit.
Malformed present references reject validation. Historical versions without the
field keep their existing standalone semantics and receive no new source
verification authority. Acquiring that authority requires an explicit reviewed
version with a valid reference; loading an old history or finding matching files
in the checkout never adds it. New authoritative target assessment and later
integration acceptance always require the retained verification-byte authority,
independently of whether older standalone version operations remain readable.

For new source-aware candidate proofs, version preparation uses that attempt's
retained admitted contract and verification descriptor. Its selector byte identity
comes from the admitted test-role entry; observed selectors still come from the
registered retained runner report. Do not reload mutable checkout metadata to
choose the candidate contract or verifier. Before the first reference handoff for
an attempt in this service lifetime, the source owner verifies its retained
ordinary bytes. The service retains the exact version-reference tuple privately
for reuse with the same immutable source admission, and clears it on close or
identity failure. This introduces no persistent verified flag.

On startup, references already retained in versions or reviews are resolved only
within this service's repository and fixed attempt directory. Match their full
repository/attempt/HEAD/source/configuration/descriptor tuple to the current
source admission and check each referenced attempt's bytes once. Missing or changed
source-tree bytes leave that reference unavailable for new handoffs while its
historical version remains readable. Existing missing or corrupt source-manifest
admission still rejects startup under the source-admission contract. Every new
reference handoff, later target resolver and producer must consult this service
availability, not merely the presence of a saved reference. Later composition
still verifies the bytes it uses.

A repeated preparation may reuse the immutable candidate from that same attempt,
but the version owner must compare it against the current exact history base and
requested relations. Return an existing review only when that full review identity
matches; a changed accepted base produces a new exact-base review or an explicit
availability error. A previously accepted or rejected review may remain readable
as historical replay; it cannot silently stand in for a new-base review or claim
current source availability. Replay and ordinary reads do not reread verifier bytes
or the report. Historical proofs without source-contract authority preserve their
existing standalone preparation behavior without adding a verification reference.
This service handoff does not change explicit version acceptance or target-baseline
acceptance requirements.

### Accepted-base CI

The repository's Flow Inspector validation job runs the control-plane tests,
`prove`, and `candidate`. These check the candidate's complete registered
behavior and negative scenarios; they do not authorize a new accepted baseline
or emit protected-delivery evidence. Accepted-base admission remains a separate
operation. Its `ci-trial` command requires the independently selected accepted
policy to match, so it is not a general candidate self-test for changes to that
policy. Integration tests use an isolated committed Git fixture to exercise
accepted-base recovery without trusting the contributor checkout as its base.

The aggregate must evaluate every obligation in the declared supported set,
including previously completed flows. Candidate removal or gate weakening is
compared with an independently selected accepted base. The candidate cannot
choose its own base, authorizations, verifier, assertions, or runner policy.
CI ingestion checks raw case discovery and outcomes, artifact fingerprints,
repository, base, candidate and actual integration revision, run/attempt identity,
source inventory, contract/configuration versions, and runner environment.
Provider success alone is never behavioral evidence. Duplicate deliveries reuse
one record; conflicting or older deliveries cannot replace newer truth.
Zero-match, skipped, missing, malformed, cancelled, timed-out and unknown results
all prevent acceptance. A failing assertion remains a confirmed violation even
when provenance errors also block delivery.

`ci-trial` reports current captured-source behavioral proof: its exit status is
successful only for a completed attempt with passing candidate evidence. It also
prints the accepted-base CI assessment, which may remain unknown/blocked when
contracts or verifier inputs differ. A successful trial neither accepts that
baseline nor authorizes delivery. Protected `ci` and `ci-demo` continue to use the
accepted-base delivery decision, including every provenance and protection check.

A protected GitHub check requires live verification of the effective rules,
required check identity, strict/up-to-date integration policy and executed
revision. A workflow file or locally green aggregate is insufficient. Missing
external protection must remain an explicit delivery blocker. Repository setting
changes require separately authorized administration; no app deployment setting
belongs to this phase.

### Shared operations and viewing

The existing action service remains the single admission and state owner for
board, API, CLI and CI. Cards keep test/CI execution, progress, errors, named
artifacts and retry in the existing canvas/detail surface. A manager projection
shows goals, supported capability, remaining concrete obligations, blockers and
potential versus confirmed downstream impact. Shared read-only snapshots bind
baseline identity and observation time, retain verification provenance, and
separate work completion, execution, verification and delivery. A developer's
mutable working tree never silently becomes a delivered team baseline.

### Phase 4 cases and bounded DoD

Permanent tests cover all eight drift classes; exact-base authorized acceptance,
retirement, retained history, stale/conflicting decisions and invalidation;
accepted-base removal and policy weakening; raw failing cases behind green
provider summaries; wrong/missing source and integration identities; aggregate
coverage, replay ordering, crash/retry semantics and repeated-read work counts.
Integration and browser tests prove common action results and preserve canvas
geometry/navigation/zoom. The reproducible trial includes baseline success,
intentional runtime violation, CI rejection and correction. Closeout requires
these gates, static compatibility, lint/naming/build, browser screenshot review,
and all checks on the PR's latest HEAD. An unverified required-check policy
blocks full Phase 4 completion and must not be relabeled DONE.

## Phase 5 Local Activation - 2026-09-08

The user separately activated [local isolated agent execution](AGENT_EXECUTION.md)
while retaining all deferred Phase 4 enforcement requirements. Earlier statements
that Phase 4 closeout did not activate Phase 5 remain historical facts. This new
decision grants no merge, publication, protection or Phase 6 authority.

## Bounded GitHub Review Activation - 2026-09-09

[PR Review](PR_REVIEW.md) independently activates one local owner, one configured
GitHub repository and one candidate review. The trusted delivery adapter uses
explicit preview confirmation; external observations do not admit CI evidence,
accept a local baseline or alter any of the six obligations. Earlier phase
exclusions above describe their original activation, not this later grant.

## Final workflow aggregation

The existing `validate` GitHub check is the single aggregate result for selected CI scopes
and applicable Flow Inspector evidence. It waits for scope classification,
the `shared-validation` producer, Framework, Design, Sim, Website, development
tools, Framework release readiness, selected production artifacts, and the reusable Design E2E workflow. It runs after failures
or skips and consumes completed job results; it does not analyze runtime source
or execute a second test suite. An app-only change runs that app's tests/build
and downstream consumers reached through declared workspace dependencies. A
Framework runtime change also selects dependent apps, including Asyra FieldScope and
Starter App. Test-only and Markdown changes do not propagate to those consumers.
Root manifest fields and base/candidate lock resolution closures select their
actual consumers; CI scripts and workflow metadata select contracts. Global
compiler/toolchain changes and explicit full validation select every workspace.
Unknown paths fail scope classification and cannot produce a passing total.

Before publishing scope evidence, the scope job runs
`tools/flow-inspector/control-plane/current-flows.cjs --collect` on the checked-out
integration revision. The collector reports its result through the scope job
so other selected tests can still run when evidence is stale. The final
`validate` check normally requires an explicit success even when the Inspector tool's
own tests and the representative Design cases pass. An invalid checkout or
unreadable project fails collection. Running the command without `--collect`
exits nonzero on blockers. It never executes commands from a flow.

Each tracked project directory is admitted and evaluated once. Generated App
templates and authoring examples are excluded. Changes to a flow, its project
config, a declared specification, implementation boundary, action input or
portable test file/config select the flow and its downstream consumers. Paths
are relative to the configured project root or the repository for unconfigured
flows. A selected flow must satisfy its current required tasks, dependencies
and integration. Missing tracked references also block acceptance. Unselected
flows receive no CI acceptance.

Daily runs also select flows whose document or declared inputs belong to a
workspace in the daily CI matrix. Weekly, full and release runs select all
tracked projects, even with an empty change set. The schedule alone does
not invalidate a current observation. Actual input changes still require
fresh evidence in every mode.

An empty design with no observations, progress, warnings or declared source
in either revision is listed as planned while it has no changed mapped inputs
or only manual criteria. This grants no completion. Dropping prior results
cannot turn submitted work back into an empty design.

CI never uses the comparison base to establish acceptance. A changed input or binding
requires a new automated execution identity or a fresh manual decision for
the affected criterion. Editing the document revision or recomputing the
binding on an old result cannot certify the change. The diagnostic names the
flow, task and criterion. Rerun the affected producer, then review manual and
downstream obligations in dependency order. The check cannot infer undeclared
dependencies or authenticate locally authored observations.

### Initial handoff of unverified work

The incremental change that introduces both the current-input collector and
the [owner repair plan](plans/flow-inspector-owner-repair-plan.md) can report
`currentFlows: deferred`. This permits delivery of the inspection tooling
while the listed owners work through existing gaps. The CI summary identifies
incomplete acceptance. The strict command, dashboard, per-Flow verdicts and
blocker list remain unchanged.

The collector checks the actual Git diff against the classified maintenance
paths and requires both files to be absent on the comparison base. For each
pending Flow it resolves the plan task by Flow ID and document path, then
compares both revisions with the current evaluator. Unchanged stale or missing
criteria can be handed off. New automated criteria need fresh results. Changed
observations, newly invalidated passes, missing inputs, unassigned Flows,
product edits and failed producers block delivery. The comparison shares
unchanged file fingerprints and reads changed base inputs from Git.

After introduction, changing the plan or collector cannot repeat the handoff.
Daily, full, weekly and release checks always require current acceptance.

### Integrated change validation

Both PRs and pushes compare their actual integration tree with the event's
diff base. A shared directory can select another owner's Flow. In ordinary
incremental checks, an existing assignment in the unchanged owner repair
plan can retain its unresolved criteria when the document is identical and
the change is outside the owner and its direct inputs. A separate rule covers
existing tests with only functional clock changes and additive registration
of checks. It uses the existing Flow owner and compares the original source
with the exact allowed transformation. Previously passing criteria must
still pass. A changed automated binding requires fresh evidence. Changed
assertions, lost passes and new gaps still block delivery. Neither rule
changes Flow acceptance. An already blocked downstream Flow retains its
status only when its document and criteria are unchanged and every selected
parent leads to a verified runner change. Missing parents and cycles block.
Full and scheduled runs stay strict.

The scope job publishes the raw verdicts, affected files, owners and blockers
with the diff base, tree and run identity. The aggregate checks the receipt
digest and the required producers independently. On main, compare the
associated successful PR with the current selection. For scheduled runs
compare the push on the same commit when available. Read only result data.
A different selection on the same tree, base and cadence blocks delivery.
Changed source, broader coverage, changed execution results and unavailable
history are reported separately. Prior success cannot satisfy current work.

The fixed path-owner map recognizes `.changeset/` release metadata and the
tracked root documents (`README.md`, `SUPPORT.md`, `SECURITY.md`, `LICENSE`,
`CHANGELOG.md`, `RELEASE_NOTES.md`, and `AGENTS.md`). These paths use shared
Changeset, repository-script, and document validation without selecting
unrelated workspace suites. Unknown paths remain blockers.

Scope evidence identifies the repository, base, candidate HEAD, integration
revision, GitHub run, and run attempt. Its versioned execution plan records
lint, repository script tests, naming, framework declarations, workspace test
selection, and four E2E suites in one relationship map. Full validation selects
all declared checks. Incremental validation runs lint on changed applicable
files, repository script tests for declared repository-test inputs (document
and code input groups select registered test files), supported
Vitest related tests only for source/test inputs owned by the consumer
workspace, and only the E2E suite owners selected by changed paths. Transitive
dependency-source inputs without a declared source-graph contract, configurations,
fixtures, deleted or renamed test inputs, unsupported runners, and shared inputs
retain the complete owner suite.
Unknown path relations also select repository script tests while remaining a
CI blocker. The final job requires the same identity and plan/map digests, requires
every selected producer to succeed, and requires every unselected producer to
remain skipped. Missing selected outputs and zero-evidence results cannot pass.
Known docs-only changes still run
shared validation and the applicable document-owner check; Flow Inspector
contract documentation selects its tool contract suite. A partial rerun may reuse
successful evidence from an earlier positive integer attempt of the same exact
repository/base/head/integration/run and unchanged plan/map. Retain each receipt's
original attempt; reject future or malformed attempts and evidence from another
run or source. GitHub's latest selected dependency outcomes remain authoritative:
an older successful receipt cannot override a later failed, cancelled, missing
or skipped selected job. Local evidence uses the exact `local` run/attempt pair;
it cannot enter a GitHub run. Missing scope output, unknown
paths, missing jobs, unexpected jobs, failure, cancellation, and skipped
selected work all fail the total check. The shared-validation job remains required for every non-draft run and performs
Changeset admission plus the selected guards, lint, repository contracts and
naming checks.
Security audit, dependency and Turbo checks have explicit input selections and
required/skipped outcomes. Production artifacts use the scope-selected App IDs;
the reusable artifact workflow has no independent PR trigger. Plan checks are
selected repository contracts, with no separate unconditional workflow. Full
mode requires every workspace in the graph, not only those near changed paths.
Framework declarations are produced when selected script tests require API
analysis, including every full repository script run. Document-only plan and
workflow checks do not require declarations. File-selected script receipts must
record exactly the registered test files in the execution plan; incomplete or
additional test-file receipts cannot satisfy the aggregate.
Each E2E suite reports its own result; selected suites must succeed and
unselected suites must remain skipped. The functional and collaboration suites
also emit exact case evidence for the fixed Design inventory.
Changes to Framework release-validation scripts also select
`framework-release-readiness`, even when no package workspace changed.
`create-app/<app>` is outside the workspace graph; affected CLI package
directories select the conditional `npm pack --dry-run --json` step inside
`validate`, and the aggregate requires that step's result.
The existing Factory proof remains an independent producer. A successful
Factory job does not establish Design conformance.
Supervised source-file selections retain their owner task: flagged `test:affected`
inputs or positional `test:ci` inputs. The aggregate requires the exact executed
file set for both interfaces. The shared relationship map can narrow declared
isolated browser computation proofs for known upstream source changes; ordinary
integration specs and unregistered/new specs retain coverage. Configuration,
deleted and unresolved inputs remain conservative.

The existing required check names `e2e-tests` and `collaboration-e2e-tests`
remain available as result-forwarding jobs after the reusable workflow settles.
When Design is selected, each requires its actual producer job's exported
result to equal `success`; failure, cancellation, skipping or absent output
fails the forwarding check. When Design is not selected, the producer must be
skipped and the forwarding job succeeds only after checking that workflow-level
skip. The named forwarding checks therefore complete for both selected and
explicitly unselected scopes; their status cannot remain pending due to an
inapplicable Design suite.
For a selected producer, the reusable workflow must have settled as `success`
or `failure`; a failed sibling does not replace this producer's exported result.
A skipped, cancelled or absent workflow cannot attest a selected producer.
The final aggregate independently requires every selected suite and the whole
workflow to succeed, so producer-specific forwarding never grants overall success.
These jobs do not rerun tests or replace case evidence. The aggregate uses the
existing required `validate` check name, so the active ruleset can block on the
selected category and release results without a new remote check-name change.
The Design case aggregator runs only when scope selects Design. For other
scopes it records the Design cases as not selected while the fixed total still
requires the applicable selected CI jobs to complete.

The bounded Design mapping contains the existing single-element Delete case
and two collaboration Delete cases (connected windows and nested Group removal).
The workflow collects exact Playwright file, title, project, expected status,
and every attempt outcome. Missing, duplicate, skipped, interrupted, unexpected,
flaky, malformed or report-error results cannot pass. A known failed assertion
remains failed even when another required case was not reached by fail-fast.
Other Design flows remain outside this mapping, not implicitly verified.

Each producer envelope binds repository, base, PR HEAD, actual integration SHA,
run id and run attempt, plus the raw report SHA-256. The collector emits bounded
job outputs and a readable job summary after tests, including failed tests.
The final job validates identity and the exact fixed case inventory before
projecting pass, fail or unverified. Dependency failure also blocks the final
check even when the selected cases passed. Missing output after infrastructure
failure or cancellation remains unverified. No secret, raw stdout, screenshot,
trace, or arbitrary report text enters the bounded output.
The aggregate writes the complete result, including retained observation details,
to `tmp/flow-ci/workflow-result.json` and uploads it even when the verdict fails.
`FLOW_AGGREGATE_RESULT_FILE` may select another project-contained output path.
Stdout contains verdicts, blockers, producer case counts and the result path;
runner details and full case records remain in the artifact and original bundles.
Failure to persist the result is a failing aggregate, never a successful receipt.
The output transport must not depend on the size of retained runner payloads.

This is observational CI integration, not a protected issuer. Workflow and
report bytes remain repository-controlled; digest integrity is not authenticity.
It grants neither accepted conformance nor delivery authorization and makes no
required-check protection claim. Existing Board PR observations can display
the final GitHub check and its summary link; this does not add Design badges
to the local Factory proof or alter accepted history.

Formal cases cover outcome classification, exact identity, malformed and missing
reports, inventory weakening, dependency failures and workflow ordering. Live
acceptance uses the same Delete runtime mutation as PR 183, then removes it and
requires a new successful final check on the corrected HEAD. Test PRs close
without merging; production changes are delivered separately.

## Flow targets and work decomposition

This bounded local slice supports one repository and one human. A development
target is distinct from a flow contract, work item, task, attempt and PR. The
multi-PR direction in PR 188 is not itself runtime capability. Full integration
assessment and explicit new-baseline acceptance are separate owners implemented
later in this contract; target creation alone still grants neither.

A target binds one admitted flow, a target contract revision (its content digest,
resolved from retained accepted versions or prepared contract-evolution reviews),
and an explicit accepted baseline `{revision, contractDigest}`. Creating a target
never accepts its target revision. Unknown revisions and flow references reject.
The target retains its complete obligation inventory, including unassigned pending
obligations. Existing accepted-flow protection and all six Factory gates remain.

For new source-authoritative targets, creation also selects `targetReviewId`,
the existing hash identity of an exact retained version review. The trusted
service's `getVersionReview(id, {requireAvailable})` supplies that immutable review and candidate
pair. It must match the requested id, target contract digest and a valid
service-admitted candidate verification reference. The target owner copies only
`targetVerification: {reviewId, candidateDigest}` into the immutable target;
`candidateDigest` is the version owner's fingerprint of the entire reviewed
candidate, including its exact verification source reference. The target owner
does not recompute that fingerprint or accept client-supplied candidates.

Missing or conflicting review/candidate/reference identities reject creation
before any revision write. Create-request replay, subsequent revisions, links
and admissions preserve this pin; later requests cannot supply a replacement.
On retained-state admission, resolve the same review and verify the pin and
contract again. A missing or changed review cannot be repaired by selecting a
newer review, a passing attempt or another candidate with the same contract
digest. A later review rejection leaves the historical pin intact: explicitly
admitted local development may continue against that frozen target, but review
status grants no acceptance permission and never changes its verification bytes.

The service admits each retained review's metadata through the version owner.
Require integer `baseRevision` within the retained history and select that exact
immutable history prefix, with its matching revision and last version. Invoke
`compareVersion` with the retained candidate and relations, then compare every
owner-produced review field, including id, base/candidate digests, changes,
blockers and relations. Do not recompute review fingerprints in the service or
substitute the latest base. Service-owned attempt and status fields are checked
separately. A changed owner field rejects admission rather than repairing history.
Retain the admitted pair privately for target resolution; startup and newly
prepared reviews establish it once, while get/list/replay perform no new review
admission or source-byte validation.

The target owner sets `requireAvailable: true` only for a new creation after its
existing exact-request replay check. Retained target loading sets it to `false`;
get/list and exact create replay do not call the resolver again. The service owns
availability enforcement inside that callback. It must not reconstruct target
request history or reject a historical replay through an earlier service precheck.

Review metadata integrity is separate from current source-byte availability.
Retained targets may load their exact admitted historical pair when its byte
reference has become unavailable, preserving the pin and readable history. Before
a new target creation with `targetReviewId`, the service must require that pair's
exact reference to be available in this service lifetime. No new target or later
producer gains authority from metadata alone. Target callback resolution does not
choose a newer or greener review. Public evolution review projections preserve
the version owner's `candidateDigest`; `candidateContractDigest` separately names
the contract digest and must not overwrite the reviewed-candidate identity.

Legacy targets without the pin retain their existing standalone behavior and
bytes. New authoritative source assessment reports their missing verification
authority instead of deriving a pin from current files or another review.
The accepted baseline remains separate. Its existing `acceptedBaseline.revision`
is the mapping revision, not an immutable version-history index. For authoritative
source assessment, a target additionally retains `acceptedVersion: {revision,
contractDigest}` from the trusted service's `getAcceptedVersion(revision?)`.
On a true new creation, omit the callback argument to select the current immutable
accepted-history version. The returned revision must be a positive integer and
its contract digest must equal the separately checked accepted mapping baseline.
Clients cannot supply this pin or its revision. Mapping revision 5 and version
revision 1 are valid distinct identities; equality must never be assumed.

The target owner retains the accepted-version pin both at the record top level
and as an owner-produced output in its first creation history entry, outside the
client request. Load requires matching presence and values in both locations,
forbids the field on later entries, and calls the trusted resolver with the saved
revision to check that exact retained version. Replacing only either copy with
another same-contract version rejects admission. This is the existing local audit
consistency boundary, not an independently protected-store claim. Creation replay
performs no version lookup; revise/link/admit preserve the original pin unchanged.

An older standalone consumer without the optional callback keeps creating
unpinned targets without new assessment authority. When the callback is
configured, missing, invalid or conflicting returned metadata rejects creation;
a saved pin always requires an exact resolver on load. Existing targets without
the pin stay readable and are never upgraded by a latest-version or digest search.
A configuration-only accepted version may share the contract digest of another
version: only the pinned history revision selects its verification reference.
Missing verification references or unavailable bytes block new assessment but do
not make the retained target unreadable. The target's verification reference
never substitutes for this accepted version's own bytes. Service selection and
assessment consumption of these pins remain subsequent owner slices.

Each work item has a stable UUID, title, one concrete step, nonempty obligation
IDs, exact promised scope text, explicit runtime file scope, and prerequisite
work IDs with nonempty required handoff descriptions. Every target obligation must
be assigned exactly once or explicitly listed as pending. Unknown steps, obligations,
files, prerequisites, missing coverage, overlapping responsibility and cycles
reject the entire decision without writing. Resolve overlap by revising assignments;
there is no override that grants shared arbitrary mutation authority.

For format-2 workspace contracts, work allocation follows the exact admitted
owner step implementation boundary, including App `src` and `server` files.
It does not infer a directory from the package name. Runtime code extensions
match contract admission; tests and verification inputs cannot become work files.
The existing format-1 package scope remains its historical contract. Allocation
is a scope commitment only: subsequent captured-source/task admission still
verifies the actual workspace owner, declared source inputs and exact authority.
An allocation cannot make an unbound or wrong-owner file executable.

Create and revise decisions require a UUID request identity, actor, reason and
expected target revision (zero for creation). Each successful decision appends a
full immutable revision and audit atomically in the existing exclusively owned
store. Exact replay returns its original decision; conflicting reuse and stale
writes reject. Changing scope requires an explicit revision and reason. An existing
work UUID cannot change its promise, step, files, obligations or prerequisites:
use a new work UUID for a changed commitment. Old commitments, task links and
historical failures remain readable in earlier revisions. Pending obligations
cannot be omitted, even after failure. Target flow/revision/baseline bindings are
immutable; a different target contract requires a distinct target.

Linking an existing admitted task is a revision decision. It requires matching
accepted baseline, complete concrete step contract, exact scope text (the task objective), exact
allowed files, and all promised obligations present in the task's retained
contract. A task may belong to only one work commitment across targets. Multiple
tasks may serve one commitment, and one target may contain multiple task/attempt/
PR records. Linking neither runs nor resumes a task and grants no new permission.
The original task scope and strict all-flow candidate verifier stay intact; linked task execution also requires the source admission below.
An evolved target incompatible with current task admission stays visibly limited;
it cannot use partial delivery to bypass that verifier.

Prerequisites without an assessment-bound admission remain `unconfirmed`: linked
tasks, passed candidate checks and merged PRs do not prove their handoffs in the
current source. Dependent work displays `blocked` until an exact current retained
assessment proves its own promise and prerequisites and is consumed by the target
owner as described below. Allocation status and the complete target remain
`pending`. Task verification and PR observations are displayed under their original
identities, separately from work completion. No aggregation of different HEADs,
client conformance decision, automatic acceptance or dependency dispatch exists.

The target owner computes coverage once per revision, validates retained history
once at service startup, and produces detached task/review projections once per
requested target read. Board/API/CLI consume that projection without source reads,
remote calls, evidence assessment or rebuilding the graph. No cache is introduced.
The existing Board detail offers target creation, work editing, pending inventory,
explicit revision review, task linking and full historical audit. Desktop, tablet
and narrow layouts preserve the existing canvas, focus, fixed return and pan/zoom.

Bounded DoD: permanent owner tests cover three work items plus pending inventory,
invalid references, omissions, overlap, cycles, exact task compatibility, duplicate
and stale decisions, restart, failed-history retention, partial success and merged
but unconfirmed prerequisites. Service/API/CLI tests prove authorization and audit
parity; browser tests exercise actual creation/revision/linking at three viewports
with screenshot review. Existing control-plane, seven-run Factory proof, static,
React, naming, lint, typecheck/build and latest implementation PR CI must pass.
Offline fixtures are labeled and never replace live provider evidence. No model,
external test PR, provider reconciliation or new baseline is activated.

### Scoped work review handoff

Strict all-flow candidate verification and legacy PR preparation remain unchanged.
An explicit scoped review may instead
consume the already assessed result for one admitted work, without relabeling a
failed candidate or requiring the whole target integration to pass. Explicit
integrated-target baseline acceptance remains the separate action defined below
and never follows from bounded review preparation or delivery.

The service alone publishes `artifact:scoped-work-review` from an explicitly
selected retained assessment and its exact current task source. Publication is
request-scoped: each trusted prepare/confirm handoff resolves the exact source
once and consumes the existing current assessment, allocation and accepted pins
once. It does not eagerly publish on notifications or add a retained handoff
cache. Changes to source/base/allocation/proof state are checked on that next
handoff, which either returns the complete current identity or rejects; no stale
artifact survives by cache fallback. Historical reads request no handoff. No public
action accepts a client-supplied artifact. The detached, immutable handoff contains
`assessmentId`, `taskId`, `attemptId`, `targetId`,
`allocationRevision`, `workId`, the original `workBinding`, accepted baseline and
accepted-version pins, the registered complete task runtime tuple, the assessed
work result, original integration result and the complete registered producer references supporting that work,
its prerequisites and current-contract verification. These are existing owner
identities and completed results, not new client claims or a persisted verified
flag. Resolve the exact private `sourceFor(taskId, attemptId)` artifact and compare
its full identity with the assessment registration. Require the latest completed,
non-revoked task attempt and its immutable work admission to match the assessment
allocation and work. Consume the target owner existing `checkTask` admission
check rather than duplicating scope matching in the service. A linked legacy task
without that admission is ineligible.

Require current assessment identity, passing current-contract work and
`work.status === 'passed'`, including its own obligations and prerequisites.
Consume the assessor result; do not recompute cases or use global `eligible` as
a substitute. Unassigned or explicitly pending target obligations may keep target
integration incomplete. Missing, unknown or failed required producers, source-only
artifacts and an inventory with no proof cannot grant review authority. Preserve
all original cases, confirmed failures and the separate integration result.

Preparation and explicit confirmation both resolve this current private handoff
and require exactly the same task/attempt, work binding, allocation, assessment,
source, producer references and accepted pins. New attempts, revocation, changed
scope/base or unavailable source invalidate new effects; no latest/green fallback
is allowed. Historical previews remain readable without source lookup. The review
owner includes the exact scoped reference in its preview/confirmation identity,
so a different assessment or scope requires fresh preparation and approval. The
existing one-task/attempt delivery identity, actor authorization, actual source
and report integrity, allowed runtime changes, clean checkout, exact remote base,
trusted metadata and required CI remain mandatory. UI and PR text identify bounded
work and retain the non-passing full candidate and incomplete integration status.
No delivery or successful CI implicitly accepts a target baseline.

Owner order is service handoff, review consumer, then transport/presentation.
All three owners are implemented. Public transport accepts only exact
task/attempt/assessment selectors through the existing loopback capability and
passes them to review preparation without resolving or reassessing evidence.
Board presentation requires an explicit retained assessment selection for the
selected task and attempt, then shows bounded scope, the original candidate outcome
and the separate integration result before the existing exact confirmation.

Permanent owner evidence proves real admitted work with current-contract
own/prerequisite success while integration remains pending and the original
candidate is non-passing. Permanent negatives cover current-contract
regression, missing prerequisites, wrong work binding/HEAD/source, retirement and
changed approval scope. Work-count oracles prove reuse of assessed results and
source artifacts, no repeated assessment/hash work and zero lookup on historical
reads. Review-owner cases bind the exact scope into confirmation and preserve strict
legacy behavior. HTTP/CLI/Board cases prove exact selector parity, capability
refusal, zero effect on preparation, visible bounded status and three-viewport
operation. The initial all-six accepted baseline proof gate below is unchanged;
prerequisite admission, broader runtime coverage and integrated-target acceptance
remain independent consumers and are not closed by this handoff.

### Work admission before execution

A separate `admit` target decision reserves one task UUID for an unchanged work
commitment before execution. Independent work keeps the existing request with the
current target revision, actor, reason and `sourceAttemptId` naming a retained
completed baseline proof attempt from this store. The proof must bind the same
accepted revision/contract and contain all six passing obligations. The owner pins
its exact source digest and HEAD plus repository identity; neither a PR observation
nor a caller-supplied pass is eligible.

Work with prerequisites instead requires `assessmentId` and forbids
`sourceAttemptId`. The trusted service resolves that exact retained assessment and
its currently available registered source; the client cannot supply its result or
source. The assessment must be completed by the same actor, current for this exact
target and allocation revision, and retain the target's accepted-version and
target-verification pins. New admissions require format 3; the selected work and
its prerequisite result must both be `passed`. The work's own assessment identity and
the registered runtime source must match the target owner artifact exactly.
Whole-target integration may remain pending or failed and grants no admission or
acceptance authority. Missing, stale, unknown, failed, mismatched or unavailable
assessment evidence rejects before a target write.
This initial source proof protects accepted behavior, not completion of new work.

The decision appends immutable admission and audit to the target history and
reserves the task link atomically. Admitted work cannot be removed or have its
promise replaced by an allocation revision. Other allocation changes remain
explicit revisions. Failed attempts and earlier admissions remain visible.
Existing historical links remain readable, but a linked task needs source-bound
admission before another execution. Unlinked legacy tasks retain their original
execution contract. Explicit admission of a retained task binds its original
snapshot; it does not overwrite its task or attempt history.

Task start supplies `workBinding: {targetId, workId, admissionId}`. The trusted
service resolves the decision; the task owner checks it before capture, after
capture and before every resumed attempt. Scope, actor, step, obligations,
accepted revision, repository and captured source must agree. For dependent work,
the immutable admission additionally retains the exact assessment id and allocation
revision; the retained assessment and authoritative runtime must match the persisted
admission source. Each task start requires that exact registered source authority to
remain available. The admission's own target revision makes the assessment projection
historical without invalidating its frozen allocation, but source-task revocation or
source retirement blocks execution.
Complete source authority identities may use package format 1 or workspace
format 2. Unknown versions or incomplete digest links reject before reservation;
the target owner consumes these identities without discovering workspace paths
or repeating source validation.
A reserved task cannot omit or substitute its binding. A stale, missing or changed
relation fails before adapter operations or provider reservations. Task identity
replay creates no new attempt. Existing provider dispatch blocks remain authoritative.

This is assessment-backed admission, not a prerequisite confirmation endpoint or
manual override. The assessor remains the only prerequisite evidence owner, and
the target owner consumes its completed artifact without rerunning proof, reading
source or interpreting handoff text. A passing upstream PR or task alone remains
insufficient. An assessment-bound dependent admission changes that work's projected
prerequisite state from `unconfirmed` to the retained passing result and allows its
exact task to start; the target remains pending until separate integration and
acceptance owners complete their contracts.

Board/API/CLI target detail exposes each admitted work's bounded `assessment` with its
exact task/attempt and candidate source identity. Unassigned obligations remain
in `pending`; admitted but unexecuted work is pending, incomplete evidence is
unknown, failed obligations remain failed, and a complete existing all-flow
candidate verdict may pass only its bounded work assessment. The target stays
pending regardless of individual passes, PR checks or merge. Historical linked
tasks without admission are observations only. Reads use retained records, never
capture source or assess raw evidence again.

Permanent cases must prove reservation and restart, immutable commitments,
assessment-backed dependent admission and execution, prerequisite/status/source/
actor/allocation/pin/identity rejection before effects, source retirement after
admission, retained admission-source tampering, legacy-task compatibility, failure
then correction with retained attempts, no cross-HEAD aggregation or automatic
acceptance, and API/CLI parity. The offline integration case uses real
retained source assessment producers and labels synthetic task inputs; it does not
claim a real GitHub review or baseline decision. Existing security, Factory proof
and browser gates remain mandatory.

The Board's Prepare task action first records admission against the selected
completed baseline proof for independent work or an explicitly selected retained
target assessment for dependent work, then fills the existing task form with that
reserved binding. The Board forwards only the selected identity and does not decide
eligibility. Missing or ineligible proof shows an error without starting work. The
form visibly identifies the prepared work and assessment-bound prerequisites;
editing scope cannot bypass server validation. Successful start consumes the
prepared form binding. Unexecuted reservations show their task UUID without a broken
task-artifact link. Bounded assessment updates preserve the existing work controls,
assessment selection and keyboard focus.

## Current contract authority

A Flow is the current architecture contract. Intentional product or ownership
changes update the Flow, specification and corresponding executable cases together.
Removed private modules and obsolete cases must not remain required merely because
a historical verifier referenced them. Contract changes still require review;
removing obligations still requires the explicit retirement decision.

New target assessments use format 3. They execute only the selected current target
contract's exact verifier against the selected runtime, and verify the complete
current contract inventory, including unchanged cases. Each node/work status follows
its current cases and required handoffs: assertion failure is failed, unavailable
or incomplete execution is unknown, and unallocated work remains pending. Complete
integration additionally requires the complete current contract to pass.

The accepted baseline is change-review and staleness context, not a second live
Flow. No old verifier is dispatched or required to remain available by a new
assessment. Historical format-1/2 assessments keep their saved meaning for read-only
inspection and cannot authorize new baseline acceptance. Format-3 results have a
`targetContract` result and no `accepted` preservation result; their persisted roles
and producer inventory contain only `target`. Exact source admission, complete
producer binding, cancellation/restart integrity, actor permissions, explicit
retirement and atomic acceptance remain mandatory. Historical dual-verifier
behavior described below applies only to reading already saved formats 1/2.

## Target source assessment

The assessment owner is `assess-target-source`. It verifies the current Flow
contract and supplies bounded work, handoff and complete integration results.
Target allocation, source capture, raw evidence assessment and explicit contract
acceptance retain their existing owners. No historical verifier is a prerequisite
for a new assessment.

An explicit local assessment identifies a frozen target allocation revision, its
target contract, the current accepted revision, and one captured integration
source. Inputs come from the trusted local action service resolving retained
owner artifacts; a client may select their identities, never supply a passing
verdict. The assessment consumes admitted contracts, the target owner's frozen
commitments, a source snapshot and completed proof evidence. It neither executes
tests nor reads mutable source, fetches PRs, interprets handoff prose, starts tasks,
changes commitments or writes accepted history.

The result separates the complete current contract, each work promise and its
prerequisites, and whole-target integration. Each result retains the source,
current contract and verifier identities, allocation revision, required obligation
inventory, evidence references and concrete blockers. The accepted baseline only
identifies the reviewed change and staleness boundary. All current obligations,
including unchanged behavior, remain required; a passing bounded work cannot
stand for a passing complete contract.

### Assessment input and currentness

The internal `assessTargetSource` input is `{format, target, allocationRevision,
acceptedContract, targetContract, targetVerificationSourceDigest, sourceAdmission,
proofRequests, current}`. `acceptedContract` supplies the change baseline identity
only for format 3. `acceptedVerificationSourceDigest` is used only when validating
already saved historical format-1/2 results, with
`sourceIdentity` as an alternative to the top-level `sourceAdmission`.
`target` is the target owner's immutable artifact. Select its exact history entry
whose `revision` equals `allocationRevision`; use that entry's frozen `state`,
the target's `obligations`, `id`, `targetRevision` and `acceptedBaseline`.
`targetContract.digest` must equal `target.targetRevision` and
`acceptedContract.digest` must equal `target.acceptedBaseline.contractDigest`.
The selected flow and obligation inventory must agree with the admitted target
contract. Missing, conflicting or ambiguous selections reject the request.
The assessor consumes this allocation; it does not rebuild coverage from tasks.

Exactly one of the top-level own fields `sourceAdmission` and `sourceIdentity`
must be present. `sourceAdmission` is the source-owner-validated, service-owned
artifact described below. The alternative `sourceIdentity` has exactly
`{repository, head, runtimeSourceDigest}`: repository is a nonempty string, head
is null or a nonempty string matching the retained source value, and runtime digest
is a lowercase 64-hex fingerprint. Missing, null, partial, unknown-key or double
inputs reject rather than falling back. Both inputs select the same three-field
runtime comparison key; neither re-admits source.

The identity-only input comes only from a trusted service projection of the full
source artifact at complete request registration, or from the complete immutable
registered tuple correlated with exact retained source-owner history at startup.
It is not a source-availability claim, a replacement for missing producer
admission, or authority to dispatch. Clients cannot provide it and latest/equal-
digest guesses cannot construct it. Historical requests with no producer may
remain unknown or pending; this key alone cannot make any obligation pass. Every
participating producer still requires its own complete source and evidence
admission below. This alternative preserves historical verification and separates
currentness after the original task source retires, without promoting public JSON
to an admitted artifact or rehashing historical source. The service consumer is a
subsequent service owner boundary described below; this pure input alone does not enable task-source assessment
requests by itself.

`proofRequests` is the trusted service's complete retained request
inventory for the selected assessment, not a client-selected list of green
results. The two required verification digests come from the exact accepted-version
and target-review references resolved by the service, never from contract digest
equality or current checkout bytes. Each entry contains `id`, `contractDigest`,
`verificationSourceDigest`, `flowIds`, and, when
available, `record` plus that record's `sourceAdmission`. The id binds the exact
attempt. The completed record must already have passed evidence-owner admission
against its own admitted contract and source artifact. This assessor consumes
those observations without calling raw assessment, stored-evidence validation or
source validation again. It compares the selected repository, HEAD and runtime
digest; each record still binds its own full snapshot digest and verification
identities. Its combined source admission and snapshot must both carry the
requested verification descriptor digest, with admitted contract, mapping,
architecture and actual configuration identities matching the record. Runtime-only
legacy admission cannot provide this authority. Distinct accepted and target full
snapshot digests are permitted.

A requested producer without a record, with an unfinished or error record, or
without admitted completed evidence contributes unknown results and concrete
blockers. Duplicate requests or more than one producer observation for the same
contract, verification identity and obligation cannot pass; retain any confirmed
failed observation.
New format-3 assessments register exactly one current target producer covering
all flows in the selected contract. Obsolete contracts and verifier bytes are not
part of this inventory; an unexpected historical producer is an inventory error,
not additional authority. A work with no requested target-flow proof remains
pending. Unassigned obligations remain pending even when observations exist.
A missing required complete-contract proof is unknown, never empty success.

`current` contains `targetId`, `allocationRevision`, `acceptedBaseline` and
`source: {repository, head, runtimeSourceDigest}` supplied by the trusted service.
Compare these against the selected artifacts to report `current` and concrete
staleness reasons. Changed current identities do not rewrite the historical
accepted, work or integration verdicts. Acceptance eligibility requires both a
complete passing integration verdict and current identities; an old passing
assessment cannot become current by relabeling its revision or source.

`projectTargetAssessmentCurrentness(result, current)` belongs to the same
assessment owner. It consumes a completed immutable result and trusted current
identities with the same field semantics above, and returns a new immutable
projection changing only `current`, `staleReasons` and `eligible`. It preserves
all historical source and revision identities and reuses the exact accepted,
work and integration verdict objects. It does not walk obligations, routes,
producer records or evidence, read files, or repeat upstream admission. Initial
assessment uses this same policy after computing its verdicts. Consumers cache
the projection when an accepted baseline, allocation or explicitly selected
integration-source identity changes; reads and request replay do not invoke this
policy again. Changing currentness never rewrites the retained original result.

### Frozen target proof production

The local service method `startTargetProof({requestId, targetId,
allocationRevision, sourceAttemptId, role}, actor)` requires the existing `verify`
capability. The role is exactly `accepted` or `target`; the client supplies only
these identities, never contracts, source paths, reference descriptors, flow lists
or proof results. Select the exact retained target allocation entry and the
service-owned runtime admission for `sourceAttemptId`. Resolve the accepted role
through the target's `acceptedVersion` history revision, and the target role
through its exact `targetVerification` reviewed candidate. Each selected version's
own retained verification reference and contract must match that pin and be
available in this service. Legacy missing pins or references remain readable but
cannot start a new authoritative proof. Contract equality cannot replace either
version reference.

A new attempt uses mode `target-proof`, baseline scenario and the selected
contract's complete registered flow inventory for this conservative ordinary
producer slice. It durably retains the requested selection and exact selected
reference before dispatch. The source owner composes the selected runtime and
that frozen verification bundle into the new attempt's fixed source directory;
then the existing combined source admission, runner and evidence admission consume
its exact stored contract. No stage reads checkout verification bytes or treats
the current accepted contract as a replacement. This mode is neither an accepted
conformance run nor a candidate version review: ordinary baseline projections and
version preparation must not promote it. Producing this record alone does not
create a target assessment or acceptance eligibility.

`requestId` uses the existing attempt UUID identity. Authorize and validate the
request before side effects. Exact same-actor replay returns the original attempt
identity before idle or source-availability checks, with no lookup, composition or
runner repetition; changed selection or actor conflicts. New requests require an
idle service and available exact owner artifacts before saving an attempt. Once
admitted, a composition or byte-integrity failure settles that attempt as error
with audit and no passing evidence. Existing cancellation, timeout and close
semantics apply to the runner; restart marks unfinished attempts interrupted and
never restarts composition or execution automatically. Historical completed and
interrupted attempts retain their original selection and source identity. Reads
and replay consume retained artifacts without new validation work. Retained
completed target proofs are evidence-admitted against their own source-admitted
contract once on restart; missing or conflicting new authority fails closed under
the existing manifest admission rules.

### Task source target proof production

The internal `startTargetProof` request additionally accepts optional
`sourceTaskId`. Absence preserves ordinary run selection; own presence requires a
canonical task UUID, paired with the exact existing `sourceAttemptId` UUID. Null,
unknown fields and malformed identities reject before effects. Clients still
cannot supply paths, snapshots, descriptors or evidence. This bounded producer
extension does not add task selection to assessment requests, HTTP, CLI or Board.

For a new task-source request, resolve only
`tasks.sourceFor(sourceTaskId, sourceAttemptId)`. Require its exact task/attempt and
canonical repository binding. The task runtime tuple has exactly these keys:
`taskId`, `attemptId`, `repository`, `head`, `sourceDigest`,
`runtimeSourceDigest`, `verificationSourceDigest`, `executionSourceDigest`,
`configurationDigest`, `contractDigest`, `mappingVersion`, `architectureVersion`
and `lockfileDigest`. Forward these identities from the completed private artifact;
do not hash descriptors again. Ordinary runtime tuples keep their existing keys
and have no taskId; presence must agree with the request in both directions, so
run and task UUID namespaces cannot substitute for one another. Both role
verification references still resolve independently through their exact immutable
version pins and retain their original ordinary five-role configuration authority.
A source with failed or partial assertions may be selected; source availability is
not task success. Missing, retired, wrong-attempt or legacy unavailable source has
no new attempt side effects. Never repair it from task history, public verdicts,
current checkout bytes or a newer/passing attempt.

After registering the target-proof attempt, obtain the exact private task source
again at the composition boundary; retirement cannot trigger a fallback. Pass its
completed source artifact and fixed sourceRoot to `composeDerivedSource`, with the
selected ordinary verifier reference at its server-owned source location. The
source owner regenerates the closure for the new run UUID directory. The service
performs its existing combined admission and actual output-tree check, publishes
format 3, then calls the runner-owned `runContainedVerification` with the original
selected contract and complete registered flow inventory. Ordinary composition,
an ordinary runner injection or a caller process override cannot execute this
candidate runtime. No stage treats task status as verification evidence.

After the actual contained runner settles, verify every output-tree manifest
entry once more through the source owner's byte helper before assessing or
publishing usable evidence. This is the post-untrusted-execution lifetime, distinct
from composition input checks and pre-execution output admission. On integrity
failure retire the private source artifact, settle the attempt as error, and
retain the real runner identity/report and explicit failure reason without
creating assessed passing evidence. Preserve the runner's actual outcome; do not
fabricate a failed assertion report. Successful integrity continues through the
existing evidence owner and own-contract retention, preserving failed assertions,
cancellation, deadline and process errors. This producer is never ordinary
accepted conformance, a version acceptance or target eligibility by itself.

Historical selection validation is separate from new dispatch authority. Resolve
an exact retained task attempt from the already loaded task owner's immutable
history even if a later attempt exists or the task is now revoked. Require that
attempt to be completed with full source materials, and compare task/baseline,
full/runtime/configuration/descriptor identities and HEAD with the saved runtime
selection; the task repository remains the trusted service repository. This is
reference correlation only: the target producer's own full-manifest admission
provides its source authority. It neither rebuilds a task cache nor grants new
execution. Missing historical task/attempt or conflicting tuple rejects load;
there is no latest or equal-digest search. A derived target producer's generated
configuration is bound to its own execution descriptor, while its original
verification descriptor must still match the pinned ordinary bundle.

All retained derived attempts keep strict manifest, contract and descriptor
admission. At startup only, a non-completed error/interrupted/cancelled/timed-out
attempt whose actual source bytes are unavailable remains readable without a
private source artifact; this does not supply evidence or dispatch authority.
Only actual-byte availability failures may take this path, after strict metadata
admission completes. Do not catch manifest, contract or descriptor errors as byte
unavailability. Historical correlation may consume completed descriptor metadata
without publishing a partial source artifact.
Completed attempts and every live admission remain strict on actual bytes. This
allows an explicitly recorded post-run integrity failure to survive restart
without concealing the error or weakening completed evidence. No durable verified
flag or source-status rewrite is introduced. Exact replay still precedes current
availability and idle checks, and returns the original request without source
lookup or execution; actor/selection conflicts and automatic restart dispatch
remain forbidden.

### Retained target assessment requests

`startTargetAssessment({requestId, targetId, allocationRevision,
sourceAttemptId}, actor)` is an explicit local `verify` action. Its request UUID
and actor bind that exact selection; exact replay returns the original assessment
id before availability and idle checks, with no new source lookup, producer or
assessment computation. Conflicting reuse rejects. New requests resolve the current target verifier through the target-proof authority
and require an idle service. Missing pins or unavailable references reject before
any inventory or attempt is written. Clients cannot supply producer ids, roles,
contracts, source descriptors, evidence or a successful result.

The service atomically saves the complete inventory in its fixed
`target-assessments.json` before dispatching any producer. A new format-3 record
binds its id, actor, original request, exact target/review/base pins, selected
runtime tuple, current target verifier and one server-generated producer UUID.
The `roles` object contains only `target`. Its slot is requested at registration;
missing observations remain unknown. Historical format-1/2 records retain their
original role inventories and verdicts on read/restart, but are never upgraded
into current-contract acceptance authority. No caller can add producer attempts.

An orchestration lock covers registration through settlement. Ordinary proof,
target-proof, task or review work and actions that change target allocation or
accepted pins cannot interleave. Internal dispatch uses the existing private
producer lifecycle with its frozen selection, never a client-accessible lock
bypass. A confirmed proof failure remains an observation of the current contract. Cancellation, timeout or
execution error stops remaining dispatches, records a terminal reason for each
unstarted slot and preserves all completed observations. `cancelTargetAssessment`
requires `cancel` capability; close cancels and awaits the same orchestration.
Restart changes incomplete assessment records to interrupted, preserves completed
attempts and marks unfinished slots unavailable; it never dispatches replacement
producers automatically. This incomplete-record crash window is the only phase
normalization on load: retain each existing terminal producer's actual phase;
slots without a settled producer become interrupted with a reason. Terminal
records must retain matching producer phases. Completed assessments require all
slots completed; cancellation or timeout must match the terminating slot and
any unstarted slots. An orchestration persistence error has its own retained
`orchestrationError` reason and cannot relabel an already completed producer as
failed. A new explicit request preserves earlier outcomes.

At registration and producer settlement, the assessment owner consumes exactly
this full inventory and the already admitted records and source artifacts. The
service retains the separated result and the trusted current identities used for
that evaluation with progress, then freezes the terminal historical result. Startup validates inventory shape, exact owner pins and role
to slot mappings, and binds every existing producer's actor, target-proof
selection, runtime, contract and verification identities to its slot. A record
from another assessment cannot be substituted. Every internally dispatched attempt
retains its service-assigned parent assessment id, and every producer UUID belongs
to exactly one assessment inventory across the store; standalone proofs cannot
be retroactively adopted as slots. Retained evidence has already
passed its own source and evidence admission; the pure assessment result is
checked once on startup without source/report revalidation. Historical byte
unavailability does not prevent reading a valid completed assessment or replace
its immutable references with available alternatives.

`getTargetAssessment`, `targetAssessments` and `waitTargetAssessment` return
retained records and cached projections; they never execute or re-admit proofs.
Terminal historical verdicts and their evidence remain unchanged. The current
source for a target is the source explicitly selected by its newest admitted
assessment request, retained with the inventory; mutable checkout contents never
silently change that selection. A new source selection, target allocation change
or accepted mapping change refreshes currentness through the assessment owner's
projection helper, reusing verdict objects. Reads and exact replay perform zero
assessor or projection computations. Formal counts must cover registration,
settlement, startup and each actual identity change separately. HTTP, CLI, Board
presentation and explicit acceptance remain subsequent consumers, not effects of
this service action.

### Task source target assessment

The internal `startTargetAssessment` selection also accepts optional
`sourceTaskId`, with the same exact task/attempt namespace validation as the
private target-proof producer. New registration resolves the exact private
`sourceFor(taskId, sourceAttemptId)` artifact and both immutable verifier
references before saving any inventory. The complete existing thirteen-field
task runtime tuple, exact pins, role identities and all server-assigned slots
are saved atomically before dispatch. Missing authority cannot be repaired from
historical verdicts, public records, another attempt or the latest source.

For this task branch the assessor receives only the three-field `sourceIdentity`
projection of that complete registered runtime tuple. Startup first validates the
full registration and exact retained task/attempt correlation, then projects the
same key; this does not create a source artifact or authorize new dispatch.
Every slot still consumes its own fully admitted producer source and evidence.
Both roles independently resolve their references. Exact equal contract and
verification identities may share one actual derived producer, including that
producer's own generated execution configuration; distinct verifier identities
retain separate slots. Do not bind derived execution to the original ordinary
configuration digest. Each slot uses the existing derived composition, shared
contained runner and post-run byte verification lifecycle.

The private current-source selection retains the exact run/task discriminator
and attempt for each target. Task currentness reads only that exact private task
source and compares its complete registered tuple before projecting the selected
runtime key; it never falls back to an older or latest available attempt. Task
save notifications refresh cached currentness only after durable save and cache
publication or retirement, and preserve any existing task notification callback.
An actual source lifetime change may make a historical assessment stale without
reassessing its verdict or rewriting its saved evaluated-current identity.
Unchanged notifications reuse the cached projection. GET, list, wait and identical
request replay perform no source lookup, source admission, assessment or currentness
computation. Restart may correlate an exact older completed task attempt after
successor or revocation without restoring its dispatch availability.

During orchestration, stop/revoke of the selected source task rejects before any
task mutation; ordinary task start/resume already follow the existing idle gate.
This does not add restrictions to control of unrelated tasks. Assessment
cancellation remains its existing authorized action. Unstarted registered slots
remain requested with explicit unavailable terminal reasons, including cancellation
before first dispatch. The original inventory, parent ownership, crash normalization
and terminal producer correlation rules remain unchanged. Existing HTTP and CLI
forwarding exposes this additive service field; service validation remains the
authority and invalid task identities still reject. Existing Host, Origin and
capability checks remain unchanged. The transport contract below covers this
additive selection without a duplicate schema or a second service entry point;
the Board task picker remains a subsequent consumer.

### Target assessment HTTP transport

The existing loopback server exposes `GET /api/target-assessments` for the retained
list and `GET /api/target-assessments/:id` for one cached record/projection.
`POST /api/target-assessments` forwards the exact registered assessment request
and returns `202 {id}`; an optional `sourceTaskId` is forwarded together with the
exact `sourceAttemptId`, without selecting a task or attempt at the transport.
Status 202 confirms registration, not eligibility or a passing proof. Malformed
task identities and unavailable exact sources retain the service error boundary.
`POST /api/target-assessments/:id/cancel` accepts an empty
JSON object and returns the settled record with status 200. Route ids use the
existing canonical attempt UUID format. GET of an unknown id or an unknown route
returns 404; invalid requests return 400, oversized bodies 413, conflicting or
unavailable actions (including cancellation) 409, and authorization failures 403. Mutations retain the existing Host/Origin and per-start capability checks
and default 4096-byte body limit before service work.

The transport invokes the corresponding service actions; it never selects version
references, composes proof requests, starts private target-proof producers or
computes assessment/currentness results itself. GET and exact request replay use
the service's retained projections with no proof IO or computation. There is no
HTTP endpoint for private role-level proof production. CLI and Board controls
remain subsequent consumers of these same public actions.

### Target assessment CLI transport

`target-assess request.json` reads the existing bounded repository-local JSON
input, including an optional exact `sourceTaskId`/`sourceAttemptId` pair, starts
the registered assessment, waits for settlement and prints the full
retained record with its currentness projection. Waiting is mandatory for this
command in both local and `--url` modes, so closing a one-command local service
cannot cancel its newly started assessment. `target-assessments` lists retained
records; `target-assessment-show id`, `target-assessment-wait id` and
`target-assessment-cancel id` expose the corresponding read, wait and cancellation
actions. Remote wait polls the existing cached GET detail at the established
250 ms interval; it does not create a new proof or compute a verdict.

Start and wait commands exit 0 only for a completed, currently eligible assessment;
pending, failed, stale, interrupted or otherwise unavailable completion exits 1
while retaining and printing its distinct result. List, show and successfully
settled cancellation are inspection/control operations and exit 0 independent of
the historical verification outcome. Errors retain the existing CLI error path.
The local adapter uses the existing service startup admission and close lifecycle;
remote commands use the existing loopback capability transport. Both preserve
exact request replay and report the same service-owned identities and separated
verdicts, without CLI-owned assessment, role selection or private proof dispatch.

### Target assessment Board consumer

The existing target controls expose an explicit reviewed verification-source
selector when creating a target. Its value is the retained review id, submitted
as `targetReviewId`; display the candidate contract digest and version-owned
candidate digest separately. Changing the target contract clears an incompatible
selection. Refresh never selects a latest or passing review on the user's behalf.
Leaving this selector empty preserves standalone legacy creation, visibly without
target verification authority. Saved targets display their immutable
`targetVerification` and `acceptedVersion` pins read-only, separately from the
accepted mapping revision. Missing legacy pins remain missing; neither the Board
nor a later refresh upgrades them.

Assessment requires a separately and explicitly selected retained source attempt;
show its captured HEAD and runtime identity from the public run snapshot. Display
repository identity only from an already public assessment runtime tuple for that
exact source attempt with no task namespace; otherwise label it unavailable before assessment, never
infer it from checkout paths or another reference. The source selector starts
empty and refresh preserves the user's selection without choosing the latest or
green attempt. Start submits only a new request id, saved target id, exact displayed
allocation revision and selected source attempt id to the existing assessment HTTP
API. The service determines reference availability, authorization and producer
selection. Cancellation addresses the selected running assessment. Start, cancel
and read failures remain visible rather than rendering successful or empty evidence.

The source controls also offer an explicit task mode, separate from the existing
run selector and the agent panel's task history. A task choice uses the public task
summary list; its attempt selector starts empty and is populated from that exact
public task detail. Selecting a task never selects its latest or passing attempt.
Display retained attempt phase/outcome and available full/runtime/verification/
execution identities as metadata, not source availability. Repository identity
comes only from an already public assessment tuple matching both task and attempt;
otherwise show unavailable. Start adds exactly `sourceTaskId` and the selected
`sourceAttemptId` to the existing request. The service alone decides whether that
source remains authoritative. Inspecting assessment history cannot alter these
new-request selections. A selected task absent from the current summary window
keeps its selected id with an unavailable indication, never a replacement.

The Board owns one shared task-detail read for the agent panel and source picker.
The semantic key is task id and its exact public summary signature. Concurrent
consumers reuse the same pending read and completed detail; review-record reads
remain separate and are not a source prerequisite. Retention is bounded to the
two currently selected consumer task ids and this adapter lifetime. A changed
signature replaces that id's entry; failed reads are evicted so the same selection
can retry. Each consumer commits its signature only after a successful response
that still matches its selected id and summary generation. A late response cannot
overwrite a newer task, attempt selection or summary. Retirement aborts all reads
and discards retained detail. Unchanged refresh preserves source controls and
focus, while actual summary changes refresh metadata once without choosing an
attempt or granting authority. Formal browser counts cover same-key sharing,
changed-key reads, failure retry, stale responses and retired consumers.

Retained assessment history and details come from the cached service projections.
Display current contract verification, each bounded work and its prerequisites, and full
target integration separately, including named blockers, slot progress/reasons,
source/verification identities, currentness and eligibility. Historical verdicts
remain visible when stale; eligibility does not accept a target or alter accepted
history. Selecting a saved assessment is inspection only and must not change the
source or review selections for a new request. Missing pins are explicitly
unavailable; missing, unknown, pending and failed observations never appear passed.

Polling continues while an assessment is running, including gaps between producer
attempts. Consume the retained list's full record/projection without a redundant
detail fetch or client reassessment. Unchanged responses preserve work controls,
draft fields, focus, selected source/review and canvas selection/viewport; changed
assessment presentation is confined to its own surface. Target retirement aborts
requests and removes listeners through the existing adapter lifecycle. This
consumer does not relax work-admission prerequisites or expose private role-proof
dispatch. Formal browser cases use real captured source, reviewed references and
runner evidence, and retain inspected screenshots from the same served Board for
desktop, tablet and narrow layouts.

### One source and distinct verification contracts

Every participating producer must bind the same repository, captured runtime
file inventory and content digests, and Git integration identity. Git HEAD alone
cannot identify dirty captured source. Accepted and developing contracts can have
different mapping, architecture, configuration and report identities; each
evidence record must match its own admitted verification contract while binding
the same captured runtime source. The source owner supplies that runtime identity;
this assessor cannot derive equivalence by deleting fields from a full snapshot
digest or trusting a caller's equality claim. Existing snapshot digests and
historical evidence are preserved. Evidence without the required runtime identity
is unavailable for a new assessment until a new producer run supplies it.

Required producers must settle before a result can pass. Missing, skipped,
duplicate, malformed or mismatched observations are unknown, with blockers;
confirmed obligation failures remain visible even alongside unavailable evidence.
A failure cannot be hidden by a second task, another producer or a later PR's
green status. Reassessment against a new source is a distinct result and preserves
the earlier result. Different sources, target revisions or accepted revisions
never combine into one integration pass. An assessment selected against a changed
source, allocation or accepted revision is stale; historical results retain their
original verdict and identity instead of being relabeled as current.

### Runtime identity producer contract

The source owner preserves the bytes-only `runtimeSource` format 1 contract:
`digest` remains SHA-256 of the exact `JSON.stringify(files)` bytes. Package
scope is carried separately by `runtimeAuthority` format 1. It binds the
admitted `contractScopeDigest`, architecture-ordered step closures, a sorted
canonical package inventory, a sorted deduplicated package-name union and its
own payload digest.

Capture resolves each selected step's public `@asyra/<name>` package through
the root `packages/*` workspace declaration. The package manifest name,
`repository.directory`, public `exports["."]`, regular non-symlink
`src/index.ts` entry and non-private status must agree. Only
`dependencies` entries using `@asyra/*: workspace:*` extend the closure.
Internal optional or peer dependencies, non-workspace internal ranges, missing
or spoofed paths, ambiguous packages and cycles reject before any destination
write. The actual Factory closure is Factory, Reactive Events, Persistence and
Utils; collaboration adds Collaboration; UI Context resolves UI Context, Scene
Tree, Selection, Props Manager, Reactive Events, Persistence and Utils.
External packages such as Lodash and RxJS never become captured aliases or
owners.

The runtime inventory contains each selected package manifest and every regular
non-`__tests__` file below its `src` directory, plus root package/lock and
verification roles in the full snapshot. Discovery caches manifest and source
bytes so every unique path is read and fingerprinted once, and those bytes are
reused for capture. Before writing, capture re-admits the cached contract and
checks both contract digests, every closure, regular-file rule, role overlap and
destination canonicality. Verification roles remain outside `runtimeSource`;
overlap rejects rather than silently excluding a runtime file.

Each runtime manifest entry has exactly `path`, `size`, `digest` in that key
order: a repository-relative slash path, captured byte length, and lowercase
SHA-256 of the bytes. Sort entries by code-unit path order, reject duplicate or
missing entries, and hash UTF-8 `JSON.stringify(files)` with SHA-256 for `digest`.
The owner constructs this once from the captured inventory without rereading
source. The trusted service binds the existing repository identity and snapshot
HEAD alongside this digest; the digest alone cannot equate repositories.
Old full snapshot digests remain unchanged and are not migrated into this field.

Execution configuration remains an authoritative verification input, not an
ignored difference. Every producer binds its full snapshot digest, admitted
contract/mapping/architecture identities, configuration digest, lockfile digest,
scenario and runner environment in addition to `runtimeSource.digest`. The
accepted contract's required execution configuration cannot be replaced by the
target's configuration. Different accepted and target test/config files are
permitted only under their separately admitted contracts; unknown configuration
or runtime resolution outside the captured closure blocks verification. Equal
runtime digests alone do not make a producer eligible or its result passing.

`capture-proof-source` owns construction and immutable manifest validation.
`execute-proof-run` copies the supplied runtime digest into its existing runner
identity as `runtimeSourceDigest`; it neither rediscovers files nor substitutes
a digest. `assess-proof-evidence` verifies that identity against the supplied
snapshot, alongside every existing provenance check, and retains the runtime
digest with its completed evidence. Its retained-evidence admission applies the
same binding before another owner can consume that evidence. A missing,
unsupported-format or mismatched new identity can never pass target assessment.
New runner, evidence, service-task and target identities retain
`runtimeAuthorityFormat`, `runtimeAuthorityDigest` and
`contractScopeDigest` alongside `runtimeSourceDigest`. Existing records
without their own `runtimeAuthority` retain the fixed legacy Factory
`sourcePackages` and runtime-path checks. Reloading today's contract cannot
synthesize authority, widen their closure or make them eligible for new
non-Factory work. New malformed or partially present identities reject.

Implement and prove the source, runner and evidence producer handoffs before
implementing `assess-target-source`. Formal tests must bind real captured bytes
through the registered runner and existing assessor: changing runtime bytes,
package metadata or lockfile changes runtime identity; changing only separately
admitted verification inputs preserves runtime identity while changing the full
verification identity. Missing/forged runner bindings fail. Owner unit fixtures
can cover negative cases but cannot establish producer readiness or replace this
integration proof. No downstream consumer may hash a filtered full manifest as a
substitute for the source owner's artifact.

### Frozen verification source

The source owner also constructs `verificationSource` from the same captured
manifest. Format 1 contains `contractDigest`, `mappingVersion`,
`architectureVersion`, `roles`, `files` and `digest`, following `format` in that
key order. `roles` has exactly `manifest`, `architecture`, `spec`, `test`,
`configuration`, in that order, mapped to the corresponding paths of this
admitted contract. These five paths must be distinct canonical repository-relative
slash paths and must not overlap the runtime inventory. Reject aliases, duplicate
roles or paths and caller-provided replacement inventories. `files` contains
exactly the five captured entries with the same canonical path ordering and
`path`, `size`, `digest` shape as runtime entries. Hash the UTF-8 JSON serialization
of the canonical object before adding its `digest` field. This binds role-to-path
relationships, each byte fingerprint and the admitted contract identities.

Construction performs no additional source reads and makes no admission claim.
Source-owner validation requires the complete full snapshot manifest and its
original digest, the bound runtime identity, the exact admitted contract and the
exact verification projection. `validateSourceSnapshot` returns the detached
immutable runtime and verification descriptors after that one admission; it does
not read source again. Historical absence of `verificationSource` yields no
verification authority. Present malformed or unsupported descriptors reject;
neither a caller's digest nor current checkout files can complete them.

The descriptor is not the bytes and is not, by itself, a replayable bundle. A
service-owned attempt identity and full snapshot digest must locate the retained
immutable source tree and manifest. The version owner must retain the exact
verification descriptor reference, contract identities and attempt/full-source
identity in the reviewed version; they participate in its existing candidate and
exact-base decision fingerprints. Retain referenced source artifacts for that
version's lifetime. Missing or tampered artifacts make new assessments unavailable;
never replace them from a mutable checkout or rewrite the accepted history.
A historical version without sufficient recorded verification-byte authority
remains readable but cannot authorize a new authoritative producer. Recovery may
use an already recorded immutable source identity only when its existing evidence
actually binds all required bytes; matching contract or selector names alone does
not establish configuration authority.

Later source composition reads each selected runtime entry from its source-owner
snapshot and each verification entry from that version's own retained bundle,
checks actual bytes against every entry, and creates a new immutable snapshot.
It preserves the selected runtime digest while producing its own full snapshot
and execution-configuration identities. Missing entries are errors, never current
checkout fallbacks. Accepted and target producers may have genuinely different
verification test/configuration bytes while sharing the selected runtime; formal
positive cases must execute both through the real runner and evidence owner.

For ordinary verification, `composeSource(repositoryRoot, runDirectory,
runtimeInput, verificationInput, contract)` consumes two service-owned inputs.
Each input has `{sourceRoot, admission}`: `sourceRoot` is the fixed `source/`
child of that trusted attempt directory, and `admission` is the service-owned
artifact with its repository, attempt, HEAD and full-source tuple. It binds that
location to its already admitted source artifact; the verification artifact includes its admitted
verification descriptor and actual execution configuration. Neither input is a
client-selected directory or replacement manifest. Both belong to the same
authorized repository, although their attempts, HEADs and full source digests may
differ. The output HEAD comes only from the selected runtime source. The supplied
contract is the exact contract of the selected verification bundle.

Before composition, require ordinary configuration authority: the verification
artifact's actual configuration digest equals its descriptor's configuration
entry. Generated or derived configurations without their complete declared
execution closure are rejected, never stripped or relabeled as ordinary. The
source owner reads the selected runtime inventory and exact five verification
entries from those retained trees, checks safe paths, regular files, absence of
symlinks, byte sizes and hashes, and copies each verified entry once. No mutable
checkout read completes missing input. No cross-request byte cache is introduced.

Return a snapshot only after its full output manifest is complete. Construct its
descriptors from the verified bytes; its runtime digest must equal the selected
runtime artifact and its verification digest must equal the selected bundle.
Runtime supplies package metadata and lockfile, while verification supplies its
own configuration and contract metadata. The new full digest binds both. Failure
returns no usable snapshot and must prevent runner dispatch; a partial output is
never evidence or a source fallback. The output follows the existing runner and
evidence admission contracts. This source-owner operation alone does not select
versions, publish service assessment requests or grant baseline acceptance.

`verifyRetainedSource(repositoryRoot, input, contract)` applies the same source
owner checks without constructing another snapshot. It consumes the same trusted
`{sourceRoot, admission}` input, requires canonical absolute roots and the fixed
attempt location, and verifies the complete ordinary runtime and five-role
inventory against actual retained bytes. It reads each entry once, writes no
files or directories, returns `undefined` on success and throws on failure.
The service retains its original immutable admission artifact; this operation
does not create a persisted verified flag or a substitute source identity.
Its success supports only that reference-admission handoff. Later composition
still checks its actual input bytes again. Shared byte-validation logic must
preserve the read-only path and composition's existing no-overwrite and
non-aliasing guards; UI reads and request replay invoke neither operation.

These five roles do not enumerate all execution inputs. Candidate-generated
configuration and bootstrap files retain their existing full snapshot and derived
execution-configuration binding. A five-role descriptor cannot authorize arbitrary
wrappers or override that provenance. Composition and candidate handoff must bind
those generated inputs through their declared owner before claiming replayable
verification authority. The initial source constructor/validator slice does not
activate version retention, composition, service assessment or baseline acceptance.

### Derived execution source

For workspace runtime authority format 2, fixed generated execution roles live
under `.flow-proof/` inside the captured source tree. This keeps generated
configuration outside declared workspace runtime roots, including flows of the
Inspector tool itself. The source owner supplies the exact role selection to
the runner; arbitrary caller paths remain invalid. Retained authority format 1
keeps its original generated role locations and byte validation.

For scoped authority the source owner defines
`contained-native-typescript-v2` for the candidate verifier's generated
configuration and parent-watch bootstrap.
`createDerivedExecution({sourceRoot, verificationSource, runtimeAuthority})` consumes a
completed source-owned five-role descriptor and the trusted candidate/service
owner's canonical absolute attempt source directory. It generates UTF-8 content
for exactly `tools/flow-inspector/control-plane/candidate-config.mjs` and
`tools/flow-inspector/control-plane/candidate-bootstrap.cjs`, preserving the
existing native TypeScript transform, single thread, disabled dependency optimizer
and parent-process watchdog behavior. The configuration imports the original
configuration role by its exact absolute file URL. Callers cannot supply policy
text, generated paths, role overrides, digests or replacement contents. The return
is a detached frozen `{files, executionSource}`; each generated file has `path`
and `content`. Construction is pure and confers no source admission or execution
success. Path shape checking is not filesystem authority: its upstream owner
must supply the already containment-checked attempt location, never a client path.
For scoped generation, the authority object itself must have been admitted in
the same process lifetime by capture or by complete actual-byte and manifest-graph
revalidation. Serialized or cloned descriptors carry no private admission and
must repeat that source-owner revalidation before they can generate aliases.

The scoped `executionSource` payload has `format: 2`,
`policy: 'contained-native-typescript-v2'`, `verificationSourceDigest`,
`runtimeAuthorityDigest`, `roles` and `files`, in that order. Its generated
configuration contains one exact alias per authority package, mapping the public
package name to the captured `entryPath`; it never falls back to `dist` or
changes the legacy Factory fixture. The two roles are `configuration` and `bootstrap`,
in that order, mapped to the fixed paths above. Entries use canonical path order
and exact `path`, `size`, `digest` fields for the generated UTF-8 bytes. Append
`digest` as SHA-256 of the UTF-8 canonical payload JSON. The original configuration
bytes remain bound by the verification descriptor and full source manifest;
the derived descriptor never replaces that identity. Different source-directory
URLs produce different generated bytes and execution identities, without path
stripping or inferred equivalence. A future policy change needs its own explicit
identity and compatibility contract, not reinterpretation of a saved policy.

`validateSourceSnapshot(snapshot, contract, fullFiles, executionContext)` admits
a present `executionSource` only after the same single full-manifest, runtime
and verification admission. `executionContext.sourceRoot` is supplied separately
by the trusted owner for that exact attempt; do not trust `snapshot.sourceRoot`,
which durable records omit. A missing or noncanonical trusted location cannot
grant derived authority. Reconstruct the fixed generated bytes from that location
and the admitted original verification descriptor, then require exact generated
entry equality with the full manifest, exact descriptor equality and
`snapshot.configurationDigest === executionSource.digest`. The full inventory
must be exactly the union of admitted runtime, five verification roles and these
two generated files. Generated roles cannot overlap each other, runtime paths or
verification roles. Missing, extra or changed execution inputs, present-null
descriptors, unsupported policies, old verification identities and unbound full
manifests reject admission. Return the detached frozen admitted execution
descriptor with the existing source descriptors. No source files are read or
written and no full/runtime/verification admission is repeated for this branch;
formal hash-work counts distinguish those computations from generation of the
two new byte fingerprints and the execution payload digest.

Historical absence remains readable with format 1 and
`contained-native-typescript-v1`, without new derived authority or relabeling
of historical configuration digests. The ordinary
composition and retained-reference byte APIs continue rejecting derived execution
configuration; descriptor presence does not make it ordinary or replayable.
This source-only constructor/admission slice does not wire candidate, runner,
service or version consumers. Before that producer chain can be declared ready,
the candidate owner must write these exact generated bytes, the real contained
runner must demonstrably use this configuration and bootstrap, and evidence must
bind their actual execution identity. Existing OS containment, trusted runner and
dependency environment, post-run integrity, cancellation and deadline evidence
remain required; generating or admitting a closure proves none of those outcomes.
Later retained admission/replay must use the same exact trusted location and
validate actual retained bytes at its declared lifetime, without UI recomputation.

### Contained derived proof execution

The runner owner provides `runContainedVerification(options)` for a trusted
caller that has selected a source-owned derived snapshot at its fixed canonical
attempt `sourceRoot`: `snapshot.sourceRoot` must equal the canonical
`runDirectory/source`, with the canonical run directory inside the trusted
repository. Missing locations, aliases and path mismatches reject before dispatch.
It consumes the same repository, run directory, snapshot,
admitted original contract, registered scenario, flow inventory, deadline,
cancellation signal and spawn observer as `runVerification`. The new entry point
has no caller-provided process runner, executable, argument, configuration or
sandbox-policy override. It requires an own non-null execution descriptor with
format 2 and policy `contained-native-typescript-v2`, the source owner's two fixed
configuration/bootstrap roles, an exact original verification digest link,
with runtime authority format 1 or 2 selecting roles through the source owner's
fixed selector (including `.flow-proof/` for workspace authority),
`runtimeAuthorityDigest` link and
`configurationDigest === executionSource.digest`. Missing, partial or unsupported
closure inputs reject before dispatch; ordinary execution is not a fallback.

These checks consume upstream completed identities; they do not regenerate the
source policy, hash descriptors or read source bytes to admit them again. The
caller remains responsible for full source admission and the applicable actual
byte checks at its owner boundary. The runner uses the descriptor's generated
configuration, the captured bootstrap, the existing native TypeScript loader and
the canonical source tree as working directory. Its existing OS sandbox denies
ambient network and candidate source writes, permits only the existing dependency
and system read boundaries, and confines runner output to the controlled attempt.
Unavailable OS containment fails closed. The existing process-group settlement,
parent-death guard, bounded output, deadline, cancellation and spawn observations
remain in force; the existing runner report and full/runtime/configuration identity
are returned unchanged in `artifact:proof-runner-result`.

The sandbox process strategy and containment availability check have one owner in
`runner.cjs`; existing candidate exports may forward those functions for direct
consumer compatibility. The candidate and service callers migrate in separate
owner slices. Execution does not establish source validity after an untrusted
process has run: each publisher still performs its required post-run actual-byte
check before publishing usable source or evidence. This shared runner entry point
alone does not enable task-source selection, retained target assessment or
acceptance.

### Derived source composition

`composeDerivedSource(repositoryRoot, runDirectory, runtimeInput,
verificationInput, contract)` composes an execution snapshot under the scoped
`contained-native-typescript-v2` source policy. Both inputs retain the
trusted `{sourceRoot, admission}` boundary: canonical repository and attempt
location, with the owning service's exact attempt UUID, repository, HEAD, full
source digest, contract/mapping/architecture identities, actual configuration
digest and completed source-owned descriptors. A derived runtime admission must
already bind its runtime, original verification and execution descriptors to its
full snapshot through `validateSourceSnapshot` with the trusted location. A
candidate verdict is not that admission artifact. The task-to-service tuple
handoff remains a separate consumer prerequisite; callers cannot confer it by
providing paths or claiming their object was admitted.

Scoped runtime input requires scoped verification input of the same format.
Owner transfers may change contract scope and step closures: first validate the
runtime's original authority and execution binding, then derive the selected
verifier's authority from the already fingerprint-checked current runtime bytes.
The derived authority must preserve every captured package record, source-input
declaration, entry and package union. Missing owners/dependencies or changed
source declarations reject; composition never fetches additional checkout files
or copies historical runtime files. The verifier retains its original five-role
identity and the runtime retains its bytes-only identity. Rebinding adds no file
reads or hashes. Mixed scoped/legacy inputs reject.
Two legacy inputs preserve the fixed Factory format-1 composition and cannot
gain package authority. Runtime package bytes and manifest identity always come
from the runtime input.

Only this derived composition API may consume a runtime admission with an own
`executionSource` field. Ordinary `composeSource` rejects that presence, including
null or malformed values. Never remove the descriptor to send untrusted candidate
runtime through an ordinary producer. In both APIs the selected verification
input must be the exact original ordinary five-role bundle: its actual
configuration digest equals the original configuration entry, and an own
execution descriptor is rejected rather than stripped or treated as equivalent.
The supplied contract belongs to that chosen bundle. Runtime supplies only its
admitted runtime inventory, HEAD, package metadata and lockfile; its previous
verifier and generated files are not copied into the new proof.

The source owner verifies each selected runtime or verifier entry's actual bytes
once through its shared safe-path, regular-file, size and digest boundary, and
copies it once. Generate the two fixed execution files for the new trusted
source directory, preserving their original verification descriptor binding.
Reuse the generator's entry sizes and digests in the complete output manifest.
The new runtime and verification descriptors must match the selected identities;
configuration identity is the new execution digest, and the full snapshot digest
binds the complete new inventory. Different source locations produce different
execution identities; never equate them merely because the original verifier
is unchanged. Producer descriptor construction and full hashing are distinct
from the subsequent consumer's one combined source admission; tests count actual
input reads/hashes and generated fingerprint reuse separately.

Both APIs preserve fixed output containment, immutable no-overwrite behavior,
input/output non-aliasing, readonly files and failure without a usable returned
snapshot. Partial output is not an artifact or fallback. Ordinary composition
retains its previous behavior for ordinary inputs. This source operation does
not execute code, establish containment, grant retained replay or authorize
accepted baseline changes. Production service/evidence/target consumers must
separately admit these exact identities and always use the contained runner for
candidate runtime. Source tests use real distinct accepted/target verifier bytes
through that runner and direct evidence; they do not declare service integration
or full runtime coverage complete.

### Retained snapshot byte verification

`verifyRetainedSnapshotBytes(repositoryRoot, sourceRoot, fullFiles)` is the
source owner's read-only byte check for the complete retained snapshot manifest,
including runtime, original verification roles and generated execution files.
The task owner supplies the fixed canonical attempt source directory within the
repository; it must not derive authority from a saved path. Require a canonical
absolute `source` root and use the existing source entry boundary to reject
unsafe paths, symlinks, nonregular files, missing bytes, size differences and
fingerprint mismatches. Read and hash each actual entry exactly once, including
all runtime and metadata entries, with no writes or checkout repair.

Success returns `undefined`, not an admitted descriptor or a verified flag. This
helper does not reconstruct or validate full/runtime/verification/execution
identities and cannot establish complete inventory or replay eligibility by
itself. The retained task consumer must separately pass that same full manifest,
its three descriptors and the fixed trusted context through one combined direct
evidence admission in the same startup lifetime. Cache only the completed task
admission result; ordinary reads and replay do neither operation again. Existing
ordinary composition and reference byte APIs keep rejecting derived execution.

The candidate producer and this byte helper are dependencies of the retained
task owner correction: the existing real passing task restart case must become
green after exact retained descriptor/context reconstruction. Completing either
producer alone does not close that restart requirement.

### Direct derived evidence admission

The evidence owner's `assessEvidence` accepts an optional seventh
`executionContext` argument only for direct derived snapshots. The trusted
candidate owner supplies its containment-checked canonical attempt source
location; this is not a client path or a saved snapshot field. Presence of the
snapshot's own `executionSource` field always requires derived admission,
including present-null and snapshots missing runtime identity. Call the source
owner's `validateSourceSnapshot(snapshot, contract, snapshot.files,
executionContext)` exactly once and reuse its admitted runtime descriptor for
existing runner/source/configuration comparisons. Missing context, full manifest,
required descriptors or invalid generated closure makes evidence non-passing;
confirmed assertion failures remain visible. The evidence owner neither defines
generation policy nor reads source bytes. Actual generated-byte use and post-run
integrity remain candidate producer obligations.

The sixth `sourceAdmission` argument remains a service-owned source admission
artifact. A runtime-only tuple cannot admit derived execution. The complete
derived service artifact follows the handoff below; the seventh context cannot
replace missing authority on that path. Retained derived evidence requires that
complete artifact rather than a saved path or a reconstructed context. Historical
absence preserves existing ordinary and legacy behavior. Neither evidence alone
nor descriptor presence grants retained replayability.

### Source identity and verification outcome

`assessSourceEvidence` accepts the same inputs as `assessEvidence` and returns
`{ evidence, source }`. Both APIs use one common evaluation; `assessEvidence`
keeps its existing evidence-only return shape. A failing assertion, incomplete
report or runner failure does not itself invalidate the source identity. A valid
source never implies passing evidence, work completion or acceptance.

In this slice, `source` is produced only for a direct derived snapshot whose
full source admission succeeds. Ordinary, historical and supplied service-artifact
paths return `source: null`; they do not reconstruct a second authority. The
source envelope has exactly `sourceRoot`, `head`, `sourceDigest`,
`lockfileDigest`, `contractDigest`, `mappingVersion`, `architectureVersion`,
`configurationDigest`, `runtimeSource`, `runtimeAuthority`,
`verificationSource` and `executionSource`. Its location comes only from the
trusted seventh context.
If the snapshot carries `sourceRoot` it must match that location. The remaining
identity values come from the admitted snapshot and contract, and the three
frozen descriptors are forwarded directly from the source owner's completed
combined admission. Freeze the detached envelope; do not clone, rehash or
revalidate those descriptor outputs. Missing context, malformed closure or
failed admission yields no source and preserves non-pass evidence, even if the
report claims success. The source envelope contains no case status, service UUID
or persistent verified flag.

This evidence-owned envelope separates the completed source-owner result from
assessment outcome; it does not attest that source bytes remained unchanged
through execution. The candidate publisher uses
`produceCandidateProof` to return `{ verdict, source }`. A non-null source is
published only after its actual contained runner settles and its existing
post-run integrity check succeeds.
That check is independent of assertion outcome: a failed or partial proof may
still have an intact admitted source. Integrity failure removes the source
output and remains visible in the verdict. `verifyCandidate` retains its existing
verdict-only API through one call to the same producer. The producer invokes
`assessSourceEvidence` once and forwards the exact admitted source envelope after
checking actual post-run bytes once per intact entry; it does not reconstruct or
rehash descriptor identities. The non-null output is `artifact:candidate-proof-source`,
which feeds the task handoff contract below; its task/cache implementation is the
next bounded slice. Neither `verdict.json` nor saved task verdicts acquire an
authority flag or a duplicate source envelope.

The task owner's [private source handoff](AGENT_EXECUTION.md#private-candidate-source-handoff)
adds exact task, attempt and repository authority only from the controlled live
producer output or a completed retained source admission. Passing, failed and
partial proof outcomes remain separate from source availability. Public JSON and
saved verdicts alone cannot create its cache. Later composition still verifies
the actual bytes it selects; these source outputs do not enable contained target
production or acceptance on their own.

### Derived service and evidence admission

The trusted service selects `directory/<run UUID>/source` as the exact source
location and `directory/<run UUID>/source-manifest.json` as its retained manifest;
no client or saved snapshot path selects either. For a derived snapshot, require
its exact stored source contract and all three descriptors. Admit the complete
manifest once through `validateSourceSnapshot` with that separately supplied
fixed source context. Independently verify every actual output-tree entry once
through `verifyRetainedSnapshotBytes`, both at initial live admission and startup.
The non-completed retained-byte-unavailability rule in
[task source target production](#task-source-target-proof-production) preserves
error history without an admitted source; completed and live admission stay strict.
Only after both succeed may the private admission map publish its immutable
artifact. Live output-tree verification does not repeat composition's reads from
its separate retained input trees. Ordinary live source admission keeps its
existing no-source-read behavior.

The artifact retains the existing exact repository, attempt UUID, HEAD, full
source digest, runtime/verification descriptors, contract, mapping, architecture
and configuration identities, plus the admitted `runtimeAuthority` and
`executionSource`. Its execution
digest equals actual configuration identity, and its original verification digest
equals the verification descriptor's digest. Cached admission requires identical
source contract, complete descriptor values and execution-field presence; removal,
replacement or mismatch invalidates the artifact. No persisted verified flag or
public recomputation is introduced. Startup performs the operations once per
attempt and lifetime; reads and exact replay consume only completed private
admission. Actual-byte failure does not leave a usable cached artifact.

A newly produced derived snapshot is persisted as attempt `format: 3` when
its complete source identity is published; ordinary attempts remain format 2.
Format 3 requires its source contract definitions and the three legacy source
descriptors, plus `runtimeAuthority` whenever scoped execution format 2 is
present, including for interrupted or failed records after source publication.
The store accepts only formats 1, 2 and 3, retaining all existing versioned
identity and completed-evidence checks for format 3. Source-owned admission still
validates descriptor contents; store shape checks do not grant source authority.
Missing or unknown formats reject. Historical formats 1 and 2 stay unchanged on
load; descriptor presence still selects the new validation path. Format 3 may
never fall back to historical admission when its fields are removed. This covers
missing-field downgrade, not adversarial rewriting of the entire trusted local
record and its outer format into a valid historical record. Public currentness
and retained evidence preserve versioned checks for both formats 2 and 3.

On raw or retained evidence's service-artifact path, an own `executionSource` on
either snapshot or artifact requires it on both. Reject null, malformed, partial
or one-sided presence. Consume only the already admitted immutable artifact:
compare the scoped authority and all three source descriptors,
repository/attempt/full source/HEAD/lock binding,
contract/mapping/architecture and configuration identity, including the two
execution digest relationships above. Do not rehash source or reconstruct
policy, and do not use the direct seventh context to repair this path. Existing
runner identity comparisons remain necessary. For a completed retained derived
record, require the artifact attempt UUID to equal the record ID and the supplied
contract to match that record's own source identity; the historical wrong-contract
early return cannot bypass these checks. Genuine absence on both sides preserves
ordinary and historical validation.

Evidence-owner tests may consume a tuple built from true captured/composed bytes,
actual contained runner observations, source byte verification and full source
admission before the service consumer is wired. That is bounded consumer evidence,
not completed service integration. Production derived target composition must
still be wired to the contained runner and post-run source integrity check in its
own producer slice. Execution is a separate validity boundary: a failed post-run
check invalidates admission and cannot produce passing evidence. This contract
does not allow an ordinary producer to run candidate runtime, nor does it grant
baseline acceptance by itself or complete the plan's full runtime coverage.

### Source admission in the local service

The service admits a new runtime source once for each attempt and immutable
snapshot identity, before runner dispatch or raw/retained evidence assessment.
This admission depends only on the trusted attempt and captured source; completed
evidence is consumed later for persistence and projection and is never an
admission prerequisite. For an ordinary live capture it passes the already captured
complete file manifest to the source owner's admission API; it does not reopen
the manifest or source files. On restart it reads `source-manifest.json` once
from the service-owned attempt directory selected by the validated attempt UUID.
The saved `manifestPath` never selects that read. The existing safe-path,
regular-file, two-megabyte artifact bound and full snapshot fingerprint checks
apply before the source owner validates the runtime inventory against it.

A successful admission retains an immutable artifact binding attempt UUID,
repository identity, HEAD, full snapshot digest and the validated runtime source.
This artifact lives with the service's admitted attempt records and is discarded
on close. A changed attempt source identity cannot reuse an earlier admission;
failed admission leaves no usable artifact. The service passes the same admitted
artifact to raw and retained evidence admission. It is not a client-supplied pass,
new persisted conformance flag or source identity reconstructed by a projection.
Direct proof assessment with a complete captured snapshot can instead invoke the
same source owner at its own admission boundary. Retained proof without a full
manifest or a service-admitted artifact cannot gain new runtime conformance.

For new proof attempts, the service retains `sourceContract: {definition,
architectureDefinition}` from the contract it already admitted before capture.
This is server-owned attempt data, never a client contract selector. Live capture
uses that same admitted contract. Restart restores it through the contract owner
and checks the reconstructed contract digest, mapping and architecture identities
against the attempt and snapshot before source admission. The contract owner is
the only authority for interpreting the saved definitions; a stored admitted flag
or another version with a matching selector cannot replace that admission.

Presence is determined with `hasOwn(sourceContract)`. Present-but-null, malformed
or conflicting material rejects admission. Attempts interrupted or failed before
a snapshot is produced remain readable with no source authority; absence of an
unproduced artifact is not a completed pair mismatch. Once capture has produced
a snapshot, a new capture must pair this contract with its verification descriptor. With the pair present, the service calls
`validateSourceSnapshot` once for the complete full manifest, obtaining both
runtime and verification descriptors without a second runtime validation. Its
private immutable artifact additionally binds the admitted contract identities,
verification descriptor and snapshot execution `configurationDigest`; changed or
removed members invalidate the whole artifact. The existing live zero-read,
restart one-manifest-read and read/replay zero-validation requirements apply to
this combined admission too.

Historical attempts without `sourceContract` may retain their prior runtime-only
admission and readable evidence, even if a verification descriptor was recorded.
Their verification authority is unavailable: that descriptor is not declared
valid and cannot supply a version reference or authorize a new producer. Do not
repair missing authority from the checkout, a latest review or an arbitrary
contract with the same digest. This compatibility path does not turn a malformed
present new contract into historical absence, nor weaken runtime admission.

Combined manifest admission establishes descriptor binding, not the continued
availability or integrity of retained source-tree bytes. Before publishing a
replayable version reference or composing another producer, the source owner must
validate the retained execution inputs at the service-owned attempt location.
The manifest and source tree remain pinned by existing attempt retention; no new
cleanup action may discard a referenced bundle. This admission slice alone does
not enable version references, target review resolution or source composition.

Records with no `runtimeSource` retain their existing standalone behavior and
cause no new manifest read. Present-but-null, malformed or unsupported identities
are not historical absence. Current missing or corrupt source artifacts reject
admission; another run or a client assertion cannot repair that recorded source.
API/CLI/Board reads, request replay and unrelated state changes consume the
admitted artifact without file reads or repeated runtime manifest validation.
Formal service cases must prove live/restart counts, unchanged source identity
across replay, refusal of changed identity or unsafe/missing manifest, rejection
before runner dispatch, and cleanup after failed startup. This boundary does not
prove an independently protected store or enable baseline acceptance.

### Prerequisites and partial work

A work's required prerequisite is usable behavior on this same assessed source.
Its immutable handoff description is explanatory text, not an executable oracle.
The prerequisite and consumer steps must resolve to the target contract's admitted
architecture routes and case-backed required or bypassed handoff decisions. The
upstream promise's obligations and every applicable incoming route's proving cases
must pass on this source. An admitted bypass requires its existing reason and
case evidence; it is not a manual prerequisite confirmation. Missing or ambiguous
route coverage, unresolved references, cycles and overlapping obligation ownership
block the affected work. No natural-language inference or merged-PR shortcut
may fill a missing handoff.

An independent work can pass its promise when all its obligations and applicable
handoffs pass and accepted behavior is preserved, while explicitly pending future
obligations keep the target pending. A work whose required proof has not been requested is pending; a requested proof
with missing or unsettled evidence is unknown; failed required cases are failed.
These states describe proof execution on the selected source, not whether an
agent task ran. Already-present behavior may satisfy a commitment through current
formal source evidence without an agent task or a merged PR. Prerequisite
readiness is reported separately from the work's own evidence, and an unsatisfied
prerequisite blocks completion even when its own cases pass. Neither this result
nor PR delivery alone authorizes task execution. The initial admission consumer
enables only selected work whose current source-bound assessment passes its own
current obligations and prerequisites.

Whole-target integration requires no pending obligations, all current commitments
and their handoffs proven on the same source, and the complete current contract passing.
It exposes acceptance eligibility only. The version owner must separately enforce
an explicit authorized exact-base decision, current integration evidence and
retirement authority before any baseline mutation. This first owner slice cannot
accept a baseline or change the current version owner's decision inputs.

### Lifetime, cases and completion

Compute one detached assessment per explicit request from immutable admitted
artifacts. The action service retains the completed result for projections; reads
and Board refreshes must not recapture source, rerun raw report assessment or
rebuild target coverage. The target owner supplies coverage from its existing
revision artifact. No computed cache is introduced. Retained records without a
new assessment remain readable and confer no new readiness; target, work, task,
attempt and accepted-history identities are not renamed or rewritten.

Permanent owner tests must cover: independent partial success with pending target;
accepted regression despite passing new work; missing and duplicate evidence;
case-backed prerequisite success and missing/bypassed-route refusal; mixed-source
and mixed-contract rejection; individually passing contributions with a failing
integration; complete eligible integration without baseline mutation; changed-base
and allocation staleness; and preservation of failed historical results. Include
valid empty pending inventory and invalid empty required evidence, plus work-count
assertions proving assessment consumes completed owner artifacts without source
reads or repeated raw assessment. Existing Factory obligations remain unchanged.

The owner gate is `control-plane/__tests__/target-evidence.test.cjs`; integration
consumers later prove admission and Board/API/CLI parity. Before the full plan can
close, run the existing complete control-plane, seven-run Factory proof, static,
React, consumer, naming, lint, typecheck/build and browser gates, inspect the three
viewports, and demonstrate offline multi-PR success and integration regression.
No new model request, external test PR, required-check enforcement or provider
reconciliation is implied.

### Full-runtime multi-PR product evidence

The permanent full-runtime fixture uses a local Git repository containing the
actual public source and manifests for `@asyra/factory`,
`@asyra/collaboration`, `@asyra/ui-context` and the complete admitted
workspace dependency union. Three distinct commits change the exact primary
files declared by the architecture: `packages/factory/src/index.ts`,
`packages/collaboration/src/process.ts` and
`packages/ui-context/src/property-registry.ts`. Verification imports those
public entries from captured source, publishes a `SharedPublication` through a
Factory-owned `LocalSharedDataChannel`, observes Collaboration's settled
publication, and binds its identifier into the UI Context property registry.
Breaking either runtime handoff fails its owning case and whole integration.

One target contract revision is assessed across two allocation revisions. The
first keeps the UI Context and integration obligations explicitly pending while
Factory and Collaboration can satisfy their immutable work promises. The
second assigns the UI Context work and requires all three contributions,
current contract verification, prerequisite routes and whole-target integration on one
exact source. An accepted regression, missing prerequisite, integration-only
regression, mixed HEAD, reverted contribution or advanced source cannot be
combined with older green results. The retained successful result survives
restart without rerunning and becomes historical only after the separate
authorized target-baseline action commits the reviewed version.

The same retained assessment is projected by the service, loopback API and CLI.
The existing Board product gate projects those owner results and preserves
pending, failed, stale, eligible and accepted presentations at all required
viewports. Offline GitHub delivery tests remain a separate observation
boundary: PR state and provider checks are not accepted assessment fields and
cannot create a target result or mutate accepted history. Live external PR
acceptance remains unrun and unavailable in this deterministic evidence slice.

### Integrated target baseline acceptance

A new target assessment uses format 3 and provides `targetContract`, the complete
current-contract obligation result, alongside bounded work and integration.
Existing format-1/2 assessments remain read-only historical evidence and cannot
authorize a new baseline acceptance. Missing format, missing complete current
result, contradictory producer inventory or an injected `accepted` result reject
admission; restart never upgrades historical authority.

Whole-target integration and feature eligibility remain read-only. The user must
separately submit an exact target, assessment, request identity, reason and any
explicit retirement set. The version owner alone accepts the target's pinned
review. Before its one atomic mapping write, the service requires an authorized
actor, completed current assessment, matching target/allocation/base/version/
review/source pins, every current work and prerequisite,
no pending obligations, passing integration and passing `targetContract`. It also
requires the assessment's exact private source authority and complete retained
producer inventory. Client verdicts, task or PR status, provider green state and
generic acceptance of a target-pinned review cannot substitute.

Authorization precedes request replay. An exact authorized replay returns the
immutable decision without currentness checks, source work or a second write;
conflicting or unauthorized replay fails. The mapping revision, accepted
contract, evolution history and review status commit together. A failed temporary
write or rename leaves both disk and live service state unchanged. Restart
validates the evidence-bound decision from retained metadata, while later source
unavailability keeps accepted history readable and grants no new authority.

HTTP, CLI and Board forward only the exact selection and intent. The Board shows
target-contract conformance and eligibility before a deliberate **Accept
integrated target baseline** action, and projects the accepted decision separately
after the assessment becomes historical because the baseline advanced. Offline
formal cases use real source-, runner- and evidence-owner case results at one
captured source. Synthetic work or PR observations are labeled presentation data,
never proof. No test performs acceptance in the repository's real local store or
any external provider.

## Ordinary Test Failure Localization

The opt-in Vitest reporter observes an existing invocation without rerunning it
or changing its assertions/exit status. It consumes explicitly selected existing
version-2 proof manifests, retaining their admitted architecture and exact cases.
The initial selections are Factory transaction tests and Design Undo/Redo shortcut
tests. Shortcut observations prove App routing and awaiting only, not History replay.

The reporter records a running observation before execution and a completed
observation after settlement. Each record binds run UUID, time, Git HEAD,
working-tree mapped-input fingerprints, manifest/architecture digest, test file,
full test name and Vitest project identity. Parameterized duplicate full identities
remain ambiguous, never arbitrarily assigned. Input fingerprints describe the
observed working tree, not a captured execution sandbox or complete runtime
provenance. In-flight changes make localization stale. Missing runner reports
remain incomplete; observations never grant accepted conformance or delivery.

Every received failure is retained, including unmapped cases and suite/runner
errors. The localization owner resolves a unique file/name/project match to the
admitted case, flow, architecture step, failure owner, spec and implementation
boundary. Optional exact case implementation locations must lie in that boundary.
Missing declared source inputs make localization unavailable, not a precise
reference to a nonexistent implementation. Suite setup and hook errors retain
the original runner stack alongside the JSON report. Unavailable precision remains explicit. Missing, ambiguous or changed mappings
produce unresolved records. Failure text is original runner evidence, not an
inferred root cause. Multiple cases at one node remain separate.

The `history-replay` target maps all 14 existing Factory journal-backed History
cases to recording, rollback, staged-delivery settlement and replay owners.
The two original replay case identities remain stable. These execute real
Factory handlers; they do not establish complete App state or rendering
correctness. The manifest and isolated source config retain the same Vitest
producer, exact identity rules and immutable history. Controlled replay-order
and inverse-value faults retain eight and nine original failing cases,
respectively, without changing assertions. Complete mapping alone does not grant
an accepted baseline or conformance.

The existing `ai-execution-flow` manifest is also a default observation source.
Its 23 unchanged cases map to seven existing responsibility nodes with precise
case source locations. Its isolated config resolves declared public workspace
entries to source and rejects undeclared imports. Tests use controlled providers,
not live model calls. Capability, access-classification and canonical-evidence
faults locate compose, apply and inspect independently; combined failures retain
all three nodes. Recovery replaces current outcomes while retaining history.
These bounded cases do not establish complete model or end-user behavior.

The six existing Render ViewportLayer cases are a default observation source
through `packages/render/navigation-flow-contracts.json`. They resolve to the
existing `render-engine-boundary` target's `orchestrate-render-adapter` node
with exact ViewportLayer and relevant RenderLayer/RenderObjectRuntime locations.
The source-only config works in ordinary and captured execution, including the
public render-engine testing entry. Its recording adapter proves bounded viewport
orchestration, not concrete engine output or complete rendering correctness.
The retained-camera fault maps to `navigation.camera`; setup errors remain
unresolved execution evidence. Recovery preserves historical failures.

The four existing reusable-tool composition cases are also a default observation
source. They map to admission, registration, invocation and persistence with exact
implementation paths and sections in `TOOL_SPECIFICATION.md`. The source config
supports ordinary runs with one worker and rejects undeclared workspace imports.
Independent admission, retry-receipt identity, call-inventory and reload-inventory
faults exercise the four original assertions; combined faults retain all four
nodes. Recovery preserves historical evidence, and source-load errors do not
invent a node. These cases use injected in-memory host adapters, not live models,
actual disk durability or complete host security integration.

The 27 existing Pixi engine adapter cases are a default observation source through
`packages/render-engine-pixi/navigation-flow-contracts.json`. Their declared
investigation entry is `pixi-render-engine.ts` at `execute-render-engine`, with
sections from the same authoritative Render-Engine Boundary specification. The
source-only config resolves the public engine and testing entries, uses one worker
and rejects undeclared workspace imports. The tests mock Pixi; they do not prove
GPU pixels or complete rendering behavior. Transform-group faults locate the
engine independently of Render adapter faults on the same Inspector. Exact test
identities keep their overlapping flow/case labels distinct, and rerunning one
source cannot clear the other's unrun failure. Load errors stay execution evidence.

The 11 existing Preset vector material cases are a default observation source
through `packages/preset/navigation-flow-contracts.json`. They map to
`evaluate-vector-material` on `render-delta-update`, with exact vector, fills and
compound-fill implementation paths. The step's authority remains
`docs/ai/framework/packages/preset.md`. The source-only config supports ordinary
and captured runs through the declared public Core/Render/Utils dependency closure,
uses one worker and rejects undeclared workspace imports. The existing coverage-hit
fault locates `navigation.native`; rerunning a passing same-node sibling cannot
clear that unrun failure. Full recovery preserves historical evidence. Public
source-load errors retain their original evidence without inventing a node.
These cases prove neutral material/coverage projections and canonical-data
preservation, not GPU output or complete vector geometry behavior.

The 16 existing Preset compound coverage cases are a default observation source
through `packages/preset/coverage-flow-contracts.json` on the same
`evaluate-vector-material` node. Eight direct coverage cases point to
`vector-compound-fill.ts`; eight strategy integration cases also point to
`vector.ts` and `fills.ts`. Ordinary and captured runs preserve their original
source assertions. The existing parity fault locates three distinct evenodd
failures. Filtered nonzero runs cannot retire them, and coverage recovery cannot
clear an unrun material failure at the shared node. Full recovery preserves both
histories; source-load errors remain execution evidence. These cases cover bounded
neutral coverage semantics and projections, not GPU output or all vector behavior.

Optional case `failureDetails` retain the ordered runner-supplied error records:
name, message, stack, expected, actual and diff as exact strings. Capture these
before JSON reporter normalization, preserving file/test traversal identity and
separate soft assertions even when full test names collide. Empty strings remain
present; absent fields mean the runner did not provide the value. The original
JSON report and failure messages remain unchanged. Readers validate details when
present and preserve immutable historical absence. Board, API and CLI consume the
same retained values; the Board renders them as text without computing a diff,
executing HTML or reconstructing missing evidence. Only terminal SGR styling is
removed from the displayed diff; retained/API strings and displayed expected/actual
values remain unchanged. Suite-hook and run-level
assertion errors use optional run `executionFailureDetails` with the same fields
and runner-supplied file/project/suite context when available. Read summaries
retain their run association; the Board labels them as retained execution
failures, including historical selection, without marking a product node.

The producer atomically retains one record per run under
`tmp/flow-inspector/test-results/`. Raw reports and resolved locations are retained
together. A dedicated read projection exposes these observations through the
existing loopback service and CLI, separate from accepted proof runs. Readers
reuse admitted records until their files change; they do not rehash working-tree
sources or re-localize cases on polling. Currentness refers to the latest observed
run for an exact test scope, not continuously current source. Historic results
remain accessible, and one scope's pass cannot clear another scope's failure.
Skipped, pending, todo and unknown observations cannot retire an executed failure;
a partially executed ambiguous identity group exposes newly executed failures
alongside its prior failures until
complete execution resolves the group. Equal start timestamps retain concurrent
results instead of choosing authority by random run-id ordering.

The existing Board receives the same completed locations. One selection focuses
the matching existing architecture card and displays the test identity, mapped
owner, exact implementation location when declared, boundary, contract reference,
original reason and rerun command. It never infers mappings or overrides proof
badges. Unmapped and execution failures remain visible without a guessed card.
Static viewers remain independent; commands displayed as text do not execute.
Cross-target links carry the observation selector in a query parameter that the
existing path router preserves. The service admits exactly one valid run-id/case
selector only for a registered target-page GET; other query parameters, API
queries and mutation queries remain rejected. A historical link selects its
retained run scope.
Delayed responses cannot overwrite a newer selection, and transient read errors
remain retryable without requiring a new test execution.

Formal acceptance includes real unchanged App/Factory assertions before a source
fault, after the fault and after restoration; duplicate names/projects, multiple
failures per step, unknown tests, in-flight edits, unavailable reports, setup
errors, independent scopes and retained history; Board/machine equality and
unchanged-poll read counts. The test runner and package runtime remain their
existing owners. New result-source integrations are outside this milestone.

### Current observations and investigation summaries

The observation reader owns current test results and evidence-warning classification.
The Board separates latest observed tests, current evidence problems, and collapsed
historical warnings. A selected run is labeled as a historical observation, never
as the current working tree. Editing source alone does not establish recovery.

Without an explicit correction relation, a run warning becomes historical only
after a strictly later, completed, issue-free
invocation with the same recorded cwd, argv, environment and admitted manifest
identities/digests has nonempty, uniquely mapped, settled cases covering every
identity in the earlier run. The persisted-result lifecycle below additionally
allows validated discovery corrections across changed invocation arguments.
Skipped, stale, incomplete, unrelated, or concurrent
results cannot retire warnings. Unknown invocation scope and unreadable records
remain current evidence problems. Original records and execution details remain
immutable and available by run id. Latest case recovery retains the existing
exact-identity rules independently of run-warning retirement.

`GET /api/node-context/<run-id>/<case-index>/summary` and
`node-context <run-id> <case-id> summary` return the same version-1 investigation
projection. The existing context without `summary` remains the interaction view
for notes and actions. Summary reads include test identity/status, observed time,
current, superseded or historical status, bounded warning-recovery links and
replacement reasons, original assertion fields, validated node/specification/
implementation boundaries, and rerun information. They omit source-file inventories,
notes, action history and raw reports. Strings, error counts and command size are
bounded by a shared 16,000-byte content budget, at most three errors and ten
current references, with explicit truncation paths and an immutable full-evidence
URL. Metadata and JSON framing are additional. Oversized structured commands or
node objects are omitted as a whole, never returned as executable fragments.

Original invocation argv/environment is display-only. A separately labeled
manifest-derived selected-test command is eligible for preview only when the
current mapping resolves. Actual execution still requires the existing permission,
source-bound preview and confirmation. Summary reads never capture source or run
commands. Missing evidence, unresolved or changed mappings expose their reason
without a guessed node. Failed-case listings link directly to the summary.

Acceptance covers failure/recovery, filtered/skipped/stale/concurrent results,
unknown warning scope, corrupt records, unchanged read counts, summary truncation,
missing references, original-command distrust, API/CLI parity and a real browser
failure-to-recovery flow. No observation grants accepted conformance.

### Persisted result lifecycle

Tests publish observations without a running Inspector. Startup, refresh and CI
aggregation only read persisted evidence and never execute product tests. Version-1
result requests select exact admitted manifest case IDs before execution; optional
predecessor references bind a correction to immutable evidence. Explicit local
associations can relate already-completed discovery failures to settled successor
results. Relations require complete intended coverage, compatible mappings and
execution context, strictly later execution, matching record digests and a reason.
Unknown warning classes, partial, skipped, stale and unavailable evidence cannot
retire discovery warnings. Assertion failure after successful discovery remains a
current product failure while the preceding discovery warning becomes history.
No-tests discovery failures always require an explicit validated correction;
identical argv cannot bypass intended coverage. Post-hoc associations cannot
narrow the successor's own declared intent. Startup and refresh verify retained
attachment paths, sizes and digests, caching unchanged file admissions. Missing
or corrupt attachments produce current warnings and stale locations, never
recovery evidence; original records remain readable without mutation.
No relation rewrites original results. Complete result bundles preserve original
records and attachment bytes, reject conflicting imports and isolate CI execution
identities from local current results. Missing artifacts remain explicit. CI
projection preserves failures beyond the representative case inventory; successful
job labels cannot override failed or unresolved retained evidence.

### Design Playwright Observations

The Design functional runner may retain its original Playwright JSON alongside
ordinary observations. Its manifest declares `runner: "playwright"`, exact
repository test file, full describe/test title and project. An observation case
may declare its own canonical repository-relative `testFile`; omission selects
the manifest test file. Per-case selectors are not admitted for executable proof
contracts. Source capture includes every selected case file, and localization
compares that exact file rather than treating a manifest as a file-wide mapping.
It has no proof
scenarios; the proof runner must refuse it before execution. This is an
observation mapping, not a new accepted verification target.

Six Chromium cases in `delete-element.spec.ts` map to the existing Design
deletion responsibility: single-selection Delete, Backspace, no selection,
path-editing mode, mode enabled without an editing vector, and mode disabled
with an editing vector. The original `design.delete` identity remains stable.
The manifest owns the exact full titles, project and implementation entries.
The complete Stage A inventory adds 405 cases through
`playwright-functional-flow-contracts.json` and one separate status-toast case
through `playwright-status-flow-contracts.json`: 412 Chromium cases in total.
They cover 32 declared functional responsibilities, including distinct App and
Framework investigation entries. Per-case implementation paths identify the
asserted operation; file names alone do not determine responsibility. The product
profile is `specs/functional-failure-responsibilities.md` in the Design docs.
Conditional and unavailable cases retain their skipped/unverified status.
Expected failures (`test.fail`) retain actual failed assertions even when the
original runner exits successfully; they never establish recovery.

The existing functional shell owns both local and CI capture/finalization. It
captures before build/setup, completes on failure or interruption, preserves the
original nonzero exit status, and retains functional attachments before starting
the separate status invocation. Configuration selection is explicit and captured
before execution; functional and status reports cannot borrow each other's
mapping/configuration. Setup and unknown failures remain without invented
product ownership. A clean rerun retires only the cases it actually completes.
Adding mappings never rewrites or retroactively resolves retained history.
All retries and repeat executions remain original evidence;
a failed attempt remains visible even when a retry passes. Only a subsequent
clean invocation can clear it. Missing output, malformed results, interruption,
skips and unexpected passes cannot establish recovery. Clean guarded skips do
not imply runner failure when the remaining execution completed; skipped cases
remain unverified. Every collaboration exit settles the owned runner process
group, including descendants that outlive a successful leader, before finalizing
its observation.

Capture source and mappings before the invocation and retain CI repository,
base/head/integration/run/attempt plus original report, errors and attachment
references. Archive original report and test-results with observations in CI.
Matching fingerprints establish observed integrity, not authenticity or complete
runtime provenance. Imported observations retain their recorded architecture and
source; readers must not remap them to current code. Existing Board/API/CLI share
the same records. No CI policy, delivery permission or automatic execution is
introduced.

Original attachment references remain in the report; available file attachments
are copied once into the observation UUID directory with their size and SHA-256.
Later runs cannot overwrite them. Missing, symlinked or out-of-output references
remain explicit issues. Reports above 4 MiB (32 MiB for the collaboration producer), localized records
above the existing 32 MiB storage limit, attachments above 64 MiB each or
256 MiB total are unsupported and never become passing evidence. CI retains the
original producer output alongside observations. Source-stale passing records
cannot retire prior failures. Read-only display may remove terminal styling;
retained report/error bytes remain original.

### Collaboration and shared Framework observations

Collaboration selects its own pre-execution manifest/configuration and retains
the original report. Observation-only manifests may declare exact repository
`observationInputs` and positive bounded `minimumParticipants` per case. The
former are fingerprinted verification inputs, never product ownership. Participant
attachments contain the capture UUID, test identity, project, retry and actual
document/room/actor IDs read from the active session. Missing or mismatched
evidence remains explicit and cannot clear an earlier failure. An original joint
assertion failure maps to its declared operation, not an inferred guilty actor.
Readers expose the retained original attachments/attempts through existing
Board/API/CLI records; no reader recomputes attribution.

Existing Framework Vitest observations retain their exact selected cases. A
shared package never marks all consumers failed: only observed failures count;
passing consumers and unexecuted consumers remain distinct. Partial reruns do
not erase other failures or alter historical records.

## Node interactions

The local action service owns optional interactions on an explicitly selected
retained mapped case and its declared node. Read-only localization remains
available without invoking any interaction. GET context exposes original evidence,
append-only notes and retained action outcomes; it performs no source capture or
execution. Evidence links open the immutable original report, not a regenerated
summary. Invalid, missing or changed references cannot silently retarget notes.

Rerun preview resolves the current admitted mapping for the exact file, full test
name and project. Only the supported Vitest/Playwright adapters construct argv
from that mapping. Recorded argv/environment is display-only. Preview includes
original and current source fingerprints; explicit confirmation pins the current
fingerprint and mapping. A changed preview is rejected, while source fixes since
the original failure are supported with a fresh preview. The bounded runner
executes one selected test with the original config and existing reporter; missing
results are failures of execution, never success. Execution results link to the
new ordinary observation, independently of process exit status.

Verify permission is checked before preview or execution effects. A request UUID
identifies one immutable selection, actor and preview; duplicates return that
action and conflicting reuse rejects. Service execution exclusion, cancellation,
time/output bounds and shutdown apply. Interrupted retained actions never resume
automatically. Record the runner PID on spawn; a still-live recorded process or
process group blocks new service execution after restart without sending signals
to an unverified replacement process. Failure to persist the PID aborts execution. Storage failures are visible and cannot acknowledge an unsaved
comment or launch an unrecorded action.

Comments require `comment` permission and a request UUID, literal text of 1-2000
characters and a retained case selector. The service supplies actor and timestamp
and freezes the original run, case and node context separately from evidence.
Comments are append-only: corrections are additional comments; edit/delete are
not supported. A changed or missing reference is explicitly historical/unavailable
when viewed, preserving the original note. No comment changes a verdict or source.
Local attribution identifies the configured action actor; it is not multi-user
authentication. Board, HTTP and CLI consume the same service records.

Acceptance requires exact selection, denied/stale/duplicate requests without
extra work, restart and storage-error behavior, retained source/result linkage,
literal comments and reference changes, and Board interaction on desktop/narrow
viewports. Human/AI investigation remains outside this action owner.

Selected Playwright reruns retain an explicit execution-config binding: the
service-owned wrapper path and content digest plus the admitted original config.
The wrapper preserves the original product config and test directory, and only
requires owned servers instead of reusing an unrelated checkout. Ingestion
requires the exact bound wrapper bytes and original mapping; reports keep their
actual config path. Ordinary invocations still require their original config.
A changed/missing wrapper or foreign config is stale evidence, never repaired
report data. The observation ID is propagated to participant attachments.

HTTP reads use `GET /api/node-context/<run-id>/<case-index>`. Mutations retain
the existing per-start capability and loopback Host/Origin checks:
`POST /api/node-reruns/preview` accepts `{runId, caseId}`;
`POST /api/node-reruns` adds `{requestId, previewDigest}` from the explicit preview;
`POST /api/node-reruns/<request-id>/cancel` accepts `{}`;
`POST /api/node-comments` accepts `{runId, caseId, requestId, text}`.
Service actor permissions remain authoritative and are never taken from JSON.
The configured local actor has `verify`, `cancel` and `comment` capabilities.

CLI consumers use the running service with `--url <loopback-origin>`:
`node-context <run-id> <case-id>`, `node-preview <request.json>`,
`node-rerun <request.json>`, `node-comment <request.json>` and
`node-cancel <request-id>`. Request files stay inside the selected repository.
Inspection/submission success is not test success; poll node context and inspect
`observedStatus`, `issues`, process outcome and the linked ordinary observation.
The Board exposes the same context next to the selected failed test, including
retained historical failures. Original report links remain available independently.

Vitest's positional filename filter is substring-based. Selected reruns therefore
import the original configuration into a service-generated execution config with
an exact test-file include; other config options and excludes remain intact.
This prevents copied fixture files from running merely because their suffix
matches. The original contract config remains the source-fingerprint authority.
