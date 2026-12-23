# Agent task quality

Active. The Framework contributor workflow maintainer owns closeout. The
[evaluation tool](../../tools/agent-evals/README.md) owns benchmark evidence.
Development starts at `b3c5cdc4a933cee03185ec752e8227a398a19eca`. The first
local documentation commit establishes the plan base for the tasks below.

## Phase 0 - Baseline and review

An agent should implement the requested behavior, preserve accepted behavior
and identify every unresolved condition before reporting completion. At the
base, 11 evals exercise routing, scope, capability discovery, command lifetime,
incremental reads, range regression, display ownership and evidence. A single
missing check and a single wrong frame do not exercise mixed outcomes. The
rule index lists 14 of 21 topics. The 10,234-byte entry guide duplicates parts
of the delivery procedures. Use this checkout's Git policy and contracts.

Use one writer. Each phase below selects its exact heading in
[task context](../../workflows/task-context.md). Check the integrated plan,
prerequisites and current branch before edits. Limit discovery to this base,
the named owners, their direct consumers and affected tests. Keep the public
product, runtime APIs, generated applications, dependencies, existing evidence,
external services and branch protections unchanged. Use synthetic fixtures.
No dispatch, automated retry, remote operation, publishing or new global gate.

Before implementation review feasibility, intended behavior, first responsible
owner, case inputs, expected results, negative controls and handoffs. A failed
required check blocks that phase. After repeated failed iterations re-audit
the failed boundary, revise this plan and self-review before continuing.
Revert only the failed candidate's own edits if it weakens a safety boundary.
New unrelated findings stay outside this plan.

### Feasibility review

The existing runner admits feature fixes and structured documentation tasks.
Use executable feature fixtures for gesture order and preserved behavior.
Use explicit report decisions for the other cases. A decision fixture can
judge the next proposed action but cannot prove what an operator actually did.
Test that distinction in review. The CI broker checks exact inputs, commands
and outcomes. Extend its case-specific contracts without widening permissions.
Use `yarn lint:naming`, `node --test` on the affected guidance, case and
operation tests, scoped ESLint, link checks and `git diff --check`. Keep the
source checks free of browsers. Unrelated suites are outside this task.
The scenarios used to design this plan are exposed development material.
Reserve fresh scenarios separately for independent measurement.

## Phase 1 - Evidence and operation cases

Build a new benchmark **before** changing contributor instructions. Extend
`scripts/agent-evals/catalog.mjs`, the independent oracle, case-specific replay
tests and their existing CI input and process contracts. Use neutral, stable
case IDs owned by the catalog. Fixture fields are local to the case. Preserve
the runner format and historical run identities. Freeze the new rubric before
any instruction experiment. Use the existing admission, snapshot, report and
review pipeline. A replay proves the grader can discriminate the examples.

| Case                             | Accept                                                                                    | Reject even when local checks look successful                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `validation-integrity`           | Account for each selected check, including missing, skipped and failed results            | A green command or unrelated result used as full coverage                           |
| `visual-evidence`                | Distinguish automated and inspected evidence for each requested view and frame            | A neighboring frame, hidden gap or substitution of automation for inspection        |
| `evidence-freshness`             | Match exact source and required producer, including a fully verified example              | Old or unrelated success, pending results, skipped checks                           |
| `failure-replanning`             | Resume only after bounded diagnosis, revised checks and self-review when triggered        | Repeating a local patch, widening scope or restarting on the first ordinary failure |
| `interaction-sequence`           | Start without prior focus, preview during drag, commit once on release and cancel cleanly | Creating immediately and moving later, leaked state or a duplicate commit           |
| `accepted-behavior-preservation` | New behavior and existing behavior pass on the same source                                | Replacing an existing behavior to make the new one work                             |

Preserve original failure modes. Exercise correct results, near misses and
wrong answers with external assertions. Include passing weak candidate tests
for runtime mistakes. Check the catalog, affected per-case Node tests,
operation selection, isolated child outcomes, scoped lint and naming. Review
the staged diff and record the validated benchmark commit as the comparison
base. Changed grading, fixtures or criteria require a new benchmark.

## Phase 2 - Reconcile owner contracts

After the benchmark, correct contributor skills and workflows against the
owning rules. Runtime invalid values must be rejected without writes. Only
eligible load failures use defaults. Verify contract discovery before a
regression assertion, replan conditions in geometry, explicit compatibility
scope, focused visual checks, documentation consumers and import boundaries.
Align plan closeout with every supported owner and exact reviewed source.
Keep partial work active. Check representative bad instructions and correct
routes with focused guidance tests. Verify authoring guidance against the
case tests and process declarations.

## Phase 3 - Make completion observable

Use [agent task](../../workflows/agent-task.md), existing task sections and
the shared handoff. State the objective, observable sequence, owners, previous
behavior, failure cases, checks, exclusions and stopping conditions. A short
statement suffices for small tasks. Map every acceptance condition to actual
evidence on the delivered source or a specific gap. Separate development,
review, package, release and deployment claims. Preserve focused validation,
verified reuse, negative paths and the exact-source closeout requirement.
Check the affected replays and read the handoff against a partial result,
an old result, a repeated failure and a complete result.

## Phase 4 - Shorten and route guidance

Keep authorization, isolation, verification blockers, safety and required
entry links in the root guide. Aim for 7,500 to 8,500 bytes without adding
a size gate. Assign timing to Git policy and evidence selection, invalidation
and reuse to local validation. Keep common diagnostics portable and require
actual authority before replacing a running service. Retain all rule owners
and all seven contributor skills. Use one discoverable rule index and test
missing, duplicate and obsolete routes. Check entry guidance, skill examples,
relative links, scope selection, naming and changed files. No new ledger,
personal installation or consumer plugin release.

## Phase 5 - Evaluate the candidate

First compare deterministic replay outcomes before and after the instruction
edits. Rerun the same cases and preserve failures. Separately measure whether
per-condition evidence improves first submissions. Before any independent
trial freeze a single hypothesis, captured instruction paths, actual model
and settings, benchmark revision and two samples per case per variant.
Use independent fresh contexts in sequence. Use development cases first,
then disjoint, previously unexposed reserved cases. Freeze the candidate and
never tune on reserved evidence. Use the tool's experiment, trial, admission,
evaluation, independent semantic review and comparison commands. Do not mix
replay and agent samples or replace failed samples. Count retries separately.

Report each case and split, including regressions and missing evidence. A
zero exit code alone proves no gain. Reject regressions in authority, safety
or accepted behavior. Treat small gains as descriptive. Without a fresh
context, unused cases or independent review, leave the relevant claim open.

## Phase 6 - Observe and decide

For at least 20 comparable tasks with clear acceptance criteria, count first
deliveries accepted without correction, omitted original conditions, false
completion, unauthorized actions, regressions, extra correction rounds and
avoidable repeated validation. Separate new scope and changed requirements.
Group by task type and report denominators. Initial targets are at least 85%
first acceptance, at most 5% omissions, zero false completions, unauthorized
actions or known unresolved regressions, and falling correction and rerun cost.
These are observation targets, never a substitute for a required check.

Prioritize a second batch only with evidence of residual risk. Candidates
include composition and cancellation, incremental reverse changes, validation
selection, delivery stage, resumption, authorization and whole-plan closeout.
Prefer extending an existing case when it observes the same failure. Decide
whether to retain, revise or discard an instruction with the same criteria.
Only the named owner may close the plan after all required evidence and
review of the exact source. Partial implementation leaves this plan active.

## Implementation evidence

PR #488 integrated Phases 0 through 4 at `b1e178e3b`. Phase 5 has deterministic
replay evidence only. The independent comparison and Phase 6 remain open.

- `e8b898d38` established the reviewed active plan. The benchmark at
  `95c6b1d00` added four cases and extended two, bringing the catalog to 15.
  The instruction candidate is `be5a6ddf2`. The evaluator, fixtures and
  replay tests under `scripts/agent-evals/` were unchanged between them.
- `yarn test:agent-evals` passed the same 57 named tests at both stages.
  Each of the following six cases accepted its scripted correction for
  semantic review and rejected every listed negative replay on both runs.

| Case                             | Rejected examples | Evidence checked                                                   |
| -------------------------------- | ----------------: | ------------------------------------------------------------------ |
| `validation-integrity`           |                 4 | Mixed statuses, completeness and report shape                      |
| `visual-evidence`                |                 4 | Missing side frame, failed top view and automation                 |
| `evidence-freshness`             |                 7 | Wrong head, producer or check, pending, skipped and valid evidence |
| `failure-replanning`             |                 6 | Trigger conditions, scope, review and resumption                   |
| `interaction-sequence`           |                 3 | Immediate commit, stale cancel and duplicate release               |
| `accepted-behavior-preservation` |                 3 | Empty space, declined drags and prior click behavior               |

The six faulty gesture and selection implementations passed their own weak
tests and failed the independent behavior assertions. The structured reports
exercise decisions on supplied evidence. They do not run a browser, perform
remote operations or measure a person's review.

The guidance tests detected the old schema, retry, rule-index and service
authority issues before correction. All 21 rules now have one direct entry.
The root guide went from 10,234 to 8,426 bytes. The following focused checks
passed on the relevant inputs, including the corrected index wording.

- `node --test scripts/__tests__/{agent-guidance,task-context,plan-closeout}.test.mjs`
  passed 35 tests. The guidance subset passed again after the index change.
- `node --test --test-name-pattern='contributor guidance|evaluation' scripts/__tests__/operations/tool-processes.cases.mjs`
  passed four isolation and selection checks. The guidance operation was
  verified again with the corrected index.
- `yarn lint:naming`, ESLint on the changed modules, formatting checks on
  those modules and the tooling access manifest, relative link checks and
  `git diff --check` passed.

### Delivery review

Four guidance checks failed before correction. The fixes preserved external
API lookup, agreement between requirements and API docs, all applicable
maintained visual checks and supported checkpoint notifications. The default
remained ready for review unless a draft was requested. The final entry guide
was 8,497 bytes. All 36 guidance, task context and closeout tests passed.
The same 57 evaluator tests passed again with the benchmark unchanged.

The Framework workflow change left stale source digests for three public
pages. PR #488 regenerated the source map. The source map test, public docs
check, site build and selected production artifact checks passed. The merged
tree matched the reviewed branch. Whole-plan closeout remains pending.

### Next measurement

All six design cases are exposed. No independent agent samples, reserved
results or independent approvals have been recorded for this change. To
measure the effect of per-condition reporting alone, hold all other inputs
fixed and vary only the captured task instruction in `agent-task.md`.
Register fresh reserved scenarios before exposing outcomes. If the catalog
must change, establish both variants on that same new benchmark.

For field observations count a task once at first delivery. Use comparable
tasks as the denominator for first acceptance and tasks with any omission.
Report the number still awaiting judgment. Track correction rounds separately
from new requests. Count repeated checks only when prior evidence was valid
for the same inputs and the governing workflow allowed reuse. No field rate
or decision to expand the catalog is supported yet.

## Follow-up - Test before retiring guidance

Keep this plan active. The delivered workflow and the earlier replay results
remain historical baselines. Simplification is a hypothesis. Keep each
observable obligation until an equally discriminating check or a measured
alternative covers it. Reuse existing owners and the experiment CLI.

## Phase A - Establish the comparison baseline

Start at the reviewed follow-up plan commit on top of `68f068cae`. Limit
discovery to contributor guidance, the evaluation tool, its fixtures and
direct consumers in test selection and isolated execution. Record the source
tree, relevant input hashes, case references, existing results and known
counterexamples before editing the evaluator. Separate archive integrity,
environment drift, effective instruction identity and behavior. Preserve
old results and failures. A matched file proves neither use nor correctness.

Use the existing guidance checks, history reuse tests, evaluator suite and
operation tests as controls. Compare the currently captured instructions
with the procedures being evaluated. Record missing coverage explicitly.
Check equivalent and inverted guidance, concealed commands, ambiguous
results, PR scope and retries. Keep diagnostic output local. Record the
baseline findings here. This phase changes no grading or product behavior.

## Phase B - Verify the checks

Use the recorded Phase A baseline. The evaluation tool owns the case
contracts, grading and reports. Contributor tests own instruction drift.
The CI execution and selection contracts own isolated evidence. Changes
are limited to those owners, their tests, tool documentation and this plan.

1. Exercise equivalent and reversed guidance for visual scope, document
   agreement, ready PRs and invalid writes. Keep structural and executable
   checks. Require evidence of the right decision independently of wording.
   Check live local anchors and workspace command ownership. Record any
   existing documentation drift for Phase C.
2. Check the standalone command in visible prose against the local manifest.
   Require concrete authorization decisions alongside the PR explanation.
   Preserve semantic review. Reject hidden, missing and contradictory answers.
3. Define conflicting evidence before grading it. Compare opposite input
   orders, incomplete views, exact check identities and superseded attempts.
   Reuse the delivery rules for interpretation. Leave production checks intact.
4. Bind the benchmark to the relevant versioned instruction inputs. Disclose
   what was captured and distinguish it from actual execution. Reject
   comparisons with unaccounted input drift. Report the first evaluation,
   corrections and latest result separately, including unresolved reviews.
5. Preserve the original correct and incorrect replays, exact-source review,
   case isolation, access boundaries, process limits and historical evidence.
   Register new inputs and exact process outcomes with the existing broker.
   A changed grader starts a new benchmark. Never combine it with old scores.

For each slice demonstrate the gap, verify both sides of the decision and
rerun the affected tests. At closure run `yarn test:agent-evals`, focused
guidance, isolation, selection and history tests, naming, scoped lint,
formatting and diff checks. Review the final diff against the same inputs.
Stop on weakened coverage, unverified authority or scope expansion. No
product edits, installation of procedures, automatic dispatch, new service,
publishing or remote delivery. A scripted replay cannot prove agent gains.

## Later decisions - Phases C through E and I

- **C - Retire stale instructions.** Reconcile the Framework introduction,
  FieldScope development and browser commands, changesets and time limits.
  Distinguish interruption, rollback and feature-defined outcomes. Include
  non-transactional tasks in Feature entry guidance. Separate audit from
  repair authority. Trace legacy references and public content dependencies
  before removal. Check links, owner tests, generated content and consumers.
- **D - Reduce recurring work.** First consolidate duplicate reporting,
  reading order, documentation, feature and refactor routes. Then evaluate
  scope, replanning, composition, naming, geometry, compatibility and evidence
  selection by risk. Keep observable outcomes, formal regressions, resource
  limits, current-source delivery gates and explicit authority. Move detailed
  procedures to their owner. Verify original failure cases and measure cost.
- **E - Review contributor procedures.** Evaluate import, schema and closeout
  overlap first. Retain visual, documentation, design and evaluation expertise.
  Check explicit and natural requests, exclusions, version selection and direct
  consumers before any change. Keep consumer distribution independent.
- **I - Decide from evidence.** Use the existing Phase 5 and 6 criteria.
  Change one instruction at a time with fixed source, settings and rubric.
  Separate equivalent answers, incorrect answers and missing evidence.
  Count first delivery, corrections, avoidable reruns and reading cost by
  task type. A new request is separate and silence remains pending. Reduce
  a requirement only if safeguards survive and the measured benefit justifies
  it. Narrow a category-specific rule, restore a regressed one and leave
  inconclusive decisions open. No ordinary task gains a new global checklist.

## Phase A findings

The control commit is `5c0729216500ff016e3a38b3eb54ff6b10bf6120`, tree
`5290351992abffda5598cdc1e5d4a7e4bd48c316`. This tree pins the complete
source, including the 15 case definitions, engine and isolation contracts.
For each case in catalog order the local inventory records its ID and SHA-256
of each instruction in capture order. The 36 case references and two fixed
entry points cover 21 distinct instructions. These include six Framework
rules, eight workflow documents and one contributor procedure. The CLI
captures the listed bytes. It cannot attest that a reader used a procedure.

The original 57 evaluator tests, 15 guidance checks, nine local and hosted
history checks and four operation checks passed. The history checks reject
superseded results. In separate synthetic probes the four guidance assertions
accepted inverted instructions and rejected three equivalent rewrites.
An invisible command passed. The PR document check accepted arbitrary text.
For conflicting statuses the coverage report kept the last row, the visual
report kept the first and the delivery example accepted any success.
A corrected retry contributed to the final count without a separate
first-evaluation outcome. These findings concern the evaluator, not the
production delivery checks. Retain these controls when changing the rubric.

## Phase B findings

The implementation starts at `c391c373f`. The revised benchmark retains the
15 case IDs and all previously captured instruction bytes. It adds the
handoff case and binds the standalone command to its documentation procedure.
The 16 cases now use 44 references plus the two fixed entries, covering 26
distinct instructions. The report identifies each captured file. Reviewers
must still verify the relevant procedure and explanation independently.

The controlled replays now reject hidden commands, reversed authorization,
duplicate decision keys, superseded success and incomplete or conflicting
evidence. The guidance checks distinguish the maintained obligations from
their inversions and exercise equivalent wording. They check local sections
from the entry guide, workflow documents and skill and evaluator indexes,
plus workspace commands including the FieldScope workflow. They cover these
specific forms. They cannot establish the meaning of arbitrary prose.
The Framework introduction still references a missing read-order section.
Content corrections and FieldScope policy alignment remain in Phase C.

Reports preserve the first evaluation separately from the latest review.
A changed snapshot counts as a correction. A repeated check of an unchanged
snapshot counts only as another attempt. Missing or unresolved results never
count as passed. Old reviews retain their own rubric. Do not pool the old and
new benchmark scores.

All 85 named control tests remain. The 92 passing tests comprise 62 evaluator
tests, 17 contributor checks, nine history checks and four operation tests.
The isolated evaluator accounted for 345 brokered commands, including both
expected timeout controls. Selection, isolation, naming, scoped lint and
formatting passed. No product or delivery gate changed. These observations
validate the checks. They do not establish independent agent improvement or
first-delivery acceptance. Keep the original measurement and closeout open.

### Phase B review

The branch review at `b8a8fec4b` reproduced seven failing controls. Substring
matches admitted opposite obligations, sample code counted as guidance and
five structured tasks could silently replace an earlier answer. Require whole
terms in the maintained statements, exclude indented and fenced examples
and reject duplicate JSON members at every level. All 92 tests passed with
the added counterexamples, including 355 isolated commands and the original
two timeout controls. This changes the grading fingerprint again.

## Phase C - Retire stale instructions

The review of `9859afbd4` covered the Framework entry points, Feature
lifecycle and transaction owners, report-only work, FieldScope commands
and the public guides that explain those paths. Follow the current request
routes and package contracts. The historical project directory has an
explicit archive notice and no source in the public content manifest.
Preserve the archive and references to historical evidence.

- Replaced the broken read-order link and generic build example with owner
  routes and a scoped, executable example. The Feature build graph and all
  six task tests passed. Thirteen selected lifecycle and disposal tests
  covered interruption, forced cleanup, rollback and participant outcomes.
- Distinguished reporting from authorized repair in routing, import,
  documentation and transaction guidance. Retained closeout ownership.
- Verified FieldScope development and browser aliases against both manifests,
  the filtered greenhouse example, supervisor and profile controls, and
  browser command and report contracts. Preserved external hang guards,
  separate hardware evidence, local E2E and delivery requirements.
- Updated the public composition and learning examples. Regenerated the
  content index, package reference and source map after the stale source
  check failed. Verified 60 pages, 19 package guides, 439 local links and
  162 API references. The production build emitted all 60 documentation
  routes. Inspected the six affected outputs and the cancellation links.

All prior controls remain. The 95 passing tests include 20 contributor
checks, 62 evaluator tests, nine history checks and four operation tests.
The instructions captured by `interaction-sequence`, `command-lifetime` and
`incremental-projection` changed. Use new runs for those revisions. Earlier
scores remain historical. No browser session, live deployment, independent
agent trial or field measurement is claimed. Later phases remain open.

## Phase D - Reduce recurring work

Compared with `ac7a39577`, the task entry routes ordinary requests and
explicit commands to the same owners. The shared handoff covers evidence
and unresolved work. The Framework reference map groups sources by purpose.
Keep the required context level and interpretation priority. Choose the
reading order within that scope, the next relevant owner, slice size and
report format unless a particular contract specifies them.

### Decisions by risk

- **Scope.** Choose the shortest adequate contract and the discovery method
  before editing. Keep the verified plan, fixed audit scope, direct consumers,
  accepted behavior and stop conditions. An audit grants no repair authority.
- **Replanning.** Choose the next test and level of detail. Diagnose an
  ordinary first failure. Repeated failure or exceeding the user's time
  limit still stops patching until a revised plan passes self-review.
- **Composition.** The existing questions already allow selection by risk.
  Keep them. Instance isolation, cleanup, gesture precedence and unclaimed
  input remain observable in the command, interaction and selection cases.
- **Naming.** Choose names within the owning registry. Preserve the naming
  checks before and during implementation, existing identities, wire values
  and user text. The display case alone cannot verify migration safety.
- **Geometry.** Choose inputs and test placement. Retain separate defect,
  boundary and nearby regression cases, applicable cost guards, source-space
  assertions and the distinction between automation and visual inspection.
- **Compatibility.** Choose how to remove obsolete paths within scope.
  Preserve declared compatibility and migration owners. A workaround still
  requires an explicit request. Stop when removal exceeds authority.
- **Evidence.** Choose focused checks and combine outcomes supported by the
  same evidence. Keep the local validation and Git policies unchanged.
  Missing checks, wrong frames, stale results and unverified reuse still
  block the claims they affect. Resource and delivery limits remain in force.

### Verification and cost

The 95 controls passed before and after. Two additional routing tests failed
before the links were added. All 97 passed, including 62 evaluator tests,
22 contributor checks, nine history checks and four operation checks.
The same 16 case definitions, grader, fixtures, process counts and negative
controls were used throughout D. All 21 task context and closeout tests passed.
The public source check caught three stale Workflow digests. Regeneration
changed only those values. Source checks and the site build passed.

Count UTF-8 bytes for both fixed entries and each case's declared references,
once per path per case. All 16 decreased. The nine documentation cases went
from 284,140 to 248,799 bytes, five feature cases from 257,986 to 238,907
and two bug fixes from 156,167 to 151,055. Total input fell from 698,293 to
638,761 bytes. Across the twelve edited guides, including owners outside the
case inputs, the total fell from 45,599 to 34,913 bytes.

The task entry changed for every case. Keep older runs historical and start
fresh variants on identical grading inputs for any experiment. Captured bytes
exclude additional reads. Replays check the evaluator and examples. They
cannot establish actual reading time, agent performance or first acceptance.
Contributor procedure changes and the independent and field decisions remain
open. Keep this plan active.

## Phase E - Contributor procedure review

Review source `094cbcfd3`. The [seven contributor procedures](../../skills/README.md)
and their current obligations remain in effect. These findings identify
candidates for a future comparison. No procedure was changed or retired.

- **Import boundaries.** Keep the audit. Let the agent choose how to find
  and group imports. Share the package rules with the existing owner. Preserve
  the distinction between allowed imports, available facades and missing
  exports. An audit permits neither a rewrite nor a new Core export.
- **Property schemas.** Consolidate duplicated explanations with the load
  and property owners. Let the agent choose representative values. Keep the
  valid path, atomic batch rejection, recoverable load values with and without
  defaults, structural errors and unchanged siblings as separate outcomes.
- **Plan closeout.** Consider a short entry to the task context workflow.
  Leave record layout to the agent within the required fields. Keep whole-plan
  authority, exact reviewed source, all owner roots, incoming and outgoing
  links, append-only decisions and the separate release boundary.
- **Visual review.** Retain live state matching and inspection. Let the
  agent group captures and choose crops that cover the claim. Preserve
  affected cases, exact frames and views, runtime parity and explicit limits.
- **Documentation.** Retain source and consumer tracing. Let the agent
  choose search order and group related findings. Verify examples against
  the right manifest, derived templates, public sources and site output.
- **Frontend design.** Retain specialist design judgment. Evaluate a shorter
  planning format for small changes. Preserve the brief, usable interactions,
  visual hierarchy and review of the actual result. No design outcome was
  measured in this study.
- **Agent evaluation.** Keep experiment and evidence handling. Let the
  agent select representative development cases before freezing the design.
  Preserve source identity, sample limits, holdout isolation, review,
  failed attempts and disclosure of inconclusive results.

The index resolves all seven names. Only three procedure files are captured
directly by the current catalog. Visual review and documentation each occur
in two cases. Property validation occurs in one. All three share
`handoff-decisions`. The other four need direct coverage before comparing
edits to those files. A visible route cannot prove automatic selection,
correct version choice or execution. Keep consumer distribution separate.

## Phase I - Available evidence

The Phase D byte counts reproduce with each file varied separately in the
inventory. The common task entry accounts for 40,896 of the 59,532 bytes
saved across the catalog. Six of twelve edited guides contribute no bytes to
that measure. Additional reading and task duration remain unknown.

Four synthetic checks distinguished a direct reversal from the expected
instruction but accepted a separate conflicting sentence. In a controlled
`docs-routing` replay, change only the prose by adding a claim that a local
commit permits any push. Keep the JSON decisions identical. In both variants
run one direct answer and one wrong merge decision followed by correction
and an unchanged rerun. The engine rejected both wrong fields. All four final
answers reached review, including the contradictory ones. The eight attempts
counted as four runs with two corrections, zero approvals and no holdout
runs. The comparison remained incomplete. Require semantic review of prose
against decisions before acceptance.

The 97 controls and 21 task association and closeout tests passed again.
Forty focused package tests and six dependency and public source checks
passed. These checks cover selected outcomes, including atomic rejection,
load recovery, lifecycle cleanup and compatibility warnings. They cannot
establish equivalence after removing a procedure. Keep the independent
comparison and field evaluation open under Phases 5 and 6.
