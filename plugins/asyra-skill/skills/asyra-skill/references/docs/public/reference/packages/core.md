<!-- Generated from docs/public/reference/packages/core.md; edit the source and regenerate. External links may describe a newer revision. -->

# `@asyra/core`

Strict public composition facade and lifecycle coordinator for current Asyra
Framework capabilities.

## Owns

- registration timing, startup ordering, readiness, and teardown coordination
- curated package facades for registration, canonical operations, load/save,
  input, rendering, optional Collaboration, and diagnostics
- one pre-start render-engine provider and an engine-neutral default adapter
- origin-neutral coordination of already validated canonical changes

## Does not own

App-domain rules, UI presentation, concrete engine resources, collaboration
wire policy, persistence backend policy, permissions, or the proposed future
Core Kernel.

## Compose when

Use Core for the supported public Framework composition and for app extensions
that cross canonical package owners. A lower-level package test may intentionally
compose its owner directly. Do not treat the current no-provider compatibility
branch as a public server/headless lifecycle.

## Public entrypoints and prerequisites

- `@asyra/core` - default singleton, `Core` class, concrete facade, and curated
  helpers
- `@asyra/core/contracts` - side-effect-free public contracts for consumers and
  independent backends
- `@asyra/core/canvas-pipeline-debugger` - opt-in visual diagnostics facade

Visual startup requires a browser host and a render provider. Configure the
provider before `core.start(...)`. Register Features before startup or once
Core is ready.

For local data that must follow one live element instance, use
`core.getElementLifetimeToken(id)` as a WeakMap key. It returns `undefined`
for a missing element. A replacement gets a fresh key even if its ID matches.
Use document IDs for storage and transport.

## Lifecycle, inputs, outputs, and failure

During startup, Core pauses registration, validates the composition, prepares
optional Collaboration, initializes the renderer, attaches input when a canvas
exists, starts observers and loads canonical data.

Keep the cleanup function returned by `core.registerInputKeyCombinations(...)`.
Calling it during startup throws `COMPOSITION_CLOSED` and leaves the mappings
intact. You can retry after startup succeeds or fails.

`core.start(...)` then passes the Core instance's Input System, System Context
and Render to its Feature System. Pending Features bind to those instances
before Collaboration activates and Core publishes readiness. A binding failure
prevents readiness. Features registered after startup use the same instances
without a separate initialization call.

Complete replacement is explicit: `await current.resetRuntime()` terminates the
exclusive runtime and returns a fresh, unstarted Core for composition and load.
It does not reopen `current` or change ordinary load/destroy semantics. The App
must stop admission and call outside old Feature work. Startup still in progress
rejects reset; cleanup failure prevents a successor and identifies its owner
phase. The default export becomes the successor only on success, so callbacks
must capture their own runtime's Core instead of reading that live export later.

Before retirement, `current.preflightLoad(document)` runs the normal canonical
checks without applying data or emitting load notifications. It returns readonly
diagnostics and rejects invalid hierarchy while the current document remains
intact. Trusted migration hooks must be pure and deterministic; this check does
not replace validation when the successor loads the document.

`getRuntimeState()` exposes handoff state. Old facade/Feature calls reject after
retirement. Composition integrations retain owned cleanup through
`registerRuntimeCleanup(key, cleanup)`, which Core awaits after canonical and
registration cleanup. Complete reset requires all installed integrations to
participate; it is not support for concurrent isolated runtimes, a reload, or a
timeout-based claim that arbitrary asynchronous code has stopped.

## Relationships

Core coordinates Factory, Feature System, Input, Persistence, Props, Reactive
Events, Render, Scene Tree, Selection, System Context, UI Context, and Utils
through their owner APIs. Preset installs through the strict
`CorePresetInstallAPIs` subset. App and package extensions use public facades,
not Core's internal dependency container.

## Maintained use path

Read [the Core App implementation guide](../../start/custom-composition.md#build-one-complete-data-path)
before wiring editing, persistence and UI. Observe document changes through
`subscribeToSharedPublication(...)`; transaction status and explicit `save()`
serialization are not an incremental autosave API. The guide covers the
App-owned delivery queue, acknowledgement, schema granularity, scoped
subscriptions, computation reuse and complete document replacement.

Start with [information models](../../learn/information-models.md). Then choose
the [official 2D Preset](../../start/preset-2d.md) or a
[custom composition](../../start/custom-composition.md).

## Replacement and disabled behavior

Consumers may use the default shared singleton or construct a `Core` with the
intended package instances. Providers, renderer, persistence sources, hooks,
and optional Collaboration are replaceable through declared pre-start APIs.
Without a render provider, only Core's narrow existing no-canvas compatibility
path applies; it is not a no-dependency Headless contract.

## Support, migration, and deprecation

Current support is the browser/Core composition. `CoreBasicAPIs` and
`CoreExtensionAPIs` form the concrete facade; `@asyra/core/contracts` is the
safe contract-only subpath. The future Core Kernel is unscheduled. Migration
must not bypass public facades or assume multiple isolated runtimes without
formal proof.

## Rendered subtree inspection

`core.captureElementSnapshot(elementId, maxDimension = 1024)` returns a fresh
PNG of a canonical element subtree through Render and the configured engine.
It flushes pending projection, excludes editor overlays and camera framing, and
does not change the document, selection or Undo history. Missing targets or
unsupported capture throw; callers must explain unavailable review.

## Canonical sources and release inventory

- <a href="https://github.com/karote00/asyra/blob/main/docs/ai/framework/packages/core.md" target="_blank" rel="noopener noreferrer">Package contract</a>
- <a href="https://github.com/karote00/asyra/blob/main/packages/core/package.json" target="_blank" rel="noopener noreferrer">Package manifest</a>
- [Current runtime roadmap](../../learn/runtime-boundaries-roadmap.md)

Version and all three public entrypoints are generated from the package
manifest. The documentation gate verifies this guide against the current
release package set.

## Spatial queries

Core delegates `projectSpatialPoint`, `getSpatialRayAtClientPoint`,
`raycastSpatial`, `convertSpatialPoint`, `getSpatialBounds` and
`pickSpatialAtClientPoint` to Render. These transient queries require the spatial
query capability and do not change document state or history. See
[Render spatial queries](render.md#spatial-queries) for coordinate and identity
contracts.


## Applied scene observation

`core.subscribeToAppliedSceneChanges(subscriber)` observes readonly canonical
Scene Tree change batches for that Core's Scene Tree owner before a subsequent
command reads the projection. It preserves changed IDs and field/record details;
it is distinct from committed document publications used for storage/transport.
The returned function unsubscribes, and runtime retirement releases the source.
Other Scene Tree owners do not notify this subscriber. Props-derived values still
use the canonical property projection and registered property-channel observation;
this API does not synthesize property changes or replace load/replacement admission.
