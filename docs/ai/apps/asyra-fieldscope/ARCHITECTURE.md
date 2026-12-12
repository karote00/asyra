# Architecture

The [FieldScope scene SDK](../../../../sdk/fieldscope/README.md) owns the shared domain, projection, spatial contracts and camera geometry. The app consumes `@asyra/fieldscope` package exports. Farm documents contain validated settings and a generator identity. Runtime state and scene revisions stay local.

Within the SDK, `domain` produces engine-neutral geometry and layout from an admitted farm configuration. `render-app/site-projection.ts` assembles immutable spatial descriptors once for each applied configuration. `render-app/spatial-layer.ts` projects those descriptors through the framework render layer. `engine/spatial-contract.ts` preserves App rigid/yaw admission and pairs it with neutral Preset receipts; `engine/three-engine.ts` supplies App lighting and admission policy to `@asyra/preset/spatial-engine`, which owns Three.js objects, camera, GPU resources and disposal. Shared projection, bounds and Camera controls come from `@asyra/preset/spatial`; no App copy of those mechanisms remains.

`runtime/bootstrap.ts` owns Core initialization, configuration transactions, configuration subscriptions, scene replacement, and teardown. The React workbench composes independent controls and subscriptions. It must not become a second canonical farm model.

## Update boundaries

Completed configuration edits, Undo, and Redo replace the site projection once. Camera motion, layer toggles, film opacity, panel visibility, and unfinished editor input do not rebuild geometry. Runtime-owned SiteGeometry retains admitted cultivar shapes by netTop/netBottom (at most two entries) and repeated cultivation primitives by their complete dimensions (at most 32 entries). The latest envelope, terrain, cultivation and crop projections are independently retained by their scalar dependencies. Plant assignments and admitted instance arrays survive net-only edits; width, strip topology, soil inset and longitudinal planting dimensions invalidate them. SpatialLayer submits changed admitted descriptors only; unchanged shapes and their GPU buffers are reused. Runtime-local weak bounds reuse immutable model extrema while current transforms still determine scene bounds. Changed dependencies invalidate the relevant product; teardown clears retained products. Renderer admission receipts only recognize detached, deeply frozen products; caller identity is not validation.

Crop variants and placements are domain outputs. The renderer consumes completed instance transforms and triangle meshes; it must not decide crop species, spacing, ripeness, or water shape. Camera fitting consumes the bounds of actual instance transforms without expanding every plant's vertices.

The harvester evaluates geometric clearance for bounded simulated motions. Hardware control, a backend service and a calibrated crop damage solver remain outside this composition.

SceneTree owns the canonical structured settings element and its transaction history. SpatialLayer owns derived 3D output; retained projections are neither editable state nor a second SceneTree. This composition follows the public custom-composition guide rather than copying the design app's 2D schema.

UI language is owned by `ui/i18n/locale.tsx` and its typed message catalogs. Its provider wraps the existing workbench without replacing runtime or configuration ownership. Language-neutral `ConfigurationError` codes/parameters originate in the configuration validator; UI error formatting never parses localized strings. Locale changes bypass site projection, scene admission and history.

## Harvest feasibility domain

Lane, crate/load, energy and hazard assessments are engineering studies.
The [historical owner flow](plans/harvest-robot/inspector-flow.md) documents
their assumptions. Transfer to the [installed assembly](specs/harvest-robot.md#installed-robot)
requires new evidence with the current mounting, geometry and load.

## Articulated harvester

The farm and operating console use the chassis, leg chains, arm asset and interchangeable tools assembled by `engine/harvester-rig.ts`. The greenhouse driver installs the rig in the field camera's world pass. The farm runtime selects a station between planting rows on an in-bay soil strip that fits the walking footprint. The camera and operating console consume that station. The console bounds forward and reverse travel to keep the feet inside the strip. When there is no fitting strip, the greenhouse remains editable and field operation is unavailable. Farm edits can move the station. Camera navigation reuses the installed rig.

The manual console binds its controls to `domain/harvester-session.ts` and applies the session pose to those same joints. The wrist bench isolates one arm and its tools. The component drawings and the operating flow are recorded in the [articulated harvester plan](../../../../apps/asyra-fieldscope/design/arm-study/PLAN.md).

## Canonical scene handoff

SiteGeometry retains original source triangle ownership, fruit metadata and plant
identities alongside its existing admitted shapes and planting groups. Bootstrap
publishes one immutable scene source after each accepted canonical farm update;
reads perform no generation or assessment. Source meshes are taken before layer
visibility, so hidden crop/net/structure geometry remains available to future
observation and collision consumers. Source partitions reference original shared
vertex indices and assign each triangle once; rendered botanical output remains
unchanged. Scene retirement and teardown invalidate the handoff. The single-fruit session projects the selected source through support, cutting,
transport and deposit. In [continuous harvest](plans/completed/continuous-harvest/plan.md),
the operation owns a finite source queue and one inventory. Only a verified
release at stable support commits a deposit. Projection and clearance use
the same per-instance triangle offsets to retain the remnant and exclude
earlier cut partitions. The next search consumes the previous terminal pose
and occupied liner. The field remains the immutable source of truth for the
planting. Plant metadata is simulator input and provides no sensor measurement.

The run schedules bounded clearance work and movement on the existing display
clock. It restores the visible joints before yielding and publishes changes to
the operator panel independently of the camera. A stopped or retired operation
cannot schedule later motion. Resume checks the active operation, load, pose
and mounted assembly and rechecks the interrupted swept segment. The operator
can explicitly leave the simulation to begin a new run.
