# Architecture

The [FieldScope scene SDK](../../../../sdk/fieldscope/README.md) owns the shared domain, projection, spatial contracts and camera geometry. The app consumes `@asyra/fieldscope` package exports. Farm documents contain validated settings and a generator identity. Runtime state and scene revisions stay local.

Within the SDK, `domain` produces engine-neutral geometry and layout from an admitted farm configuration. `render-app/site-projection.ts` assembles immutable spatial descriptors once for each applied configuration. `render-app/spatial-layer.ts` projects those descriptors through the framework render layer. `engine/spatial-contract.ts` preserves App rigid/yaw admission and pairs it with neutral Preset receipts; `engine/three-engine.ts` supplies App lighting and admission policy to `@asyra/preset/spatial-engine`, which owns Three.js objects, camera, GPU resources and disposal. Shared projection, bounds and Camera controls come from `@asyra/preset/spatial`; no App copy of those mechanisms remains.

`runtime/bootstrap.ts` owns Core initialization, configuration transactions, configuration subscriptions, scene replacement, and teardown. The React workbench composes independent controls and subscriptions. It must not become a second canonical farm model.

## Update boundaries

Completed configuration edits, Undo, and Redo replace the site projection once. Camera motion, layer toggles, film opacity, panel visibility, and unfinished editor input do not rebuild geometry. Runtime-owned SiteGeometry retains admitted cultivar shapes by netTop/netBottom (at most two entries) and repeated cultivation primitives by their complete dimensions (at most 32 entries). The latest envelope, terrain, cultivation and crop projections are independently retained by their scalar dependencies. Plant assignments and admitted instance arrays survive net-only edits; width, strip topology, soil inset and longitudinal planting dimensions invalidate them. SpatialLayer submits changed admitted descriptors only; unchanged shapes and their GPU buffers are reused. Runtime-local weak bounds reuse immutable model extrema while current transforms still determine scene bounds. Changed dependencies invalidate the relevant product; teardown clears retained products. Renderer admission receipts only recognize detached, deeply frozen products; caller identity is not validation.

Crop variants and placements are domain outputs. The renderer consumes completed instance transforms and triangle meshes; it must not decide crop species, spacing, ripeness, or water shape. Camera fitting consumes the bounds of actual instance transforms without expanding every plant's vertices.

SceneTree owns the canonical structured settings element and its transaction history. SpatialLayer owns derived 3D output; retained projections are neither editable state nor a second SceneTree. This composition follows the public custom-composition guide rather than copying the design app's 2D schema.

UI language is owned by `ui/i18n/locale.tsx` and its typed message catalogs. Its provider wraps the existing workbench without replacing runtime or configuration ownership. Language-neutral `ConfigurationError` codes/parameters originate in the configuration validator; UI error formatting never parses localized strings. Locale changes bypass site projection, scene admission and history.

## Canonical scene handoff

SiteGeometry retains original source triangle ownership, fruit metadata and plant
identities alongside its existing admitted shapes and planting groups. Bootstrap
publishes one immutable scene after each accepted configuration update.
Layer toggles affect visibility only. The source partitions reuse the original
vertices and assign each triangle once. Teardown invalidates the scene.
