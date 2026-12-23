# Asyra Framework Context

This folder is the AI framework context for **Asyra**:
**a deterministic execution kernel for declarative information modeling systems**.

Framework-first rules:

- Core is UI-agnostic.
- App-level domain logic is first-class.
- Builtins are optional and movable.
- Transactions bound canonical edits. User interruption defaults to
  commit-current. On failure or explicit rollback, the Factory reverses
  rollbackable journal entries. Check the [session policy](rules/data-flow-and-transactions.md#audit-an-action)
  and the [Feature lifecycle](packages/feature-system.md#authoring-a-feature).

## New here?

Start with [`GETTING_STARTED.md`](GETTING_STARTED.md). It maps product-building,
Framework learning, API lookup, package ownership, implementation workflow, and
verification to the smallest authoritative document. Humans and AI agents can
use the same entry point.

For consumer-facing embedding contracts and SDK plans, start with the
[SDK guide](../sdk/README.md).

For App implementation, use [Design's complete walkthrough](../apps/asyra-design/ARCHITECTURE.md#complete-app-architecture-walkthrough)
and the [portable composition guide](../../public/start/custom-composition.md).
Design is the best-practice reference; adapt its relevant owners to the user's
needs. Starter provides a flexible starting point, not a substitute App standard.

## Reference map

Use [request routing](REQUEST_ROUTING.md) for a known task. Follow the
required context level in `AGENTS.md` and select additional references by
the affected boundary. Use [interpretation priority](#interpretation-priority)
to resolve overlap.

- Start with `GETTING_STARTED.md` for orientation. For implementation use
  `FRAMEWORK_ESSENTIALS.md`, `CODING_STANDARDS.md` and `WORKFLOW.md`.
- Check ownership and behavior in `packages/*`, `ARCHITECTURE.md`,
  `API_SURFACES.md` and `RUNTIME_MATRICES.md`.
- Find constraints in [rules](rules/README.md), `CONSTRAINTS.md`,
  `SECURITY.md` and `RELEASE_SUPPORT.md`. Use the priority below for design
  and practice guides.
- Track active work in `PLANS.md`. Completed plans in `plans/completed/*`,
  decisions in `decisions/releases/*` and audits in `audits/*` are history.
  See [decision rules](../decisions/README.md) for global guidance.

## Interpretation Priority

When docs overlap, follow this order:

1. `rules/*` (hard constraints)
2. `design-principles/*` (decision rationale)
3. `packages/*` (ownership/contracts)
4. `golden-paths/*` (project-approved implementation flow)
5. `BEST_PRACTICES.md` (general guidance)

`golden-paths` is Asyra-specific and takes priority over `BEST_PRACTICES.md`.

For every bug, [prove the failure](rules/bugfix-test-first.md) with a formal
test before implementation. Strengthen or add a failing regression when
needed. Across Framework, Preset and Apps, fix the first incorrect owner
and [avoid downstream patches and fallbacks](rules/no-patch-fixes.md).

## What This Context Optimizes For

- Framework reuse across multiple apps.
- Strict package boundaries.
- Consistent extension patterns.
- Migration-safe persistence.
- Fast defaults with opt-out flexibility.

## Expected Usage

- AI and humans should treat these docs as implementation contracts.
- If implementation and docs diverge, update docs in this folder as source-of-truth.
