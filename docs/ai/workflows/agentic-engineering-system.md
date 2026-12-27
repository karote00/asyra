# Agentic Engineering System

The repository development loop connects four existing responsibilities:

```text
Skills -> Architecture -> Verification -> Failure analysis -> improve the owning layer
```

The ordinary entry is [Repository Agent Task](agent-task.md). An implementation
or documentation request activates this route through `AGENTS.md`; the user does
not need to remember workflow commands. Read-only questions keep their existing
lightweight path. Execution is single-agent unless the user explicitly requests
otherwise.

## Four Layers and Their Owners

| Layer            | Repository owner                                                                                                         | Observable result                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Skills           | Checkout `.agents/skills/`, workflow commands, and the task routing guide                                                | The agent selects a procedure and the minimum applicable source contracts from the requested outcome         |
| Architecture     | Framework/App ownership contracts, bounded task scope, type/lint boundaries, existing safety hooks and product contracts | Changes stay at the canonical owner and inside authorized scope; enforcement claims identify the actual gate |
| Verification     | Formal tests, naming/lint/build gates and visual-review contracts                                                        | The completion claim cites applicable executed evidence and preserves unresolved limits                      |
| Failure analysis | Original request, actual results and reviewed evidence                                                                   | Reproduce the failure and correct its first cause within scope                                               |

A passing adapter test alone cannot establish that a native hook ran.
Task routing adds no provider, agent dispatch, runtime dependency or product
authority.

## Apply the Feedback

| Observed failure                                    | Smallest useful correction                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| Wrong workflow or missed procedure                  | Improve the owning workflow or skill, retaining its source-of-truth links |
| Correct output obtained by changing the wrong owner | Correct the ownership boundary or its applicable guard                    |
| Passing tests conceal wrong behavior                | Strengthen the formal oracle and retain a failing regression              |
| Existing cases never exercise the failure           | Add a regression at the responsible owner when authorized                 |

Use concrete recurring failures to drive changes. Do not add global rules,
scorecards, or additional process solely because a task was difficult. Normal
product work retains its own bounded scope; workflow improvements outside that
scope become explicit follow-ups.

## What Completion Means

Completion requires the requested behavior, bounded review and applicable
verification. For changes to this system run the permanent tests, naming,
lint and directly affected repository checks before commit and PR creation.
Keep unresolved evidence visible. Rehearsed outcomes cannot establish a
success rate or a change in agent quality. Such a claim requires comparable
fresh tasks, fixed expectations and independent semantic review.
