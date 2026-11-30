# Asyra Whiteboard

Private, App-first whiteboard for local and shared editing. The Whiteboard SDK
is separately planned; this workspace is the foundation for manual acceptance.

## Development

From the repository root, install the declared lockfile dependencies and run:

```sh
yarn workspace @asyra/asyra-whiteboard build:dependencies
yarn workspace @asyra/asyra-whiteboard dev
```

Create `.env` from `.env.example` only when it does not exist. Vite and browser
tests use the same `APP_URL`. Local boards are identified by the `board` query
parameter and stored in IndexedDB. Add `readonly=1` to inspect a board without
editing. JSON import creates a new local board identity. PNG exports use the
renderer overview API with a maximum dimension of 1024 pixels.

## Verification

```sh
yarn workspace @asyra/asyra-whiteboard test:local
yarn workspace @asyra/asyra-whiteboard typecheck
yarn workspace @asyra/asyra-whiteboard lint
yarn workspace @asyra/asyra-whiteboard react:build
yarn workspace @asyra/asyra-whiteboard test:e2e
```

Start the configured development server before running E2E. Tests use the
already installed Chrome channel. Keep source stable while browser tests run.

The [App plan](../../docs/ai/apps/asyra-whiteboard/plans/whiteboard-app-plan.md)
records accepted scope, current evidence and remaining work. The separate
[SDK plan](../../docs/ai/sdk/plans/whiteboard-sdk-plan.md) owns future extraction.

## Manual inspection

Open the configured `APP_URL` (default `http://127.0.0.1:5198`). Draw shapes,
notes, text, freehand, arrows and frames. Select objects to edit border style,
fill, opacity, radius and text layout. Rename the board in the top-left title field;
Enter or blur saves, and Escape discards the draft. The title participates in
Undo/Redo, local recovery and shared editing. Drag a corner or edge to resize,
or drag just outside a corner to rotate around the center. Shift preserves
proportions during resize and snaps rotation to 15-degree increments;
arrows expose endpoint handles. Shift-select for grouping and alignment.
Use the object navigator to reach off-screen objects, and the Pan tool or zoom
controls to navigate. Movement snaps to a 5-unit grid. Hover or focus icon
buttons for their action names. Below 768px the bottom controls use two rows,
and the properties button opens the collapsible inspector.

- Edit a note, cancel once, then apply; try Undo/Redo and reload.
- Group shapes, resize the group, move it and ungroup; use a Frame to contain
  objects and move a child across its boundary.
- Bind an arrow to two objects, move/resize them, detach an endpoint and Undo.
- Upload a PNG/JPEG/WebP image, reload, export JSON and import it in a new browser
  profile; the image bytes travel with the document. Inspect PNG export as well.
- Share the board, open the Edit link in another browser window, and try parallel
  edits. Open the View link to verify read-only controls. Disconnect/reconnect
  one client to inspect durable pending edits and transient presence.

Keyboard: Ctrl/Cmd+A, C, V, D, G, Shift+G, Z and Shift+Z; Delete/Backspace;
arrow keys nudge, Shift nudges by 10. Text composition is preserved; Ctrl/Cmd+Enter
applies text and Escape cancels. Clipboard permission errors are shown in status.

## Ownership and limits

Core/Preset own canonical state, history, hierarchy and render invalidation.
App features/common APIs own whiteboard semantics; projections retain scoped
world geometry, outlines and label layouts. The controller owns transient input.
Assets are content-addressed and decoded once per session; IndexedDB journals
and room outboxes distinguish local commit from durable acknowledgement.

Shared sessions use ordered publications through `@asyra/collaboration`, with
no remote echo or local history entry. Ordinary local Undo can overwrite a later
peer field edit, matching the accepted Design contract. This is not a generic
CRDT. The reference service runs with Vite dev or preview and persists in
`.local/rooms`; edit/view links carry access tokens. Managed accounts, revocation
administration, hosted operations and automatic asset garbage collection are
outside this App milestone. Back up local data before removing browser storage
or `.local`. Desktop Chrome is the qualified browser for this handoff.
