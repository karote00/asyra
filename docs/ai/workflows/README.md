# Workflow Commands

Use [agent task](agent-task.md) for ordinary requests and direct commands.
Choose the relevant workflow and procedures from the requested outcome.
Apply the same scope, checks and handoff when a command is named.

## Commands

- `/feature <description>`
- `/refactor <description>`
- `/bugfix <description>`
- `/docs <task>`
- `/framework-api-change <scope>`
- `/app-feature <feature-name>`
- `/runtime-refactor <area>`
- `/geometry-clipping-bugfix <scope>`
- `/deprecate-package <package>`
- `/golden-path-enforcement <scope>`
- `/docs-reality-check <scope>`
- `/plan-done-closeout <plan>`
- App visual review rule overlays: `app-visual-review-rule-overlay.md`

Repository automation contracts:

- task/plan association, worker preflight and closeout evidence:
  `task-context.md`
- workspace build, generated-template, and release validation:
  `package-release-validation.md`
- manual App deployment and recovery: `app-cloudflare.md`

## Authoring Rule

Workflow files should:

- define intent and routing
- reference source-of-truth docs
- define minimal output contract

Workflow files should not:

- duplicate detailed architecture/business rules
- hardcode fast-changing implementation details

## Find the owner

Keep the [task boundary](../framework/rules/bounded-task-scope-and-closure.md)
and [Git policy](git-commit-push-policy.md). Use the applicable entry and
its local instructions. Verify affected consumers across owner boundaries.

- [Framework request routing](../framework/REQUEST_ROUTING.md) maps topics to package contracts.
- [App index](../apps/README.md) lists the responsible product, instructions and specs.
- [SDK](../sdk/README.md) covers embedding and packaged consumers.
- [Tools](../tools/README.md) covers repository automation and developer support.

Open known paths directly. For an unfamiliar request, translate the intent to
repository terms and search the current checkout with `rg` or `git grep`. Check
symbols, public exports, implementation, callers and formal tests. Include
untracked work when relevant. Use exact references for rename and deletion
checks. Expand to adjacent owners only when behavior crosses a boundary.
Verify findings against current sources. Historical records provide context.

## Shared Output Contract

Choose a concise format unless the request or an applicable contract requires
one. Preserve [task context](task-context.md#shared-context) in handoffs and PRs.
Report what changed, its owner and why. Include contract changes, reproduction
steps, handoff details, risks, open questions and next steps when relevant.
For each requested outcome and preserved behavior, give the command or
observation, actual result, source and relevant evidence. Group outcomes
only when the same evidence covers them. State missing, failed, skipped or
pending checks and the limits they impose. For verified reuse, identify the
producer and why the inputs still match.

For example, a browser assertion can confirm a drag committed on release
while a requested side view still lacks a matching capture. Report the drag
result and leave that view unverified. A task may finish while its parent
plan, review or release remains open. Claim only the verified stage.
Follow [local validation](local-affected-validation.md#reporting-coverage) for
selection and reuse, [stage guidance](../framework/rules/release-update-guidance.md)
for each workflow's outputs and [diagnostics](diagnostics.md) for operations.

## Agentic Engineering System

[`agentic-engineering-system.md`](agentic-engineering-system.md) maps Skills,
Architecture, Verification, and Evals to their executable owners. The
[agent eval tool](../tools/agent-evals/README.md) prepares repeatable tasks,
checks source and test evidence, and aggregates reviewed failure patterns.

## Visual Review Contract

Any workflow that claims app visual correctness must follow `app-visual-review-rule-overlay.md`.
Passing E2E output alone is not enough for a visual completion claim.
