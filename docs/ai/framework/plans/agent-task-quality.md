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

Phases 0 through 4 are locally implemented. Phase 5 has deterministic replay
evidence only. The independent comparison and Phase 6 remain open.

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

Review against the original base found four guidance gaps. Preserve mandatory
external API lookup, agreement between product requirements and API docs,
all maintained visual checks applicable to the requested claim, and supported
checkpoint notifications. Keep the original ready-for-review default and
explicit draft exception. The repository Git policy and external lookup
instructions match the base. The entry guide is 8,497 bytes.

Four guidance checks failed before correction. The corrected guidance,
task context and closeout tests passed all 36 cases. The same 57 evaluator
tests passed again with the benchmark unchanged. These are local development
results. The affected site build and source map test caught stale digests
for three pages after the Framework workflow changed. Regenerate the public
source map and verify the affected site before delivery. The separately
authorized Git workflow verifies the exact candidate. Whole-plan closeout
remains pending.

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
