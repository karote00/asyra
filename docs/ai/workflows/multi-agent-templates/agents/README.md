# Opt-in project agent role templates

The eight role files are inactive templates. Keep single-agent execution
unless the user explicitly requests multi-agent work for the current task.
A role, Goal, hook, skill or workflow cannot authorize delegation, edits,
external actions or Git operations.

## Refactor review

Use the [refactor goal and review loop](../../refactor.md) for every package.
The following are coordination responsibilities for a blind review. A
coordinator who knows the implementation or earlier findings can administer
the comparison but cannot serve as the blind design reviewer.

- **Coordinator** fixes the task, source, scope, authorized actions and
  acceptance criteria. Keep previous findings, expected answers and scores
  private until reports are frozen. Verify evidence and coverage, own the
  Goal and report the final decision.
- **Chief of Staff** works in a fresh isolated context. Technical inputs
  are limited to the agreed original design, the seven ownership principles
  and current scenario descriptions. Supply only those excerpts or precise
  permitted reads. Exclude current implementation, test bodies, prior
  findings and other reviewers' reports throughout. Derive the minimum
  responsibilities, necessary effects, decision boundaries and falsifiable
  acceptance conditions. Flag conflicting requirements. Freeze this design.
- **Engineering Lead** independently reviews the entire agreed candidate,
  accounts for every in-scope line range and traces decisions to consumers.
  Record the initial assessment before receiving the frozen design. Compare
  both accounts and resolve each discrepancy with evidence. Preserve
  dissent and escalate only genuine product or authority decisions.

Use the applicable specialists below. Review assignments are read-only,
including for roles that can implement or integrate in a later authorized
stage. Leave unrelated roles inactive. Respect the available concurrency
limit by scheduling independent reads in waves if needed.

| Role                    | Independent question                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `product_architect`     | Who first knows each fact? What could invalidate it before the next decision?                           |
| `algorithm_engineer`    | What executes through the last helper, how often, and where does its cost appear?                       |
| `correctness_reviewer`  | Which observable invariants survive composition, failure, recovery, reentry and retirement?             |
| `feature_engineer`      | Which supported entry reaches each path, and who consumes its result?                                   |
| `verification_engineer` | Which real failure would each assertion detect? What can its substitutes conceal?                       |
| `evidence_researcher`   | Which original and current requirements support the decision, and which claims lack evidence?           |
| `git_integrator`        | Where did each unit of work go between the two source versions, including across package boundaries?    |
| `blender_operator`      | For an authorized Blender assignment only, what do the actual source scene and exported artifacts show? |

Start blind readers in fresh contexts. Give each only the role, allowed
inputs, source identity, task limits and evidence expected. Do not forward
the conversation, suspected issues, named problem locations or previous
answers. If a reader sees prior findings, record the exposure and exclude
affected claims from independent scoring. Use fresh evidence if needed.

Freeze individual reports before sharing the design with the reviewers.
The Lead and specialists challenge their own assumptions, then the Lead
reconciles the evidence. For gaps, ask for the missing kind of evidence
without naming the expected finding. Keep the initial verdict, each
revision and its reason separate. Report first-pass and reviewed results
against the same criteria. A successful comparison establishes only the
scope tested. Keep review notes in the authorized task context.

## Leader coordination

Carry the [task context](../../task-context.md) through handoffs and PRs.
Keep the original plan association and closeout owner. For a restricted
design review give the reader the original source identity and permitted
scenario material. The coordinator verifies the live checkout and retains
the implementation details. Reading the design never requires joining
an implementation worktree.

Before any authorized implementation, review the complete design, handoffs,
failure cases, prerequisites and preservation of accepted behavior. Give
each worker the selected task, relevant role instructions, exact source,
current contracts, required cases, exclusions and checks. The worker
verifies the contract before editing. Use one writer per worktree. Keep the
same worker for a continuing assignment when its context is appropriate.

Review the complete change and affected consumers together. Resolve
supported findings coherently and rerun affected checks on the candidate.
Workers return evidence, source identity, open questions and limitations
to the leader. Avoid polling other workers. Use completion events where
available. No assignment closes its parent plan or grants permission to
[commit, push, open or merge a PR](../../git-commit-push-policy.md).

## Runtime binding and verification

Use the shared model in the [opt-in example](../config.opt-in.example.toml)
for all roles, including the two independent leadership assignments.
Keep specialist effort in each role file. Choose leadership effort for
the assignment. Record actual settings when comparing runs.

For explicit dispatch, supply the selected instructions, shared model and
applicable effort through the available host interface. If configuration
activation is separately authorized, apply only the selected templates to
the task session, preserve existing settings and restore them afterward.
Verify the effective binding before attributing a result to a model or
role. A filename or thread title cannot verify activation. Keep the
repository default disabled.

<a href="https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agents" target="_blank" rel="noopener noreferrer">Codex custom agent format</a>
