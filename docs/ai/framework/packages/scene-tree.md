# Package: @asyra/scene-tree

## Responsibility

Own the canonical document entity graph, raw entity state,
element-slot-to-property relations, and local computed projection.

Ordinary target resolution passes requested field values to the canonical Props
owner without copying or freezing them. When all requested keys resolve to one
owner, its values record is
handed off directly; separate records are assembled only when routing fields to
different owners. The first resolved owner is retained directly for that request;
a temporary owner lookup Map is needed only when additional owners are addressed.
Routing does not evaluate one owner's field values before
Props admission. Binding resolution reads the registered
definitions; it does not rebuild insertion contracts for every movement sample.
Computed projection applies affected fields and publishes their before/after
detail using the handed-off values. App presentation consumers use this route,
not an App snapshot/diff/refresh pipeline. Authored and computed writes remain
separate even when unchanged values share references.

Explicit inspection/export reads use the existing Element/Computed owner.
The optional field selection on `getAllComputedData(fields?)` and `Computed.save(fields?)` selects
own enumerable values before materialization, without enumerating omitted keys.
Selected fields populate one record directly. The default remains a full
shallow snapshot. Core validates selections and detaches App reads. A plain
selection of scalar data fields needs only a new record. Nested values and
accessors retain structured cloning. These observations remain local
projections outside persistence and collaboration records. Do not call
these reads to reconstruct values already supplied by computed detail changes.

## Owns

- entity create/remove/update operations
- parent/child hierarchy and ordering
- canonical raw entity fields and entity-level serialization
- element-slot-to-root-property relations and their derived reverse index
- local computed runtime data and ordinary projection-event delivery

## Must Not Own

- UI formatting logic
- render-engine-specific objects
- app interaction policy (tool decisions, shortcuts, session routing)
- property/component identity, lifecycle, schemas, or the property-child graph
- computed data as canonical, shared, historical, or persisted state

## Rules

- Scene Tree is source-of-truth for entity graph state, canonical raw entity
  fields, and element-slot-to-root-property relations. Props Manager is the
  independent canonical owner of property/component state and the
  property-child graph.
- Data changes must go through framework APIs, not direct map mutation.
- Scene Tree can expose read APIs freely; writes stay behind controlled APIs.
- App-level domain behavior may orchestrate Scene Tree writes, but must not
  bypass Core or app API boundaries.
- `UPDATE_ELEMENT_DATA` is canonical Scene evidence for raw `name`, `visible`,
  and `lock` fields. `UPDATE_PROPERTY` is canonical Props source evidence.
  Computed data is neither of those canonical owners.
- Canonical property/source and structural evidence is the path eligible for
  Factory history, SharedDataChannel/CRDT delivery, and persistence. Local
  computed evidence is never eligible for those routes.

### Canonical Source and Local Computed Projection

Computed data is the independently changeable presentation boundary, not merely
a cache that Apps may bypass by observing Props. Canonical Props retain authored
tool values; Scene resolves them into effective element values. An optional
animation module can instead update computed position or other presentation
fields while preserving the authored base. Removing that module restores the
current base through projection, so the same tool remains usable without it.
This is equally necessary for 2D and 3D consumers.

Render and App derivatives of the displayed state, including geometry, bounds,
picking and selection feedback, observe relevant computed changes. An App must
not reconstruct this stream from raw property events or require a simultaneous
canonical change. Authored-value inspectors and raw hierarchy/metadata consumers
retain their declared source. A computed-only integration test must update the
displayed state while leaving Props, saved authored data and document history
unchanged, then restore the current base. This contract reserves module
composition; it does not assert a complete animation module is implemented.

- Local property actions, remote property application, Undo, Redo, and load
  establish canonical Props values first. Element setup initializes computed
  fields from those values; later `UPDATE_PROPERTY` evidence passes through the
  Scene-owned applied-batch subscription as existing detail changes.
- `projectLocalComputedDataFromChanges(...)` is that subscription's handoff.
  Configured properties project only accepted changed fields through their
  `projectValueChange` capability, preserving value identity and excluding
  private/unit fields. Scene resolves current owner relations, compares against
  the current computed field and publishes computed detail without constructing
  element snapshots. Unrelated computed-only animation fields stay untouched.
  Each prepared field carries its equality decision into the computed write.
  A listener that replaces the prior value invalidates that decision, so the
  setter compares against the actual live value before notifying subscribers.
  Custom derived properties and child-to-root projections retain their own
  value projection semantics; Scene does not interpret their private schemas.
- Props Manager exposes
  `resolvePropertyAncestorIds(propertyIds: readonly string[]): readonly string[]`
  as a read-only, ordered, deduplicated closure over its property-child graph.
  Scene uses that closure so a changed nested property can reach each related
  root without duplicating the Props graph.
- Scene maps the resolved property IDs through its
  component-to-element reverse relation index. One shared root property is
  updated canonically once, then projects locally to every current
  `ElementPropertyRelation`.
- `updateLocalComputedData(updates: readonly LocalComputedDataUpdate[], options?: EVENT_OPTIONS): void`
  and
  `patchLocalComputedData(updates: readonly LocalComputedDataPatchUpdate[], options?: EVENT_OPTIONS): void`
  are the only explicit local computed mutation APIs. Both are batch-only; a
  one-element operation uses a batch of one. Value updates retain the last
  unique ID order until reset or replacement. Matching prefixes reuse the
  uniqueness check. Every row still resolves the current active element and
  compares live field values before any writes.
- `projectLocalComputedDataFromPropertyIds(propertyIds: readonly string[], options?: EVENT_OPTIONS): void`
  is the read-current-canonical projection API. It resolves the complete
  ordered Props ancestor closure, maps those properties through Scene's
  reverse relation index, and replaces affected local computed values without
  creating a canonical write. This explicit source restoration API is not the
  ordinary applied-change route and must not be called after each App edit.
- Canonical property subscriptions use applied-batch delivery so successive API
  calls within one transaction read current computed state. Commit-time observer
  delivery does not recompute the same batch. Undo/Redo and rollback still use the
  ordinary applied canonical route; local projections create no history entry.
  Render consumes the applied computed batch immediately, while UI subscribers
  receive it only after the enclosing transaction commits.
- Property input aliases are resolved once per registered component definition.
  Unregister/redefine invalidates that registry-owned index; movement does not
  rebuild it for each element or input sample.
  Within one unique element request, aliases reuse the same resolved property
  owner. Target grouping uses its registered property name without serializing
  identity tuples. Different elements retain separate local intentions even
  when they share a source. Record-only collections are created only for record
  mutations; value changes keep their supplied field references.
- Both local APIs validate the complete batch before mutating the first
  element. Duplicate or inactive element IDs, invalid patch shapes, and
  attempts to write canonical raw keys reject without a partial prefix.
- Value updates emit ordinary local `UPDATE_COMPUTED_DATA` event batches.
  Record/value patches emit ordinary local `UPDATE_COMPUTED_DATA_PATCH` event
  batches. Equal values and missing removals are inert.
- Optional `EVENT_OPTIONS` pass through direct value, patch and property-ID
  projection calls to computed setters, local events and Preset scene changes.
  Canonical property and binding updates forward their effective context.
  Adjacent fields with equivalent options can share one projection. Different
  contexts retain their order. Listeners must treat the options as read-only.
  Separately initiated derived updates have their own context.
- No option suppresses transaction delivery. A live consumer may skip its own
  duplicate work only for values it has applied. A final correction to a
  position or size must still reach it. A preview does not inherit options
  supplied later on commit.
- Local projection does not mutate property components or create a Factory
  transaction. Computed events are excluded from Undo/Redo
  history, rollback evidence, SharedDataChannel delivery, Collaboration
  publications/CRDT, Scene serialization, and persistence snapshots.
- Core exposes same-mission `updateLocalComputedData(...)` and
  `patchLocalComputedData(...)` facades plus the read-only
  `projectLocalComputedDataFromPropertyIds(...)` projection facade. No mixed
  computed/property API or computed compatibility command remains.
- A forced-rollback interaction cancel first clears its transient projection
  caches, then uses the property-ID projection facade to restore current
  canonical Props before cancel cleanup returns. An ordinary Feature System
  `commit-current` interruption instead finalizes through the feature's
  `onEnd` path.
- Preset owns the single ordinary computed-event batch consumer for Render and
  UI Context. It sends each semantic change to Render once and flushes affected
  UI Context entries once per observer batch; app-derived local state may
  observe the same ordinary batch route, but no shared computed observer runs
  in parallel.
- This local route is also the reserved boundary for a future single-machine
  animation tick, which may update computed state without changing Props or
  producing CRDT data.
- During add/remove, initialization plus parent/children/computed setter changes
  are internal graph side effects and are collapsed before journal publication;
  the explicit ADD/REMOVE event with parent/index metadata is the sole
  reversible scene-tree owner for that graph operation.
- Reversible `addNewElement` records the actual parent id/index after placement,
  and removal records them before graph mutation. Inverse add resolves that
  parent through the owning Scene Tree and restores the same deleted instance
  at the same index.
- `addNewElements` validates all ids and the parent slot before mutation,
  constructs the ordered elements, applies parent membership with one child
  list write that bypasses generic Setter clone/change capture, records one
  reversible add change per ordinary element, and commits the state-owner
  transaction once. Those ordered add records are the sole history, replay,
  Render, persistence, and optional Collaboration evidence; the internal
  clone-free write is not a second event route. It is the canonical owner
  behind Core's `createElementsInParent`; it is not a direct-map fast path.

### Creation Lifecycle

- `addNewElement(...)` and `addNewElements(...)` remain ordinary
  `CreateElementData` conveniences; the scalar API delegates to the same
  batch-of-one path.
- Cross-owner framework creation goes through Core. Core obtains the prepared
  Props property-graph batch and prepared Scene mutation before either owner
  applies.
- Scene `prepareElementInsertion(...)` validates ordinary Scene entries and
  their owner relations without applying them. It also prepares the exact
  relation-index update once.
- Scene `prepareCanonicalElementInsertion(...)` validates detached canonical
  entries and issues the exact frozen element-slot-to-property relations.
  Core passes those relations unchanged to Props rather than asking Scene to
  materialize or register property instances.
- `applyPreparedElementMutation(...)` is the only Scene map, relation, and
  hierarchy apply owner for both prepared mutation kinds. Apply consumes the
  prepared relation-index update directly; it does not serialize each
  materialized element to rediscover or deep-compare the same relations.

These APIs describe data lifecycle; none accepts a local/remote mode or checks
caller origin. An active transaction owner must accept the complete ordered
Scene evidence through one batch handoff.

### Removal Lifecycle

- `prepareSubtreesRemoval(ids)` validates a forest in one preparation. Duplicate
  IDs are rejected; a selected descendant of a selected ancestor is removed once.
  Hierarchy/relation inventories and sibling index maps are shared by the batch.
  Apply retains removed instances in the deleted map, releases relations and
  computed subscriptions, and publishes existing canonical evidence. Consecutive
  leaves use `REMOVE_ELEMENTS`; containers use `CHANGE_SUBTREE` in replay order.
  No new history or collaboration event format is introduced.

- Direct Scene `removeElement(...)` and `removeSubtree(...)` own Scene
  lifecycle only and retain Props.
- `prepareCanonicalElementRemoval(...)` validates an ordered exact flat
  removal; `prepareSubtreeRemoval(...)` derives and validates one complete
  child-first subtree closure.
- Both prepared mutations include exact released relations, orphan property
  roots, retained roots, parent/index evidence, and staleness evidence. Scene
  does not inspect the Props graph.
- Removal preparation derives retained roots from Scene's canonical relation
  index and retains the prepared relation-index update. Apply validates the
  owner-issued monotonic relation revision before consuming that update; it
  does not serialize unrelated active elements or rebuild the whole relation
  set for every replay batch.
- Core owns complete element-plus-property removal: it passes the Scene-issued
  orphan and retained roots unchanged to the prepared Props exact orphan-graph
  batch, then applies the prepared Scene mutation and optional Props batch
  inside the caller transaction.
- Replay and Collaboration use the same origin-neutral canonical Core facade.
  There is no active-property API family or local/remote branch.

A semantic no-op is not successful apply evidence, Scene and Props records are
not reordered, and a later invalid entry leaves no hierarchy, map, tombstone,
relation, transaction, or publication prefix.

## Explicit Runtime Reset

`SceneTree.resetRuntime(): void` retires live and replay-retained elements,
hierarchy, changes and relation indexes, then attempts every retained computed
cleanup hook. It also invalidates all previously issued load, restore and
prepared-mutation artifacts. It emits no canonical mutation or replay and does
not dispose Props or unregister component definitions. Other Scene Tree
instances remain untouched. Cleanup failure is reported after state retirement;
Core must not activate a successor after that failure. Repeated empty reset is
inert. Ordinary load and legacy `dispose()` / `reset()` retain their contracts.

## Extension Points

- register component/entity definitions
- query, remove, and define exact component-property relations through Core
- register component property definitions whose canonical Props values project
  into local computed data
- validate load payload via `validateLoadData(...)` before apply
- consume only that Scene Tree instance's owner-issued one-shot result through
  `applyValidatedLoad(...)`; plain/foreign/reused artifacts fail before mutation
  and validators do not rerun during apply

App-defined property fields use the same projection path as builtin fields.
Scene Tree projects only the complete canonical result of property `getValue()`
into local computed element data during setup or canonical-property event
projection. It does not reconstruct removed or non-projected fields from
schema/defaults, interpret custom field meaning, or become a second schema or
property-graph owner.

## Release-Blocking Group Hierarchy Contract

Scene Tree owns the canonical atomic contract for group-backed hierarchy
mutation, reparent/reorder, and subtree lifecycle behavior.

- Scene Tree owns validation, exact before/after parent/index evidence, cycle
  prevention, one-parent membership, deterministic order, and subtree
  restoration for every registered `isContainer` component.
- The Core-facing operation boundary is ID-based; apps and Preset must not need
  internal Group instances or mutate `parentId`/`children` directly.
- A hierarchy move preserves entity identity and is not modeled as deleting and
  recreating a different entity.
- `moveElements(...)` validates the complete request before the first mutation,
  interprets `targetIndex` against the final target child list, and preserves
  canonical source sibling order for contiguous or non-contiguous ids.
  Local and replay moves validate source/target membership and their ancestor
  paths before any write, without reading unrelated subtrees. Save/load retains
  complete-document validation; no global validity cache or repair bypass exists.
- `removeSubtree(...)`, `restoreSubtree(...)`, and replay through
  `applySubtreeChange(...)` retain exact identity, parent, index, child order,
  and raw Group data. Stale replay evidence fails instead of partially applying.
- Core may call `preflightRestoreSubtree(..., { propertyState:
'pending-restore' })` while coordinating an atomic Props + Scene restore.
  This mode defers only the active-property assertion; all hierarchy and
  relation evidence is still validated, and `applyRestoreSubtree(...)` always
  revalidates the ordinary active-property contract before mutation.
- Preset owns only official Group defaults and basic coordinate/bounds adapters;
  app interaction and UI policy remain outside Scene Tree.

The supported cases and release-gate ownership are defined by
`../plans/completed/group-component-and-hierarchy-behaviors-plan.md`.

## Validation Checklist

- Entity creation updates graph + computed data consistently.
- Ordered batch creation applies parent membership once without generic
  growing-array cloning and keeps every element individually editable and
  reversible through its ordinary add evidence.
- Entity removal cleans graph references.
- Rollback/undo restoration preserves parent ownership and child order.
- Rollback, Undo, and Redo restore canonical raw/Props sources; computed values
  are then derived locally through the same projection boundary.
- Save/load round-trip preserves graph shape, raw state, and
  element-slot-to-property relations. Computed values are excluded from the
  serialized payload and reconstructed locally from canonical Props values.
- Computed projection produces no Factory history/rollback evidence,
  SharedDataChannel batch, Collaboration publication, or persistence write.
- Load validation first applies its documented invalid/unregistered-record
  normalization, then rejects any resulting missing or duplicate membership,
  invalid parent, cycle, or malformed child order before replacing current
  state.

## Component Relation Contract

- component definitions are retained declaratively and each `properties[]` slot
  becomes one graph `detach` relation
- relation identity is component-local `{ componentType, propertyName }`; two
  components may use the same property name with different exact definitions
- remove/define builds the complete next dynamic component class and property
  indexes before swapping registry state
- relation mutation preserves component identity, counters, unrelated slots,
  render registrations, and the property target
- `getElementIdsByType(type)` includes live and replay-retained elements.
  Either blocks structural changes with a structured
  `REGISTRATION_IN_USE` failure

## Canonical batch projection

After canonical apply, each complete Scene Tree mutation batch publishes local
`SCENE_TREE_CHANGED` evidence through the existing applied-projection boundary.
The local payload includes the Scene Tree instance-local `projectionOwner`
symbol; it never enters persisted or network data. Preset filters structural
projection by this identity. Render consumes this evidence once before another
hierarchy API runs.
It no longer reconstructs local hierarchy timing from shared-channel delivery.
UI/effect observers receive batches at the outer transaction end by default.
Explicit immediate previews deliver earlier same-instance local changes first
and are not delivered again at commit;
`sharedDelivery` continues to control collaboration/shared channels independently.
Rollback, Undo/Redo and remote canonical apply use the same Scene Tree owner path.
No projection event creates another journal, publication or persistence record.

Ordered Undo/Redo of raw name/visibility/lock values applies the recorded target
value even when a later pending producer changed that field. Scene Tree derives
fresh before evidence from current canonical data. Ordinary command and remote
stale-evidence validation remains strict; this does not add conflict resolution.
Declared mutation `options` are caller policy, not raw-data evidence. Canonical
preflight excludes only those options from exact semantic comparison; identity,
field order, every before/after value and unknown evidence fields remain checked.

### Hierarchy validation work

Canonical hierarchy validation checks current membership and parent ownership
before detecting cycles. Each validation owns a temporary parent map and a set
of completed paths, so ancestor edges are walked once instead of restarting the
same chain for every element. Nothing is cached across mutations. Plural removal
continues to validate the full canonical hierarchy and reject corrupt membership,
missing parents/children and cycles before writes; Undo evidence is unchanged.


### Canonical batch membership

Group owns its ordered canonical membership. Ordinary batch append inserts only
new IDs and retains insertion evidence rather than copying all previous siblings
for recovery. Public children reads and save expose stable array snapshots,
materialized once per membership revision; later insertion cannot mutate an
already returned snapshot. Existing string-array persistence remains unchanged.
A failed pre-handoff creation removes only its attempted memberships and attempts
independent cleanup. After accepted handoff, Factory remains the recovery owner.

## Owner-local Property Binding - Admitted Contract

The active shared-property task extends the existing element-to-property relation
owner. Scene resolves `{ elementId, propertyName, path }`, where each path entry
is `{ key, childId }` for one registered child relationship. Retained targets may
also require exact expected source/binding identity. Row indexes are not retained
mutation authority. First local override allocation must preserve the logical
child selected by a gesture; later frames cannot fall back to editing its source.

Target routing and root binding resolution share the component registry's property
input index. A binding still requires an exact property name, current root ID,
matching property type and active canonical relation. Value changes do not require
rescanning registered definitions; unregister/redefine invalidates the existing
registry index. No second binding cache or persisted state is introduced.

Props prepares source/override/child records; Scene prepares root binding changes;
Core coordinates their atomic application. Different owners may override one
source field differently. Raw source writes remain explicit source operations.
Local computed projection reads resolved effective values and creates no history,
publication or persisted mirror. One existing Factory/Session boundary owns the
user action. Implementation and complete peer/history/reload evidence remain
required by the active plan; these declarations do not assert completion.

## Property input rejection

ElementPropertyInputError identifies an unsupported registered property key with elementId and propertyKey before property application. Core re-exports this owner error. Registered custom properties and aliases use the same resolution; element metadata uses its existing data mutation API. Broken registrations, missing owner relations and other internal failures remain distinct errors. SceneTree does not classify AI recovery, route metadata edits or report enclosing transaction settlement.
