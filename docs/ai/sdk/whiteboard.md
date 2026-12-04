# Whiteboard SDK v0.1.0 Contract

The free MIT SDK embeds the Whiteboard App public workspace. This document owns
the current SDK behavior and qualification contract; the
[extraction plan](plans/completed/whiteboard-sdk-plan.md) records implementation history.
The [App contract](../apps/asyra-whiteboard/PRODUCT.md) owns canonical editing,
geometry, persistence and the accepted ordered collaboration semantics.

Desktop Chrome is qualified. Safari, Firefox, mobile touch and stylus require
separate qualification before support is advertised. No generic CRDT, selective
Undo, arbitrary custom renderer, managed service or license enforcement is added.
Registry publication, website updates and commercial research are separate work.

## Product and developer contract

The [Asyra integration follow-up](plans/whiteboard/preset-integration.md)
covers the following workspace and host responsibilities.

- The SDK uses the public `@asyra/sdk-components` binding on the actual workspace canvas.
  The App starts Core on the supplied target and owns the single resize observer.
  The binding awaits App disposal. Startup failure releases the binding and the
  workspace retires incomplete sessions. The build checks the public Canvas
  entry in the emitted runtime before replacing the previous output.
- Native tool and inspector section lists select ordered App controls. Invalid
  configuration fails before presentation changes. Field reads and subscriptions
  project Core UI Context values, including mixed and unavailable selections.
  React controls resolve one editor per provider and release it on abort.
  Await permission changes. Reconcile the active App policy and UI before
  retiring the previous document during a staged replacement.

- `createBoard(container, options)` returns an awaited editor; invalid detached
  or occupied containers fail explicitly. Each instance mounts into an open shadow root in the host document.
  The module factory creates separate framework state and history by default.
  An injected Factory owns history, including a staged document handoff. Sharing
  it can redirect replay and reset another editor. `unregisterShortcut` releases
  an exact physical chord to the host until all its callers restore it. Input
  follows the watched root. Composed events remain visible to the host. Host CSP must allow
  the emitted same-origin script/style assets and the documented canvas styles.
- React `Board` mounts only in an effect and awaits cleanup before reuse. SSR import,
  hydration, Strict Mode, early unmount and repeated destroy must be safe. Host
  rendering never imports the bundled workspace at module evaluation time.
- App `mountWorkspace` composes one session/controller/resize observer and UI;
  standalone App supplies URL/room bootstrap. Embedded mode has host-owned
  document replacement and no App sharing/backend navigation. Default tools,
  selection, property panels, image insertion and exports reuse App components.
  UI flags and host action slots provide a supported path to custom controls.
- Public editing calls use the App Feature/common API. Synchronous content
  commands reject an active pointer gesture; tool, permission and history changes
  cancel transient previews before taking effect. Core owns selection and
  viewport observations. Marquee selects visible, unlocked objects when their
  fills, strokes or text boxes touch the drag area, including in read-only mode.
  Indexed bounds only identify candidates. Shift toggles
  hits against the initial selection during dragging and on release.
  Result selection for create, paste, duplicate and group shares the original
  edit and its history. Detached Feature tasks drain before providers close.
  Selection, tool, title,
  save status, membership and individual-node observation reuse their scoped
  projections. Camera movement and unrelated field edits never serialize a full
  document or rebuild unrelated geometry. Subscribers receive cleanup functions.
- Custom nodes use stable host-defined IDs, scalar field defaults and a supported
  builtin shape/style. Persist `nodeType` and `fields` in the existing board
  property schema; no SDK-side editable model. Registration validates duplicate,
  reserved and malformed IDs/fields before startup. Fields are typed and validated
  in canonical commands, clipboard, load and remote apply. Type identity is
  immutable after creation. Unknown schemas reject startup/import before mutation;
  original input and saved data stay recoverable. Visible node views may mount host controls, including a supplied React
  root. Normalized convex polygons share the App outline, picking and anchor
  projection. Named ports and proportional or minimum resize limits are schema
  configuration. Document exports contain the native shape and scalar fields.
- Storage consumes one initial checkpoint and ordered document publications using
  the existing App journal. Default `storageKey` uses local IndexedDB; an explicit
  host journal is mutually exclusive with that key. No key means temporary state.
  Asset repository acknowledgements precede node references. Flush/retry/destroy
  expose failures and drain actual work. Provider callbacks are owned by one mount.
- Collaboration exposes admitted publication receive and document publication
  subscription. Hosts own authentication, server ordering, durable outbox,
  acknowledgement and replay deduplication. This is an adapter seam, not a turnkey
  backend or CRDT guarantee. Received events do not echo or enter local Undo.
- Export/import use the App portable document and assets. Replacement validates
  first, waits for old teardown and rejects late callbacks; failure is observable.
  No silent clearing of local documents or destructive recovery fallback.
- Packaged declarations contain no private App paths or unresolved workspace
  dependencies. Runtime assets are bundled once per distribution, evaluated once
  per mounted frame and removed on disposal. React remains an optional peer.
  v0.1.0 retains the repository MIT license and includes third-party notices.

## Five role acceptance

The inherited App UI uses direct canvas selection, pan and zoom, without a visible
object navigator. Physical Shift+1 fits all content into the current visible
canvas, including in read-only embedded boards, without saving a camera change.
Fill visibility uses canonical `fillVisible`, independently of
color and opacity; the eye control preserves those values through history and recovery.
Public `update` and custom node style defaults accept this boolean. Rendering
and PNG export share the same field; no SDK-side visibility cache is introduced.

| Role           | Public-only task                                                                                                                | Acceptance                                                                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Non-programmer | Follow a plain-language launch recipe and edit the ready example through labeled UI; give the packaged brief to an AI assistant | No hand-written application code required for the example; draw, rename, change fill/border, Undo and reload restore the same node; errors name the remedy    |
| Beginner       | Copy the documented React quickstart with a storage key                                                                         | Typecheck/build succeed; visible nonzero board, editing and reload recovery in development and production; no private imports or hidden setup                 |
| Advanced       | Add a typed ticket node, action and inspector/control using public observations                                                 | Fields infer their scalar types; invalid fields/types fail compilation/runtime; edits, clipboard, Undo and reload preserve metadata                           |
| Expert         | Supply host journal/assets, mount two boards, receive publications and replace/dispose                                          | Independent history/input; ordered durable writes; no inbound echo; failures surface; no callbacks or resources after awaited teardown                        |
| AI             | Implement the packaged product brief from `llms.txt`, examples and public declarations; execute the same consumer checks        | Public-only source, no invented APIs, explicit save/error/cleanup paths, typed custom node and observable UI; machine-readable commands and expected outcomes |

These are reproducible role-oriented integration tests and an agent-authored
public API exercise, not recruited human usability research or independent
cold-start model success rates. Report that limit. The AI task has no privileged
runtime APIs; tests inspect behavior and installed artifacts. Do not spawn
subagents without Asa's separate explicit request.

## Qualification gates

App unit/integration/E2E preservation including mixed 100/1,000/10,000 workloads;
new owner tests; SDK JS/React clean-consumer development/production browser cases;
SSR/declarations; scope-sensitive local validation; naming, lint, build, dependency
and security checks; flow admission and current criterion evidence; exact-head CI.
Use one browser worker and the existing process/resource guards. Archive size
budget: 8 MiB gzip for the embedded runtime; loader and React binding each 30 KiB
uncompressed. These are v0.1.0 packaging bounds, not runtime FPS claims.

Use the [public guide](../../../sdk/whiteboard/README.md) and
[installed-consumer guide](../../../fixtures/whiteboard/README.md) for executable
setup and verification. Version 0.1.0 and MIT remain unchanged.

### Connection routing

The public `NodeProperties.waypoints` inherits App schema admission: at most 256
local points with optional finite local tangent radians in [-pi, pi]. Dragging a bound
orthogonal segment saves alternating interior axes with `manual: true` and
perpendicular tangents. Diagonal leads use explicit vertices with `manual: "corner"`. Other corners stay fixed. Manual lines can cross bodies.
Reset restores automatic obstacle avoidance. The same canonical route supplies border ports,
contours, selection controls, hit testing, label gaps and export. Physically open
narrow gaps remain usable; enclosed ports report blocked. The contextual Reset
route action and `update([id], { waypoints: [] })` share the canonical edit path.
Installed-consumer tests verify validation, clipboard, reset/Undo and autosave
recovery. See the App connection-routing plan for geometry, drag, visual and
work-count qualification; no separate SDK router or global crossing optimizer
is introduced.

### Canvas presentation parity

The packaged workspace shares App geometry and input owners: selected objects
show curve/path contours through Core overlays; Core-adaptively sampled curves preserve rounded
fill and stroke in canvas and export. Physical Shift+1 centers content on the
whole embedded canvas, with visible chrome constraining scale symmetrically.
Trackpad pixel pinch deltas restore browser scale and preserve the pointer anchor
through the shared viewport utility. These changes add no SDK API or saved fields.

## Shared workspace customization

Follow the shared workspace customization section of the canvas embedding plan.
The App owns shape geometry, pointer admission and normalized port positions.
SDK presentation callbacks never enter documents, publications or undo records.

### React workspace composition

The React entry maps direct Node children (including fragments) to initial
native schemas. A keyed workspace change opens a new catalog. After readiness
the nearest editor supplies selection observations, native registrations and
slot targets. Toolbar and Properties render in their parent DOM order, including
siblings under the matching editor provider. Buttons use native focus and command
bindings. Popup, context menu and node portals stay under caller providers. Conditional tools,
actions, shortcut overrides and extensions unwind on removal. Verify both
installed SDKs together in Strict Mode, including instance isolation, live
context, field changes, Undo, and disposal. Keep raw SDK imports React-free.
