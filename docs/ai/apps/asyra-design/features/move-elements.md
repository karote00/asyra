# Feature: Move Elements

## Canvas Move Source

- `src/features/move-elements/feature.ts`

## Trigger

- event: `input.drag`
- mode: session
- priority: `8`
- exclusive: `true`

## Behavior

1. Start

- active only when primary tool is `select`
- blocked when Shift is held (preserves selection-toggle semantics)
- blocked while path-editing mode is active
- blocked when hovered element is locked (`lock=true`)
- drag start inside current selection bounds (even on empty space) moves the
  existing selection without replacing it
- if drag starts on an unselected unlocked element, selects that element as the
  drag target with `undoable: false`
- resolves unlocked targets once through `movementApis.targets`. Keep authored
  parent-local coordinates separate from any existing computed overrides.
- keeps the Framework session and its ordered shared delivery policy. The
  document session reports remote editor presence through Awareness.

2. Update

- apply the movement threshold to the first accepted sample. Once moving,
  compare each delivered workspace point with the previous point before
  building any rows. Skip identical points and retain reversals.
- With no remote editor, submit only changed axes through
  `core.updateLocalComputedData`. Compute displacement from the authored
  start. An axis that returns to its start displays its previous evaluated
  value. Local preview leaves Props, document publication, storage and
  History untouched. Design enables Preset's `liveComputedUI` so X and Y
  follow the applied values during a held gesture, including a selected Group.
  A separate non-undoable deselection can follow Escape.
- While a peer is present, publish movement through the canonical plural
  property command with immediate shared delivery and the gesture's
  `replace-latest` History key. The first shared sample includes the net
  displacement from the authored start. Stay on that route for the remainder
  of the gesture, even if the peer disconnects.
- Ordinary shapes, Groups and Vectors use the same position fields. A move
  never edits Vector topology or normalizes parent Group geometry.

3. End

- For a solo move, submit the net axes once through
  `core.updateElementProperties`, including a newer release point. Compare
  against the authored start even if Render already shows the final value.
  A move back to the original point leaves no document edit.
- For live collaboration, submit only a newer final point. Returning to the
  start is a real shared update. The outer transaction finalizes one History
  entry for the gesture.
- A click inside the selection bounds still selects the hovered target or
  clears the selection on empty space.

4. Interruption and rollback

- The existing `commit-current` policy finalizes the latest movement on Escape,
  tool switching, pointer cancellation or interruption by another command.
  Undo during movement can replay that gesture through Redo.
- A rejected end or rollback restores displaced local presentation fields.
  Factory owns rollback of canonical writes and selection. No manual history
  record, document snapshot or peer geometry is stored in Awareness.

## Verification

- The move Feature tests verify changed axes, repeated points, evaluated
  overrides, return to origin, failure and a peer joining during a gesture.
- The Undo/Redo and collaboration browser cases verify held preview, release,
  interruption, durable replay, and convergence before and after release.
- The opt-in Taipei area drag case measures the full drawing with both panels,
  checks each preview batch and requires one release publication.

## Layers Hierarchy Move

### Sources

- `src/features/layer-hierarchy-move/index.ts`
- `src/controllers/layer-pointer-session.ts`
- `src/controllers/layer-move-source.ts`
- `src/controllers/layer-drop-intent.ts`
- `src/controllers/layer-move-session.ts`
- `src/contents/contents-panel.tsx`

### Trigger

- app-owned Layers DOM pointer session: `input.layerHierarchyMove`
- mode: session
- priority: `110`
- exclusive: `true`
- cancel policy: `commit-current`

### Behavior

1. Pointer-down derives one complete source from the clicked row and current
   app selection. Locked, missing, duplicate, workspace, stale, or mixed-parent
   sources reject as a whole.
2. Pointer capture and drag feedback begin only after
   `FEATURE_MOVEMENT_THRESHOLD.layerHierarchy`; a below-threshold interaction
   remains ordinary row selection.
3. Pointer updates project one UI-local `before`, `after`, `inside`,
   `workspace`, or `invalid` state. They do not write hierarchy, geometry,
   history, or publication.
4. Pointer-up over a valid target invokes
   `hierarchyApis.moveElements(...)` exactly once. The request index is measured
   in the final target child list after moved ids in that parent are removed.
5. Scene Tree returns canonical moved-id order; the feature applies that exact
   post-selection in the same intended transaction.
6. Escape, pointer cancel, lost capture, unmount, invalid target, or outside
   drop clears all presentation state and creates no hierarchy request.
7. A successful inside drop on a collapsed Group expands it only in UI-local
   state after canonical commit.

### Boundaries

- Layers owns pointer routing, source/drop intent, selection policy, and
  presentation.
- Preset owns Group-boundary coordinate conversion and bounds normalization.
- Scene Tree owns final validation, canonical order, parent membership, index,
  self/cycle prevention, and mutation.
- Factory owns the one transaction, rollback, undo/redo, and publication.
- Render receives only the committed canonical hierarchy for the same entity
  and engine handle.
- Collaboration remains transport-only; remote permission, ordering,
  duplicate, and conflict policy stay app/backend-owned.
