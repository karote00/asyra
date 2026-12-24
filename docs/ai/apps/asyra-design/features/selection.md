# Feature: Selection

## Sources

- `src/features/selection/feature.ts`

## Selection Feature

### Trigger

- event: `input.drag`
- mode: session (`onStart` used)
- priority: `5`
- exclusive: `false`

### Behavior

- active only when primary tool is `select`
- if path editing mode is active, selection by drag start is blocked
  - this prevents selecting non-editing elements while path editing is active
- without Shift, the higher-priority `move-elements` feature handles a press on
  a selected member or a visible, unlocked hover target
- without Shift, Meta or Ctrl, `move-elements` also handles gaps inside the
  current selection box
- use the hover target resolved before press. A plain click inside the box
  can resolve the underlying target on release.
- locked or hidden elements are ignored for canvas click selection
- with Shift: toggle selection
- without Shift: replace selection
- drag start on empty canvas: begin area selection session
- drag updates after the client-space threshold use the initial membership for
  Shift toggles and display changes locally without a transaction entry
- release commits the last live membership without another area query
- area selection excludes locked or hidden elements
- mounted layer rows query direct membership and hierarchy hints on demand.
  A selected descendant outside the list viewport still marks its visible parent.
- click-only empty hit: clear selection

### Transaction handling

- session cancel policy is `commit-current`
- finite selection mutations use `runTransaction`; the drag session remains one
  outer transaction boundary
- user interruption clears runtime-only area-selection state through `onEnd`
  and commits the last applied selection as one undoable action. Interruption
  must never synthesize a click from the cancellation coordinates.
- an unstarted gesture has no preview to commit. Forced discard restores the
  initial membership and clears the marquee without adding Undo history.

## Path Editing Interaction

- selection flow calls path-editing cleanup when selection no longer matches editing vector
- keeps editing focus when selected vector remains the same single selection

## Container double-click

`selectContainerChild` uses `InputSystemEvents.INPUT_DOUBLE_CLICK` as an exclusive
one-shot Feature at priority 100, before vector editing at priority 90. It accepts
one selected registered container in Select mode with no modifiers or active path
editing. `elementApis.isContainerType` delegates to Core registration; no fixed
Group/Frame name list exists.

`resolveContainerChildAtClientPos` reads the renderer hit ID and canonical
hierarchy projection once per gesture. The hierarchy controller validates that
projection and walks parent IDs to find the immediate child of the selected
container. Missing, self/outside, locked, hidden or stale paths return null.
Successful `selectionApis.selectElements` consumes the event. No document writes,
new subscriptions, timers or retained hierarchy state are introduced. See the
selection PRD and BDD scenarios for interaction and acceptance requirements.
