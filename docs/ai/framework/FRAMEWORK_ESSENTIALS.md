# Framework Essentials

## Prime Directive

Asyra is a **deterministic execution kernel for declarative information modeling systems**, not a single product UI.

Any implementation decision must preserve:

- UI independence.
- Engine replaceability.
- Predictable state flow.
- Explicit extension points.

Asyra Design is the best-practice reference for combining Framework mechanics
with a complete App. Starter is an accessible Framework starting point, not the
architecture standard. Adapt the reference to the user's capabilities and scope;
see the [complete data-driven contract](ARCHITECTURE.md#complete-data-driven-contract).

## Composability review

When designing or reviewing a Framework change, use the
[composability questions](rules/composability-review.md) to check how the
affected behavior fits into a larger operation or a different host. Keep
domain choices in the App. Extract shared mechanisms when actual use across
Apps demonstrates a common architectural need.

## Core Tenets

1. Framework Core vs App Domain

- Framework packages provide orchestration and primitives.
- App-level defines domain behavior, aggregation, and workflows.
- Preset provides optional official defaults, intentionally shared App foundations,
  and preset profile policy (not app-domain owner or canonical runtime owner).

2. Deterministic Data Flow

- Any product intent from a human, machine, UI, automation, AI, device, or
  external command source enters through a feature.
- Features call framework APIs.
- State changes are transaction-bounded.
- Authored Props and local computed presentation are distinct. Scene resolves
  Props into computed values; optional animation/presentation modules may update
  computed values alone, preserving authored data. Module removal restores the
  current base through projection, not by writing a presented frame into Props.
- Render and presentation-dependent UI, bounds and picking consume computed
  detail, including changes with no Props event. Raw metadata/hierarchy and
  authored-value controls retain their own source semantics. Committed document
  publications separately drive durability. Render owns frame scheduling and
  does not interpret product actions. Verify computed-only updates and base
  restoration without changing authored data, history or persistence; see
  [the architecture rationale](ARCHITECTURE.md#authored-state-and-computed-presentation-are-separate-boundaries).
- Load, undo/redo replay, and future remote synchronization are state-apply
  paths, not new product intents; they use migration/validation/apply contracts
  instead of inventing parallel feature decisions.

3. Extension-first Design

- Register components, features, properties, render layers, and schemas.
- Prefer registry-driven expansion over hardcoded branches.

4. Safe by Default

- Runtime updates: valid -> write; invalid -> reject.
- Property-load validation follows the Props owner's declared fallback/diagnostic
  contract; this is not permission to replace an invalid App document, geometry or
  failed product path with fabricated output. App admission may reject the candidate.
- Migration is app-owned; validation safety is framework-owned.

## Extensible Runtime Guarantees

Asyra products should be assembled from framework runtime contracts, preset defaults, and app-owned feature behavior.

The framework guarantees:

- feature isolation: features define bounded behavior and mutate state through API boundaries
- transaction grouping: one intended user action maps to one intended undo commit
- local failure atomicity: failed, validation-rejected, or explicitly
  rollback-cancelled transactions reverse their rollbackable journal without
  creating undo/redo history
- explicit durability: runtime commit and persistence acknowledgement are
  separate observable states
- schema safety: invalid runtime writes are rejected and invalid load values fall back deterministically
- preset replaceability: defaults are optional, movable, and replaceable by product owners
- render boundary safety: render is an output/interaction bridge, not a data authority
- engine replaceability: render orchestration consumes the abstract
  `@asyra/render-engine` contract; preset binds the official `2D` or `3D` provider
  through Core, while apps bind custom providers only with profile `CUSTOM`

## Current System Position

- `feature-system` is active decision/session runtime.
- `ui-context` is a convenience layer in core startup, not mandatory for custom apps.
- `render` is the active framework adapter/orchestration package;
  `render-engine` owns its abstract contract, and `render-engine-pixi` is the
  default concrete implementation selected by preset.
- The default package exports provide shared singleton instances for convenience;
  exported classes allow consumers to own selected package instances without
  requiring an all-or-nothing runtime container.
- Current transactions provide action grouping, undo/redo replay, automatic
  local rollback, synchronous commit validation, explicit cancel policies, and
  optional shared-channel delivery. This is application-layer ACID-inspired
  behavior; it does not claim database serializable isolation or distributed
  transaction guarantees.
- `ai-agent-runtime` is an optional inert-until-composed orchestration package.
  Feature System and app-owned action/schema/permission/transaction adapters
  remain authoritative; model output is never canonical state.

## Non-negotiable Constraints

- No Pixi imports outside `@asyra/render-engine-pixi`.
- `@asyra/render` and concrete engines meet only through
  `@asyra/render-engine`; they must not import one another.
- App-level should use `core.xxx`/approved app APIs, not internal package singletons.
- Cross-package imports must use `@asyra/package-name`.
- Only `create-app/<app>/template` is generated output; maintain each CLI's
  package, executable, tests, and documentation in `create-app/<app>` directly.
- Framework Changesets target fixed-allowlist packages under `packages/*`.
  CLI and root versions
  follow the manual staged contract in
  `rules/release-version-topology.md`.
- Pre-release legacy behavior must be upgraded or deleted; do not keep unreleased old flows as product fallbacks. See `rules/pre-release-legacy-removal.md`.

## Implementation Checklist (Every Change)

- confirm ownership boundary first (framework vs app)
- run ownership triage: user customization vs preset default vs framework runtime owner
- if placed in preset, confirm it is optional default wiring that helps users start quickly
- before moving App behavior into Preset, review the
  [Feature evaluation criteria](rules/extension-patterns.md#evaluating-app-features-for-preset)
  with the developers who will use it
- keep engine selection in composition and engine execution behind the
  abstract contract
- keep runtime flow deterministic
- expose extension via registration, not branching
- preserve load validation/fallback semantics
- remove stale pre-release branches instead of keeping them as compatibility fallbacks
- update framework docs when contracts change

## Optional shared spatial foundation

Preset owns optional shared App foundations through explicit entries:
`@asyra/preset/spatial-contract` provides pure descriptor admission,
`@asyra/preset/spatial` provides neutral incremental projection and presentation
bounds, and `@asyra/preset/spatial-engine` provides the concrete Three.js adapter
and resource lifecycle. Official `3D` composition uses the deferred adapter with explicit INPUT, SELECTION and UI_CONTEXT defaults (or no defaults) and optional neutral light/shadow settings. CUSTOM selects its provider explicitly;
default 2D composition remains unchanged. Apps own scene contents, lighting,
domain validation, camera choices, movement and interaction policy. This shared
boundary does not transfer canonical runtime ownership from Core or introduce
Office domain semantics into Framework.
