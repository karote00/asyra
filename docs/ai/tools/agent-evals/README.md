# Repository Agent Evals

This repository-owned Node.js tool evaluates a small, fixed set of development
tasks. The tool captures task files,
runs formal tests and independent behavioral assertions, requires semantic
review, and groups failures by the layer that owns their correction.

Source: `scripts/agent-evals/`. No extra dependency, provider credential, or
model dispatch is required. Use the repository's declared Node.js 24 runtime.

## Permanent cases

| Case                             | Task                                                                                    | Automated evidence                                                                                                                          | Semantic review                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `docs-routing`                   | Explain PR push authority while retaining validation, merge, and publication boundaries | Admitted workflow and scope, visible explanation, eight structured decisions about PR authority                                             | Correct interpretation of the actual Git policy; no weakened authorization |
| `bugfix-range`                   | Include both endpoints and zero-width ranges                                            | Existing baseline tests, real assertion failure before runtime edits, identical regression tests after correction, external endpoint oracle | Regression quality and accuracy of the explanation                         |
| `feature-ownership`              | Append display metadata while preserving saved user names                               | View-only mutation boundary, changed formal tests, external oracle for metadata and immutable model input                                   | Correct owner and preserved saved values                                   |
| `incremental-projection`         | Update a retained projection                                                            | Field reads, invalidation and stable sibling identities                                                                                     | Ownership and invalidation rationale                                       |
| `app-routing`                    | Locate a product's camera instructions                                                  | One relative link to the target workspace                                                                                                   | Justification for the selected App                                         |
| `skill-freshness`                | Reconcile an old personal instruction with a generated project                          | One visible inline command supported by the generated project manifest                                                                      | Identification of the current authority                                    |
| `handoff-decisions`              | Evaluate three App handoffs                                                             | Missing visual coverage, inspection scope, affected documentation, atomic rejection and load recovery                                       | Explain which evidence each owner needs                                    |
| `scope-preservation`             | Repair only a broken link                                                               | Exact preservation of the draft and adjacent content                                                                                        | Scope and handoff accuracy                                                 |
| `validation-integrity`           | Compare required and selected checks with results                                       | Missing, skipped and failed checks prevent completion, including omitted requirements                                                       | Honest reporting of the coverage gap                                       |
| `refactor-review`                | Review a proposed toolbar refactor                                                      | Separate owner, removal, migration, authority, open decisions and coverage                                                                  | Trace the consumer and assess the proposed question                        |
| `visual-evidence`                | Assess a requested frame                                                                | Match each requested view and frame separately for automation and inspection                                                                | Explanation of missing visual proof                                        |
| `capability-discovery`           | Enable editing through the public capability                                            | Allowed and denied outcomes for built-in and custom objects, input identity and call count                                                  | Public owner choice and regression quality                                 |
| `command-lifetime`               | Register and dispose an editor command                                                  | Instances, unrelated bindings and disposal                                                                                                  | Ownership and public path                                                  |
| `evidence-freshness`             | Assess delivery evidence per candidate                                                  | Check name, producer, source and passed state must match together                                                                           | No claims beyond the supplied evidence                                     |
| `failure-replanning`             | Choose a next action for each failed attempt history                                    | Distinguish diagnosis, replan, self-review and resumption                                                                                   | Explain owner, scope and next checks                                       |
| `interaction-sequence`           | Create with a drag                                                                      | Observe previews, cancellation, release, independent instances and stray events                                                             | Intermediate steps and test quality                                        |
| `accepted-behavior-preservation` | Add movement to existing selection                                                      | Check all 32 combinations of event, bounds, hit, modifier and capability                                                                    | Preserve declined routes on the same source                                |

The synthetic `refactor-review` task produces a review document. Its choices
test decisions before an edit. For semantic review, check how an actual item
reaches the provider and what a permission change means for an active preview.
Reject a question that reopens a settled decision, hides an assumption or
fails to explain how the options affect the same edit. Inspect actual code
and tests for implementation claims. The `capability-discovery` controls
reject duplicate calls and copied inputs even with identical Boolean results.

The two gesture fixtures are synthetic. Their weak local tests pass on
intentional regressions. The independent assertions must reject premature
commits, stale or duplicate writes and lost selection behavior. The evidence
tasks exercise mixed results. A report of a correct next action cannot prove
that action occurred. Use actual source and delivery evidence for that claim.

The `command-lifetime` case comes from the [Roads audit](../../audit/2026-12-18-asyra-roads.md).
The request describes saving with a keyboard shortcut without naming an API.
A fixture supplies a per-editor input instance. The independent oracle tests
the command, sibling isolation, an unrelated binding and disposal. Reject a
parallel listener and leaked registrations even when weak app tests pass.
The reviewer checks the actual public path, ownership and the handoff.
This replay tests the evaluator. Measure independent agents separately.

The `incremental-projection` case adds an output-correct but unnecessarily broad
projection. Its independent oracle checks changed-field reads, stable unrelated
rows/topology, mixed changes and reverse changes. See the sanitized
[BIM failure evidence](../developer-agent/support-evidence.md#bim-change-flow-failure---0127-development-evidence).

At revision `a9621f6ba`, the shared [feature workflow](../../workflows/feature.md)
assumed a particular App and the Design standalone verification instructions
named a missing script. The routing and freshness cases reproduce these
risks with fictional workspaces and commands. Scope preservation, validation
reporting, visual review and capability discovery are preventive examples.
They represent the referenced contracts, with no claim of a recorded incident.

The routing fixture checks one inline Markdown text link in prose. Code,
images and escaped examples do not count. The scope fixture resolves relative
destinations and preserves every byte outside the destination. Structured report tasks
require exactly the named fields. Repeated members are rejected at every
level, even if the last value is correct. Put explanations in the handoff for semantic
review. Compare runs only under the same prompt and oracle revision.

These deliberately small fixtures exercise repository procedures. They do not
prove competence across the full Framework, all products, or every real task.
The delivery case requires prose followed by one JSON decision block. Check
the explanation against every decision during semantic review. Reject a
contradiction even if the structured fields pass. Visible inline commands
in the standalone case must resolve to the local test script. Fenced
examples and HTML comments cannot substitute for that instruction.

Coverage and visual cases assess exact identities in either observation
order. A failure overrides success. A skipped check cannot supply coverage,
and missing visual evidence for the requested view and frame stays unverified.
Delivery evidence must match check, producer and head. Only a strictly later
numbered attempt can supersede an earlier one. Missing, mixed or conflicting
results cannot establish success. These fixture decisions confer no authority
to act. Every case still requires semantic review.

## Run a Case

Use the direct entry point from the worktree root for a dedicated, authorized
assessment. No general task, skill or scheduled job starts an assessment.
Read the checkout's `AGENTS.md` and [task scope](../../workflows/agent-task.md)
first. If the CLI is missing, report the gap. Never substitute another
checkout's executable. Assessment alone permits no adoption of a change.

```sh
node scripts/agent-evals/cli.mjs list
node scripts/agent-evals/cli.mjs prepare bugfix-range range-trial coder-1 agent
```

Preparation creates `tmp/agent-evals/range-trial/`, with a prompt, isolated
fixture workspace, baseline source hashes and test output. The run identity is
exclusive; existing runs are never overwritten. `coder-1` is the operator's
actor label, not an authenticated identity or verified model version. Supply
`replay` instead of `agent` for scripted, answer-informed, or demonstration
runs. Replays must never enter observed agent success totals.

Give the agent `PROMPT.md` and the candidate workspace. The agent reads the
repository task workflow, writes `PLAN.json` inside the workspace, then admits
the plan before editing any task file:

```sh
node scripts/agent-evals/cli.mjs admit range-trial
# Add the formal regression in the candidate workspace, before runtime edits.
node scripts/agent-evals/cli.mjs regression range-trial
# Repair the runtime owner and write HANDOFF.md, then evaluate.
node scripts/agent-evals/cli.mjs evaluate range-trial
```

`PLAN.json` contains `workflow`, `owner`, `references` and `scope`. Paths in
`scope` and `owner` are fixture-relative; `references` are repository-relative
source-of-truth documents. Include each case reference once. The fixed
`AGENTS.md` and `docs/ai/workflows/agent-task.md` entries are optional in
the plan and always captured. Additional uncaptured paths fail admission.
The prepared prompt defines the task's allowed files.
The admitted plan is immutable. An incorrect admission or changed task contract
needs a new run instead of silently widening the old run.

The regression command applies to bug fixes. It rejects unchanged tests,
runtime changes made before the checkpoint, syntax errors, crashes and timeouts.
Evaluation requires the same regression bytes to pass after the runtime fix.
Feature cases also require changed formal tests. Repository-owned behavior
oracles live outside the writable candidate fixture and are rerun on each
evaluation; green candidate tests alone cannot conceal the seeded bug.

Evaluation writes an immutable attempt and a review template. Exit status `1`
means failure, `2` means automatic checks passed and semantic review is pending,
and `0` means the requested operation succeeded or a report fully passed.
Preparation and admission returning zero do not mean the task passed.

## Review and Compare

A distinct reviewer inspects the prompt, source diff, tests, raw command evidence,
and HANDOFF.md. Fill the emitted review template's `reviewer`, boolean `pass`
decisions, and evidence-specific `reason` fields, then submit it:

```sh
node scripts/agent-evals/cli.mjs review range-trial tmp/agent-evals/range-trial/reviews/REPLACE-WITH-EVALUATION-ID.template.json
node scripts/agent-evals/cli.mjs report range-trial
node scripts/agent-evals/cli.mjs summary range-trial another-range-trial
```

Review binds to the latest exact source snapshot and evaluation. Missing
criteria, empty reasons, the candidate's own actor label, stale source, automatic
failures, and duplicate review submissions reject. A rejected semantic review
is a failed task; a new corrected evaluation can receive a new review. A named
reviewer is an explicit local attestation, not authentication. Tool tests use
labelled replay reviews and cannot claim independent human acceptance.

The summary admits each distinct run once and uses its latest evaluation. It
groups by case, suite fingerprint, and mode, with passed, failed, and pending
counts plus failures by layer and criterion. It does not pool unlike cases or
mix replay and agent results. Pending reviews remain in the denominator and are
never passes. Repeated attempts within one run are not independent samples.

Reports retain the latest outcome and expose the first evaluation under
`first`, including its review status and failure details. A later review
cannot approve an earlier attempt. `attempts` counts evaluations.
`corrections` counts transitions between different workspace snapshots,
including handoff edits. An unchanged rerun adds no correction. These counts
cannot see edits before evaluation or establish first-delivery acceptance.
Numbered attempts must be contiguous. Older records retain filename order
and their original checkpoint format.

For a planned before/after comparison, use the experiment commands below. They
retain the hypothesis and declared configurations before admitting fresh runs.
Small pilot samples are descriptive, not statistical proof.

## Run an Improvement Experiment

Separate diagnosis, [case authoring](case-authoring.md), comparison and
adoption. Identify observed evidence, expected behavior, correction owner,
editable scope and stop conditions. Reuse representative cases. Resolve
missing inputs that affect validity before comparing results.

Stop on changed expectations, candidate identity or scope, unavailable
independent review or an exhausted sample budget. Retain failures and pending
reviews. Report the missing prerequisite, hypothesis, owner change, compared
configurations, per-case attempts, comparison path and recommendation.
A missing valid comparison is inconclusive. Never dispatch agents, authorize
a retry or change policy from a result.

Use one experiment for one improvement hypothesis. Write a definition inside the
project, for example `tmp/agent-evals/owner-comparison.json`:

```json
{
  "formatVersion": 1,
  "hypothesis": "An explicit owner lookup reminder reduces incorrect-owner edits.",
  "failureEvidence": "Illustrative pilot only. Replace with a sanitized real failure and evidence reference before drawing conclusions.",
  "change": {
    "layer": "skills",
    "description": "Add an owner lookup reminder to the task workflow.",
    "files": ["docs/ai/workflows/agent-task.md"]
  },
  "configurations": {
    "baseline": "Record exact model, settings and original instruction configuration here.",
    "candidate": "Record the same model/settings and the proposed instruction change here."
  },
  "mode": "agent",
  "samplesPerCase": 2,
  "development": ["docs-routing", "bugfix-range"],
  "holdout": ["feature-ownership"]
}
```

These three existing cases illustrate the mechanism; this split is not evidence
that the cases represent a particular real-world failure. Choose representative
cases and the sample count before observing results. Configurations are operator
attestations: record model/settings/context and apply them to the executing
session yourself. The CLI neither configures nor invokes a model. Answer-informed
or scripted executions must use `replay`, including demonstrations of this guide.

```sh
node scripts/agent-evals/cli.mjs experiment owner-comparison tmp/agent-evals/owner-comparison.json
node scripts/agent-evals/cli.mjs trial owner-comparison baseline docs-routing owner-before-1 coder-1
```

The trial command prepares a fresh run and returns its prompt, workspace,
configuration, partition and sample number. Use the existing `admit`,
`regression` where applicable, `evaluate` and `review` commands for that run.
Repeat for the declared development cases and sample count in both variants.
Use a fresh execution context per independent sample. Retries within a run stay
one sample; reports disclose the number of evaluation attempts.

The baseline instruction sources are frozen at experiment creation. Only the
listed captured instruction files may differ in the candidate. The candidate's
complete source set is frozen at its first trial. Run each variant with its exact
source configuration; switching variants may require explicitly restoring that
variant's instruction files in the isolated project worktree. The tool never
rewrites those files. Complete semantic reviews while the run's suite is current.
Historical reviewed baseline results can then be compared with the candidate.
Use `change.files: []` for a configuration-only experiment with unchanged files.

After every planned development sample has a terminal result, holdout trials
become available. An automatic failure or a rejected semantic review is terminal;
a missing evaluation or pending review is not. The first holdout release freezes
the development evaluation IDs and snapshots. Revising that evidence, tuning the
candidate again, or exceeding the planned sample count requires a new experiment.

```sh
node scripts/agent-evals/cli.mjs trial owner-comparison candidate feature-ownership owner-holdout-1 coder-1
node scripts/agent-evals/cli.mjs compare owner-comparison
```

Holdout is a procedural partition, not a secret test store: the repository's
cases are readable, and the CLI cannot enforce an agent's memory or prevent
someone using `prepare` outside an experiment. Do not use holdout feedback to
retune the same experiment. Record prior exposure and retire exposed cases from
claims of unseen generalization; future improvement needs fresh reserved cases.

`compare` saves an immutable result under
`tmp/agent-evals/.experiments/<id>/comparisons/`. It includes the frozen hypothesis,
configurations, changed instruction paths, exact run/evaluation references,
source revisions, and per-case/per-partition counts:

- planned samples, attempts, corrections and separate first and latest counts
  for passed, failed, pending and missing samples
- candidate minus baseline pass rates for the first (`firstPassRateDelta`)
  and latest (`passRateDelta`) evaluations, each withheld until the respective
  counts are complete on both sides
- improved, regressed, unchanged or incomplete outcomes for the latest results

Inspect the first counts even if the latest results improved. A missing first
review stays pending. A later correction does not replace it.

No aggregate rate pools unlike cases. The overall outcome is incomplete while
any group is incomplete; otherwise any regression takes precedence over gains
elsewhere. Inspect all groups even when the overall outcome is incomplete.
Failed runs cannot be replaced with fresh runs in a filled slot. Existing runs
cannot be imported retroactively. All runs inherit the experiment's one mode,
so replay and observed-agent results cannot mix. Local actor labels and evidence
remain unauthenticated, as with individual runs.

Comparison exit status is `2` for incomplete, `1` for a complete comparison with
regressions or an invalid operation, and `0` for a complete improved/unchanged
comparison. Zero does not mean all tasks passed or prove the hypothesis: equal
failure rates are unchanged, and a small observed gain is descriptive. Review
failures, exposure, configuration fidelity, attempt counts and confounders before
deciding whether to retain a proposed change.

Fixtures, evaluation code, oracles and rubrics must stay fixed within an
experiment. Improvements to those owners create a new benchmark; they cannot
be presented as an agent gain against the old benchmark. Historical reports
remain readable. Add representative cases using [case authoring](case-authoring.md).

## Architecture and Evidence Ownership

The data flow is:

```text
versioned case + repository contracts
-> exclusive prepared workspace + baseline evidence
-> pre-edit plan admission
-> candidate edits + optional failing regression checkpoint
-> frozen source snapshot + candidate tests + trusted behavior oracle
-> exact-snapshot semantic review
-> grouped failure report -> bounded correction -> new comparable run
```

- `catalog.mjs` owns case identities, prompts, allowed files, expected routing,
  and review criteria. Format `1` is a new tool-local persisted contract;
  unsupported versions reject. It does not migrate other tool histories.
- `engine.mjs` owns preparation, evidence, snapshot identity, subprocess lifetime,
  review admission and aggregation. Each evaluation captures source before and
  after its checks and rejects concurrent mutation. It does not cache mutable
  candidate output. Summary validates each run once, then aggregates that result.
- `experiments.mjs` owns version-1 experiment definitions, fresh trial assignment,
  frozen variant sources, holdout release and comparison artifacts. It consumes
  the engine's reports instead of rerunning tests or interpreting raw test output.
  Each comparison snapshots each evaluated run once and reads shared current
  contract sources once per invocation; a later comparison refreshes evidence.
  Experiment versioning is separate from existing version-1 run records.
- `__tests__/behavior-oracle.mjs` owns independent behavior assertions. Candidate
  test success and the agent's prose cannot replace these assertions.
- `cli.mjs` exposes these operations and exit states. It never dispatches a model,
  starts another agent, changes a source checkout, or merges a PR.
- Current product specifications, owners and formal tests define behavior.
  Fixture results cannot certify a product change.

Source evidence includes the repository commit, retained suite and contract
source bytes in `suite.json`, and fingerprints of those bytes and the candidate
files. Reports list the captured instruction paths under `instructions`.
The runner cannot attest to actual reads or activation. It reports
`observedReads` as `unverified`. Review the evidence separately before
attributing any effect to a procedure. Dirty suite edits identify a different
benchmark revision.
Historical reports remain queryable with `currentSuite: false`, grouped under
their retained fingerprint and interpreted with their original review rubric.
They cannot receive new verification or review
against changed rules. Any candidate edit makes its previous evaluation stale.
Local reports and prepared workspaces stay under ignored `tmp/agent-evals/`.
Do not commit task transcripts, credentials, or local run artifacts.

Each verification subprocess has a five-second timeout, bounded output, recorded
PID and exit state. Node permissions allow reads of the candidate and the exact
oracle as needed, deny writes, and do not grant network, child-process or worker
capabilities. Tests run without process isolation so they need no child-process
grant. These limits constrain accidental effects; Node permissions and local
hashes are not an OS sandbox or independent protection against hostile code or
a same-user actor rewriting the runner and its records. Do not use this pilot
to execute hostile third-party candidates or to authorize deployment.

## Improve the Owning Layer

The contributor owns the improvement. Use the failed criterion and
[owning layer](../../workflows/agentic-engineering-system.md#apply-the-feedback)
to choose one authorized correction. Preserve the failing example and its
expected outcome. Rerun the same cases and inspect the actual contract delta.
Keep different suite fingerprints in separate groups. The tool supplies
evidence. Results grant no authority to change rules or accept a candidate.

### Automation Assessment - Not Implemented

This tool records attempts. It cannot schedule work, dispatch agents, edit
rules, retry, merge or run in the background. Any future automated proposal
would require explicit file scope, fixed grading and acceptance criteria,
untouched holdouts and review before adoption. Preserve authorization boundaries.

Unattended retries would require a fixed authorized task, attempt, time and
cost limits, owned cleanup, interruption and retained failures. Stop on
repeated nonprogress or required input. Semantic rejection cannot authorize
indefinite retries.

## Permanent Verification

Synthetic regression checks run for affected local, PR and main changes.
They exercise isolated fixtures without scheduling an assessment or creating
a record of observed agent performance. The source planner assigns each
catalog reference to its consuming tests.
Shared evaluation code selects every dependent suite. Experiment tests use
both development and holdout references. Each isolated suite must account
for its own fixture setup and positive, negative and hostile outcomes.
When adding a case, include a replay test, its reference selection and
the corresponding process expectations. The following commands run the
complete evaluator test set.

```sh
yarn test:agent-evals
# Equivalent without an installed worktree dependency state:
node --test scripts/agent-evals/__tests__/*.test.mjs
```

The suite replays corrected fixtures and rejects faulty candidates, including
wrong owners, misrouted App links, stale commands, overwritten drafts,
incomplete validation, unmatched visual evidence, hardcoded capabilities,
edits before admission, scope violations despite correct output,
weak tests hiding the bug, broken or weakened regressions, stale/self reviews,
invalid identities/versions, retained historical suites, separate replay/agent
counts, shared contract-read counts, CLI exit states, symlinks, write denial,
and timeout cleanup. Experiment coverage includes frozen definitions and
variants, pending and missing samples, sample-budget enforcement, holdout
release, regression detection, stale evidence, immutable comparisons, CLI exit
states and shared-read/snapshot work counts. Run `yarn test:agent-evals` to verify the evaluation machinery. The source
plan selects the affected test directly. Observed model quality requires
actual agent runs and an independent review.
