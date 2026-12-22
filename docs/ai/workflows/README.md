# Workflow Commands

This folder defines command entrypoints. These files should stay lightweight and reference-driven.

Ordinary implementation and documentation requests enter through
[`agent-task.md`](agent-task.md); the agent selects the applicable command and
skills without requiring the user to supply the workflow name.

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

Start with [agent task](agent-task.md). Keep the [task boundary](../framework/rules/bounded-task-scope-and-closure.md)
and [Git policy](git-commit-push-policy.md) throughout. Choose only applicable entries.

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

Report the changed behavior and owner. Include contract changes, reproduction
steps and handoff details when relevant. For each requested outcome and preserved
behavior, give the command or observation, actual result, source and relevant
evidence. Combine outcomes when the same evidence covers them. State missing,
failed, skipped or pending checks and the limits they impose. When reporting
verified reuse, identify its producer and why the inputs still match.

For example, a browser assertion can confirm a drag committed on release
while a requested side view still lacks a matching capture. Report the drag
result and leave that view unverified. A task may finish while its parent
plan, review or release remains open. Claim only the verified stage.
Use [diagnostics](diagnostics.md) for operational work.

## Agentic Engineering System

[`agentic-engineering-system.md`](agentic-engineering-system.md) maps Skills,
Architecture, Verification, and Evals to their executable owners. The
[agent eval tool](../tools/agent-evals/README.md) prepares repeatable tasks,
checks source and test evidence, and aggregates reviewed failure patterns.

## Visual Review Contract

Any workflow that claims app visual correctness must follow `app-visual-review-rule-overlay.md`.
Passing E2E output alone is not enough for a visual completion claim.
