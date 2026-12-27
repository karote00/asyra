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

Start with one action and the result its caller needs. Separate required
behavior from a suggested mechanism. Use the current design and contracts
to identify who decides, who can write and what other owners may rely on.
Trace the input, applied change and derived results through the last affected
reader. Check timing, lifetime and any information lost along the way.

Verify symbols and public exports against current docs, implementation and
formal tests. Trace relevant Core APIs, Preset defaults, shared utilities and
registries through instances and callers, including shortcuts, input and
custom providers where applicable. Identify the first divergence. Before
adding or optimizing a step, check which requirement would fail without it.
Prefer removal or reuse when the contract still holds. Explain conflicts
and their impact. Stop for direction if the change would exceed scope.

Open known paths directly. Translate unfamiliar terms and search the current
checkout with `rg` or `git grep`. Include relevant untracked work and exact
references for renames or deletions. Follow only affected boundaries.
Use history for context and verify findings against current sources.

## Shared Output Contract

Check the original outcomes against actual evidence, including preserved
behavior. Passing checks can omit a requirement. Compare what changed
at the producer with what reached the consumer, including required order.
For example, a successful drag assertion cannot verify a missing side view.
If a test conflicts with the contract, resolve the discrepancy at its owner.
[Prove equivalent failure detection](../framework/rules/test-layering.md)
before retiring coverage.

Keep the report concise unless a specific format applies. Carry
[task context](task-context.md#shared-context) through handoffs and PRs.
Explain the change, owner and rationale. Include relevant contract changes,
reproduction, handoffs, risks, open decisions and next steps. Match each
outcome to its command or observation, result, source and evidence. Group
only outcomes supported by the same evidence. Explain exclusions. For reuse,
identify the producer and why the inputs still match. Report failed, skipped,
missing or pending checks and their limits. Claim only the
verified stage. Parent plans, reviews and releases can remain open.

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
