# Headless Core and Core Kernel Future Plan

## Status

Unscheduled post-release target. This file preserves future intent only. It is
not active implementation authority, has no delivery date, creates no current
release blocker, and must not be used to claim a supported Headless Core API.

Research authority:
[`../research/headless-core-and-core-kernel-architecture-research.md`](../research/headless-core-and-core-kernel-architecture-research.md).

## Future Objective

Explore and, when explicitly activated, design a deterministic runtime for
non-visible and machine-facing information-model products. The long-term target
may let apps use canonical state, validation, transactions, persistence
contracts, Features, and registered actions without activating Render, browser
Input, or UI adapters.

The broader Core Kernel direction may also separate deterministic infrastructure
from optional runtime adapters so visual, non-visible, AI-facing, server, worker,
and future domain products can share one owner model without making the
Framework responsible for app domain knowledge.

## Technology evolution

Headless Core asks which operations can run without a visual interface. A
related question is how people and AI can change those operations safely as
products grow. Both depend on explicit ownership and observable behavior.
The runtime phases below can proceed without a new language or compiler.

Even if AI emits machine code directly, a later edit still needs names for
domain concepts, rules for valid changes and a way to trace dependencies.
Together these descriptions form a language for maintaining the system.
Keep them reviewable and versioned. Treat each binary as a reproducible
output of a specific model, implementation and toolchain.

Use TypeScript and the existing
[declarative architecture](../ARCHITECTURE.md#complete-data-driven-contract)
as the baseline for six proposed stages. Apps define domain rules. The
Framework owns execution, validation and transaction boundaries.

1. **AI-assisted development.** Have AI propose a Feature, its schema and
   focused tests through existing extension points. Check that a registered
   action and the equivalent UI gesture produce the same document change,
   undo history and rollback behavior on failure.
2. **Structured behavior and computation.** Describe the inputs, permitted
   writes, invariants and derived results of that operation. Reuse existing
   registrations wherever they carry this information. Once a headless
   lifecycle is proven, run the same cases without visual adapters.
3. **Derived computation graphs.** Generate dependencies from those
   declarations. Compare the graph with actual reads and work counts through
   [normal callers](../rules/computation-ownership-and-reuse.md). Moving a
   [BIM column](../../../../apps/asyra-bim/e2e/owner-isolation.spec.ts) should
   reuse its mesh. Changing its geometry must invalidate the affected result.
4. **Selective compilation.** Profile the remaining work after eliminating
   redundant computation. Try WebAssembly, native machine code or GPU kernels
   for a measured bottleneck. Include startup and data transfer in comparisons.
   Reject speedups that violate the product contract. Under
   [Sim's method](../../apps/asyra-sim/specs/original-part-method-v1.md),
   finding a close pair of surfaces must still allow detection of penetration
   elsewhere in the same parts.
5. **Automated target selection.** Let AI select an execution target and
   optimization strategy from verified options. Record the workload, platform,
   measurements and decision so another build can reproduce the choice.
   Retain the baseline if there is no end-to-end benefit.
6. **AI-maintained semantic model and intermediate representation (IR).**
   Have AI change one rule in a versioned model, derive the IR and regenerate
   every selected target. Trace a failing case back to the owning rule. Adopt
   the model as the single source of truth only if reviewers can inspect,
   reproduce and reverse the change without editing generated instructions.

### Proposed flow from intent to execution

An AI agent can help an author change the product model. The execution
kernel can then run the accepted definitions without an AI agent or a UI.
The graph shows the proposed relationship between authoring, execution and
optional compilation across the six stages.

```mermaid
flowchart TD
  intent[Human intent] --> model[Declarative product model]
  agent[AI agent] --> model
  model --> schema[Domain schema]
  model --> features[Feature definitions]
  model --> rules[Behavior contracts]
  model -->|Derive| computation[Computation graph]
  schema --> kernel[Asyra execution kernel]
  features --> kernel
  rules --> kernel
  computation --> kernel
  kernel -->|Baseline| js[JavaScript]
  kernel -->|Selected computations| ir[Intermediate representation]
  ir --> compiler[Compiler and optimizer]
  compiler --> wasm[WebAssembly]
  compiler --> arm[ARM64]
  compiler --> x86[x86-64]
  compiler --> gpu[GPU shaders]
```

The compiler can specialize individual computations. The kernel retains
ownership of validation, transactions and replay across all targets. Each
candidate must pass the same behavior tests as the JavaScript baseline.

## Current Non-Goals

- no `createHeadlessCore()` or `startHeadless()` API in the initial release;
- no new `@asyra/core-kernel` package now;
- no claim that `@asyra/core` currently excludes Render/UI dependencies;
- no registry, Feature, event, transaction, or canonical-owner refactor in the
  current Input System task;
- no delivery estimate, package version, migration promise, or website support
  claim; and
- no multi-runtime isolation claim based only on fresh constructors.

## Candidate Phases When Activated

These phases are a research sequence, not an approved implementation plan:

1. Decision and product contract
   - choose capability level, environments, public surface, isolation target,
     lifecycle, and compatibility boundary;
   - re-audit the current repository and replace stale assumptions.
2. Runtime owner context
   - define how canonical owners, typed events, Features, registries, async work,
     transaction replay, and cleanup resolve one runtime.
3. Kernel boundary
   - separate deterministic composition/startup/readiness from optional browser
     and presentation adapters without a second canonical owner.
4. Optional adapters
   - compose Render, Input, UI, Collaboration, and AI only through explicit
     capability contracts.
5. Public API and migration
   - select package/subpath shape, compatibility facade, lifecycle errors,
     semver, docs, examples, and deprecation path.
6. Environment and isolation proof
   - verify clean Node and claimed worker/browser environments, no unintended
     activation, canonical operations, transaction replay, cleanup, and any
     promised multi-runtime isolation.

## Required Activation Decisions

Before implementation, the product owner must decide:

- one runtime per process or multiple isolated runtimes;
- subpath, new package, or internal kernel;
- no activation, no import, or no dependency-graph guarantee;
- shared versus runtime-owned definition registries;
- synchronous and asynchronous event/transaction owner resolution;
- supported Node, worker, edge, and browser targets;
- required canonical/Feature/persistence behavior without visual adapters; and
- compatibility guarantees for the existing default Core facade.

## Activation Prerequisites

Activation requires all of the following:

- explicit product-owner authorization and selected capability level;
- a new branch from the latest accepted main/integration state at that time;
- a bounded implementation plan identifying the affected owners, handoffs,
  acceptance criteria and tests for each selected capability;
- executable product cases and failing pre-implementation regressions for the
  chosen startup/isolation claims;
- package-boundary, transaction-replay, registry, Feature, and compatibility
  audits against current code;
- an explicit semver/migration decision; and
- clean-consumer evidence for every claimed environment.

## Stop Conditions

- The task cannot state which owner receives a canonical mutation or replay.
- A factory appears instance-owned while event subscribers or registries still
  mutate package defaults.
- “Headless” remains ambiguous between no activation, no import, and no package
  dependency.
- The proposed kernel duplicates canonical state or hides failures behind a
  fallback.
- Public documentation or website content would need to claim behavior before
  executable evidence exists.

## Future Definition of Done

A binding Definition of Done must be written only after the activation
decisions are made. At minimum, it will need exact public API, lifecycle,
environment, owner/isolation, transaction, compatibility, package, example,
documentation, and clean-consumer acceptance criteria.

## References

- [Architecture research report](../research/headless-core-and-core-kernel-architecture-research.md)
- [Completed Input System release task](completed/input-system-environment-neutrality-plan.md)
- [Framework Architecture](../ARCHITECTURE.md)
- [Framework Workflow](../WORKFLOW.md)
- [Bounded task scope and closure](../rules/bounded-task-scope-and-closure.md)
