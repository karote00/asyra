# Package: @asyra/props-manager
Use `new PropsManager(new PropertyRegistries())` for independent schema and
property constructor registries. Pass that PropsManager to the corresponding
SceneTree and Core. The parameterless constructor uses the shared defaults.
Schema validation, inheritance, type redefinition and cleanup use the same
registries as the receiving manager.

## Responsibility

Property component data model and validation runtime.

## Source Structure

```text
packages/props-manager/src/
  components/     # runtime primitives (base component + shared change plumbing)
  factories/      # component instance creation
  manager/        # runtime manager + subscribes + component accessor
  registries/     # property definition/schema/state registries
  index.ts        # public exports + bootstrap subscribe init
```

## Owns

- property component instances
- element property registry
- property schema registry
- load-time fallback and runtime reject logic
- detached cloning of nested declarative property-definition values used by
  the package owner and Core facade
- detached cloning of property-component config registrations before Core
  stores or returns declarative definitions
- `PropertyRegistrationOptions`, the shared duplicate-registration option
  contract used by schema and property-component registries

## Rules

- Runtime update: valid -> write; invalid -> reject
- Load value: valid -> write; invalid -> fallback
- No document-version migration logic inside package
- Property components are data-focused runtime units; app/business workflows (for example auto-layout policy or unit-conversion policy) must stay in app-level APIs/features.

## Runtime Contracts

1. Component creation

- all property components are created through `factories/create-property.ts`
- id creation/loading is centralized in the factory path
- id-first property manipulation is exposed by manager APIs (`getPropertyById`, `updatePropertyById`)

2. Validation

- base component applies schema validation for load/set/update behavior
- package owns fallback/reject behavior for property data
- schema value kinds remain disjoint: `object` accepts `null` or a non-array
  object, while arrays require `array`
- manager-level `validateLoadData(...)` skips malformed entries before component creation
- `validateLoadData(...)` returns an owner-issued, instance-bound, one-shot
  artifact; `applyValidatedLoad(...)` accepts only that complete artifact and
  does not rerun validation

3. Change tracking

- manager records property changes for transaction integration
- add/remove/update paths stay consistent with manager change tracking
- Factory transaction and History options are passed through unchanged. Props
  Manager does not decide whether a requested History mode is supported.
- Field records without caller or change options share a frozen default
  channel policy for one preparation batch. Each new batch owns its own
  default. Explicit options keep their individual values.
- When a mutation materializes entirely as stable `UPDATE_PROPERTY` evidence,
  including fields of an existing record component, Props Manager may attach
  the complete before/after candidate and stable event keys derived from the
  owner event name, property id, and field key. Those keys let later sparse
  frames omit unchanged fields without changing History identity.
- Record lifecycle mutations still forward the requested History options, but
  do not fabricate a partial `replace-latest` candidate. Factory trusts the
  owner-issued candidate when present and otherwise retains ordinary
  append-only History.
- multiple compatible removals produced by one exact `REMOVE_PROPERTY`
  payload remain one ordered canonical removal event; Props Manager does not
  expand that owner batch into one Factory handoff per component
- pending change buffer is cleaned at transaction end to prevent cross-action leakage

4. Load state application

- `load(...)` remains the raw convenience facade and delegates to
  validate-then-artifact-apply; artifact apply is replace-style

5. Registration lifecycle

- `PropsManager.getPropertyIdsByType(type)` reports active and replay-retained
  deleted property ids for unregister/redefine safety.
- `unregisterPropertyRegistration(type, manager?, scope?)` checks usage before any
  mutation. Active or replay-retained instances throw
  `PropertyRegistrationError` with stable `PROPERTY_TYPE_IN_USE` code and
  detached property ids. `scope` defaults to `all`; target-owned cleanup may
  explicitly remove only `schema` or `runtime` while preserving the sibling
  registration.
- missing schema/constructor registration returns the structured
  `PROPERTY_REGISTRATION_NOT_FOUND` result without touching other types.
- safe `all` unregister removes the existing schema and runtime constructor
  together and reports exactly which registrations were removed; a custom
  definition can then be registered without duplicate tolerance.
- individual `unregisterPropertySchema(type)` and
  `unregisterPropertyComponent(type)` primitives return whether their registry
  entry was removed.

6. Property relation ownership

- config-mode `children.childType` is retained as a declarative definition so
  Core can remove/define that relation by rebuilding the constructor atomically
- Props Manager owns one forward owner-to-children index and one reverse
  child-to-owners index. Relationship components do not allocate one
  subscription or closure per child edge.
- A child property emits only its own canonical `UPDATE_PROPERTY` evidence.
  `resolvePropertyAncestorIds(...)` returns the ordered affected ancestor
  closure so Scene can perform one local computed projection batch without
  synthesizing duplicate parent property writes.
- constructor-mode child/dependency logic is opaque and must declare a local
  `registration.relations` entry; hard dependencies use `unregister-source`
- unknown property types are diagnosed and skipped during load; the factory no
  longer constructs `CUSTOM` as an implicit fallback
- `unregisterPropertyRegistration(type, scope)` owns low-level schema/runtime
  cleanup. Core's `unregisterPropertyType(type)` coordinates the complete graph
  capability and delegates final cleanup here.

## Current Extension Points

- element property registration
- property component registration
- schema and property-component registration options
- property component change subscriptions (Setter.on)
- property schema registration
- state registry for UI/derived helpers

## Declarative Redefinition Owner

Props Manager owns the low-level definition handoff used by Core's bounded
property-type redefinition facade:

- `getDeclarativePropertyTypeDefinition(type)` projects a complete normalized
  config-mode definition and returns a deeply detached value;
- `commitDeclarativePropertyTypeDefinition(type, definition, manager?, validateRelations?)`
  passes the normalized candidate to the optional relation check before
  staging the complete schema/config runtime and atomically
  committing both registries;
- active and replay-retained instances reuse the stable
  `PROPERTY_TYPE_IN_USE` registration failure;
- constructor mode, schema/runtime drift, invalid complete definitions, and
  commit failure use `PropertyTypeDefinitionError` with stable codes;
- failed commit restores the exact prior schema, constructor, config, and child
  configuration;
- the config runtime derives defaults, persistence, value projection, unit
  projection, runtime reject, and load fallback from the committed definition.

## Canonical Property Mutation Batch

Ordinary non-structural `values` operations validate the requested fields and
produce their exact before/after changes. Apply writes those fields directly;
it does not call property `save`/`load`, construct full-owner snapshots, clone
values or freeze the result. The same changes supply transaction evidence and
replace-latest History candidates. The complete batch is validated before any
write; one-shot preparation checks only affected fields and their registration
lifetime. A rejected handoff restores those before values through the owner.
App callers use the existing Core facade, not a second local implementation.
One prepared value batch resolves each type's constructor, child relation and
field schema index once. These references live only with that preparation;
registration revisions are checked once per type before application. Every
supplied value still runs its field validator, and every target retains its
instance identity and before-value checks. Re-registering either constructor or
schema rejects the stale batch before any write. This does not add a persistent
registry cache or reuse the structural snapshot/creation artifact.
Immediate delivery and History candidates reuse accepted field event envelopes;
the candidate is attached through a separate first envelope to avoid a cycle.
Each actual value change still emits its own event in order. History identity
encoding is prepared once per live property instance/id and field, using weak
instance ownership; it does not serialize unchanged identities on every gesture
sample or cache any authored/computed value.

Configured property components also expose `projectValueChange(key, value)` for
the Scene-owned applied-change handoff. It uses the same `valueKeys`, dynamic-key
and child-value conversion policy as full `getValue()`, but projects only the
provided field. Non-presented fields return `undefined`. Ordinary value changes
must not call `getValue()` again to discover what already arrived in the event.
Custom derived components without this optional capability retain their existing
full value projection; Apps must not emulate property projection rules.

The structural creation/removal contract below is a distinct operation and must
not be reused to implement ordinary position, dimension or other value edits.

- `preparePropertyMutationBatch(...)` validates the complete ordered
  schema/ID/relationship graph and produces one owner-issued, one-shot
  `PreparedPropertyMutationBatch`.
- `applyPreparedPropertyMutationBatch(...)` materializes the prepared
  child-first snapshots, registers all new instances through one
  `registerMany(...)` boundary, updates the relationship indexes, and hands one
  ordered evidence batch to the transaction owner.
- Synchronous field replay resolves adjacent updates to the same property once
  per batch while active membership stays stable. Each event still invokes the
  registered setter in order with its own options. A different ID, replacement,
  staged membership or nested batch cannot reuse a stale component.
- Add and remove replay are batch-symmetric at the transaction boundary:
  compatible component snapshots from one source payload are handed off once
  in source order, while a batch of one retains the same shape.
- Prepared creation snapshots are the canonical apply input. Apply does not
  serialize and deep-compare every newly created component again; custom
  constructors are responsible for obeying their registered schema and
  relationship contract.
- A later invalid operation rejects during complete preflight, before the first
  component, relationship index, evidence, or transaction write. A one-item
  request uses the same batch shape.

These exports are the package-owner handoff for Core coordination, not an app
composition bypass. Apps use the Core public facade. Constructor-mode behavior,
semantic field migration, relation changes, render, and UI remain outside this
owner; constructor-mode customization keeps the unregister-then-define flow.

## Explicit Runtime Reset

`PropsManager.resetRuntime(): void` is the explicit Core lifecycle handoff after
work is quiescent. It rejects active creation/reuse/mutation batches before any
change, attempts every live/deleted component cleanup hook, clears canonical
state and relationship indexes, and invalidates all prepared artifacts. A
cleanup failure is reported after state is retired; Core must remain closed.
Hooks release resources synchronously without creating new canonical work.
Schemas, constructors, Scene and other manager instances remain separate owners.
Ordinary `load`, `dispose` and `reset` retain their compatibility semantics.

## Notes

- `manager/props-manager.ts` is the runtime center for add/remove/update/load/save.
- `registries/property-schema.ts` is the single schema entry point used by base component validation.
- `registries/property-component.ts` is the component-constructor registration entry point used by property factory creation.
- `factories/create-property.ts` is the only component creation path (id load/register included).
- this package does not own builtin schema definitions or builtin property component implementations; builtin registration is handled by `@asyra/preset`.

## Validation Checklist

- Property load/save round-trip is stable.
- Invalid runtime writes are rejected without corrupting stored values.
- Schema updates are reflected in component validation behavior.
- Declarative definition reads and committed results are deeply detached.
- Declarative schema/runtime commits are atomic and preserve child config.
- Registration removal is rejected while active or replay-retained instances
  use the type; `unregister -> define` leaves no stale schema, constructor, or
  relationship index entry.

## Shared Property Layers - Admitted Contract

Implementation is governed by the active framework-first section of
`docs/ai/knowledge/plans/composable-domain-knowledge-v1-plan.md`; admission is
not a claim that all consumers already implement it.

A declaratively registered property can be independent, an explicitly marked
`sharedSource`, or source-backed through `PropertyInheritance`:

```ts
interface PropertyInheritance {
  sourceId: string
  overrides: Record<string, unknown>
  childBindings: Record<string, string>
}
```

A source-backed record serializes `id`, its registered `type`, and `inheritance`.
It does not serialize inherited effective values. An independent source keeps
ordinary registered fields and `sharedSource: true`. Sources cannot inherit;
chains, type mismatch, missing references, unknown fields and invalid effective
values reject before mutation. Capabilities derive from declarative registration,
not an App type list. Opaque constructor registrations remain valid independent
components but do not acquire implicit inheritance support.

Local field presence is canonical even when its value equals the source. Reset
removes that presence. Detach materializes effective values and owned children
once, changes only the selected binding, and retires its source dependency.
Child bindings resolve source membership by identity; a leaf override does not
copy the entire collection or freeze future source membership. Existing property
indexes own both source and child dependency edges. Indexed propagation and
unaffected-owner work counts are formal acceptance criteria.

Canonical deltas distinguish field presence, child links and source intent.
Undo, compensation and remote replay preserve unrelated fields instead of
replacing an entire override map. Load validates complete structural references
before replacement; existing scalar load-fallback policy does not authorize
flattening an invalid inheritance graph. Public App callers use Core coordination.

Sharing requires an independent same-type source. A target with explicit overrides
or child bindings must be reset or detached before rebinding; re-sharing cannot
silently discard its local intent. Independent targets may explicitly choose a new
source. Property target reads expose logical child slots separately from resolved
components, so first local isolation does not retarget a subsequent gesture frame.
