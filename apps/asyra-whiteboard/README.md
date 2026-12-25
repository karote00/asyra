# Asyra Whiteboard

App-first whiteboard for local and shared editing. The Whiteboard SDK
embeds this workspace through its public composition; this workspace owns the
complete App experience.

## Development

In a generated project, run `npm start`, `npm test` and `npm run build` or
their equivalents in your selected package manager. The CLI prepares the
local environment. Use `--no-install` to install dependencies yourself.

In the Asyra monorepo, install the declared lockfile dependencies and run:

```sh
yarn workspace @asyra/asyra-whiteboard build:dependencies
yarn workspace @asyra/asyra-whiteboard dev
```

Create `.env` from `.env.example` only when it does not exist. Vite and browser
tests use the same App-relative `APP_URL`, regardless of the command working
directory. Use an HTTP origin with an explicit port and no path or query. The
server fails clearly for missing or invalid settings; preview uses the same URL.
Existing `.env` values are preserved; environment variables can override them. Local boards are identified by the `board` query
parameter and stored in IndexedDB. Add `readonly=1` to inspect a board without
editing. JSON import creates a new local board identity. PNG exports use the
renderer overview API with a maximum dimension of 1024 pixels.

## Reference document service

Set `VITE_COLLABORATION_WS_URL` and open `/?fileId=example` for the shared
document session. Start the reference socket with this App's `APP_URL`.
The document key is `whiteboard-example`. Images upload by content digest
before the transaction is sent. Peers load and validate the bytes before
applying the change. Keep the socket's asset directory with the document data.
If an upload fails, use **Retry saving** to send the pending changes in
order without losing Undo history. For a local storage error, keep the tab
open and retry once storage is available. The board reopens after recovery
data has been written successfully.
The public reference service has no authentication. The existing token-based
edit and view links use the separate room service. Local boards keep their
IndexedDB journal. See the [document service guide](../../docs/public/build/collaboration.md).

## Verification

```sh
yarn workspace @asyra/asyra-whiteboard test:local
yarn workspace @asyra/asyra-whiteboard typecheck
yarn workspace @asyra/asyra-whiteboard lint
yarn workspace @asyra/asyra-whiteboard react:build
yarn workspace @asyra/asyra-whiteboard test:e2e
```

The workspace `test:e2e` command uses the running review server. Start that
server first. The repository command `yarn validate:local --e2e --run` and
CI runs start and close their own server. Playwright refuses an occupied port.
The workspace validation entry uses `http://127.0.0.1:5298` so the default
review server can stay open on port 5198. For a separate
Playwright session, use `CI=1` and set `APP_URL` to an unused address. These
commands leave the local `.env` file intact. Production builds do not require
a development server address.

Tests use the installed Chrome channel. Keep source stable during browser tests.

## Interaction guide

Open the configured `APP_URL` (default `http://127.0.0.1:5198`). Draw shapes,
notes, text, freehand, arrows and frames. Select objects to edit border style,
fill, opacity, radius and text layout. Rename the board in the top-left title field;
Enter or blur saves, and Escape discards the draft. The title participates in
Undo/Redo, local recovery and shared editing. Drag a corner or edge to resize,
or drag just outside a corner to rotate around the center. Shift preserves
proportions during resize and snaps rotation to 15-degree increments;
arrows expose endpoint handles that move the existing arrow in place. Select an
object and drag one of its four + handles to another object to connect them;
drop on empty canvas for a free endpoint. Bound connections route around object
bodies and reroute while their targets or other obstacles move, resize or rotate.
Overlapping objects that enclose a port show a blocked-connection notice.
Escape cancels without creating an
edit. Shift-select for grouping and alignment.
Use Shift+1 to fit the board. Pinch the trackpad to zoom around the pointer.
Two-finger scrolling pans the canvas without resizing the UI. At 200% zoom
or above, moving near a visible 5-unit grid point snaps the selection together.
Release preserves the previewed spacing. Hover or focus icon
buttons for their action names. Below 768px the bottom controls use two rows,
and the properties button opens the collapsible inspector. Number and hex fields
keep incomplete input as a local draft: Enter or blur commits once, Escape
discards, and invalid values remain editable with an associated error. Color
swatches open the native picker; None and Mixed are explicit states. Object
navigation centers the selected object without changing document history.

- Edit a note, cancel once, then apply; try Undo/Redo and reload.
- Group shapes, resize the group, move it and ungroup; use a Frame to contain
  objects and move a child across its boundary.
- Bind an arrow to two objects, move/resize them, detach an endpoint and Undo.
- Upload a PNG/JPEG/WebP image, reload, export JSON and import it in a new browser
  profile; the image bytes travel with the document. Inspect PNG export as well.
- Share the board to create a shared copy, then copy or open an edit/view link
  from the popup. Escape, the close icon or an outside click dismisses it and
  restores focus. Failed requests are retryable. Open the Edit link and try parallel
  edits. Open the View link to verify read-only controls. Disconnect/reconnect
  one client to inspect durable pending edits and transient presence.

Tool keys: V select, H pan, R rectangle, O ellipse, N sticky note, T text,
D draw, A arrow and F frame. Hover/focus names show these shortcuts; editing
fields and open dialogs isolate their keyboard input.

Keyboard: Ctrl/Cmd+A, C, V, D, G, Shift+G, Z and Shift+Z; Delete/Backspace;
arrow keys nudge, Shift nudges by 10. Text composition is preserved; Ctrl/Cmd+Enter
applies text and Escape cancels. Clipboard permission errors are shown in readable status. Text editing uses a
focus-contained dialog with Cancel/Apply; shared links and file failures use the
same dismissal/focus owner. Startup failures offer retry or a new local board.

Local edits save automatically with no confirmation button or success icon.
The title card fits its name; long names stay within the available header width.
Only longer writes show activity. A persistent warning exposes failure details
and retry. Shared sessions show their separate connection status; temporary SDK
boards explicitly report that changes are not saved. Export JSON for a backup.

## Ownership and limits

Core/Preset own canonical state, history, hierarchy and render invalidation.
App features/common APIs own whiteboard semantics; projections retain scoped
world geometry, outlines and label layouts. Selection views subscribe only to
selected rows and share a stable snapshot; typing drafts does not read the
document. The controller owns transient input and document operations; UI files
own scoped subscriptions, presentation and form drafts. The shared dialog owner
handles native modality, placement, dismissal and focus return.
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
