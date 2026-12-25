# Whiteboard Product Contract

Status: App implemented and qualified; delegated UI/UX/DX acceptance complete. Updated 2026-12-01.
The plan owns sequencing; the Flow document owns architecture and handoffs.

## Product outcome

A product team embeds an editable whiteboard, adds its own typed business node
and controls, persists the board in its own storage, and optionally connects a
self-hosted collaboration service. The standalone App exercises the same domain
and command path that the SDK will expose. Customers should not need Framework
internals to integrate it.

Primary initial customers are B2B product teams adding planning, workshop and
lightweight diagramming to an existing product. A hosted general-purpose
whiteboard business, a vector-design replacement and full tldraw parity are not
v1 commitments. This customer hypothesis still needs design-partner validation.

## Delivery tiers

| Capability                                                               | Local App alpha | SDK developer beta | Commercial v1               |
| ------------------------------------------------------------------------ | --------------- | ------------------ | --------------------------- |
| Pan, zoom, select, move, resize, rotate, duplicate, delete, group, order | Required        | Required           | Required                    |
| Rectangle, ellipse, freehand, plain text, sticky note, free/bound arrow  | Required        | Required           | Required                    |
| Bound arrow endpoints and editable labels                                | Required        | Required           | Required                    |
| Local persistence, JSON import/export, PNG export                        | Required        | Required           | Required                    |
| Image upload and durable asset references                                | Required        | Host adapter       | Host adapter                |
| Custom nodes, commands, UI slots, theme and read-only mode               | App seams       | Public contract    | Supported contract          |
| React embed and plain JavaScript mount                                   | Deferred        | Required           | Required                    |
| Two simultaneous independent boards                                      | Lifecycle proof | Required           | Required                    |
| Shared board, presence, reconnect and authorization                      | Required        | Required           | Required self-hosted option |
| Managed collaboration hosting, billing portal, AI assistant              | Excluded        | Excluded           | Deferred                    |
| Rich text, video, comments, voting, timers, presentations                | Deferred        | Deferred           | Deferred                    |

Desktop Chrome, Safari and Firefox are the proposed supported browser set;
mobile touch and stylus require an explicit device qualification pass before a
support promise. Keyboard access and IME-safe text editing are v1 requirements. Shortcuts use
Core Input System physical keys and Feature execution, independent of the text
input layout. Editable fields, contenteditable surfaces and modal controls retain
native editing; releasing or holding a tool key must not dispatch another switch.
Blur, focus recovery, hidden documents and host detach clear ordinary and held
keyboard state through InputSystem. Native event modifier flags repair swallowed
releases; no second key press is required after an intercepted OS shortcut.
Use English and Traditional Chinese IME cases. The object count is announced to
assistive technology; this alone does not provide screen-reader canvas parity.

## Editing semantics

- One completed gesture or command is one intended Undo entry. Selection,
  camera, presence and unfinished text drafts are not saved document edits.
- Drag Escape rolls back; pointer completion commits. Text accepts on explicit
  completion outside IME composition; Escape discards the draft. Idle Escape
  clears selection without history, including read-only; cancellation intent is
  captured before Core settles an active gesture, so one Escape never also deselects. Focus changes
  cannot silently drop a rejected draft. Define tool interruption before wiring.
- Read-only mode rejects mutations through both UI and programmatic commands;
  it permits camera navigation, selection and export. Server permissions remain
  authoritative for collaboration; hiding a toolbar is not authorization.
- Clicking a multi-selected member without Shift narrows selection on release;
  dragging preserves the selected group. A double-click sequence begun to narrow
  selection does not open the text editor. A fresh double click on an already
  sole-selected object edits its label; explicit Edit text remains available.
- Sticky notes own text, color and explicit dimensions. v1 uses plain text with
  wrapping; no implicit auto-resize during typing. Overflow policy must remain
  consistent in editor, render and export and is decided in phase P0.
- An arrow endpoint is either a free document-space point or an explicit binding
  to a target ID and normalized anchor. The binding owner projects that anchor
  to the actual rotated rectangle, rounded rectangle or ellipse perimeter;
  render, hit testing and export consume the same derived geometry. Automatic bound arrows route around object bodies with orthogonal segments and outward
  endpoint leads; free arrows retain their authored line. Routing uses conservative
  world bounds for rotated and curved objects, with clearance around the stroke.
  Connection labels default to the path midpoint with a transparent background.
  One shared presentation clips stroke segments and the arrowhead outside the
  padded text rectangle, including labels dragged to an endpoint;
  dashed/dotted phase is retained across the gap. Labels remain readable on thin
  horizontal/vertical arrows. Dragging a selected label follows route arc length,
  with one Undo entry on release and rollback on cancel. Its schema-owned
  `labelPosition` ranges from 0 to 1 and defaults to 0.5; invalid values reject.
  Text measurement and obstacle routes are reused while moving labels. Render,
  picking, selection, fit and PNG export consume the prepared placement.
  New connection previews
  consume this same routing owner before committing. Containers are not
  obstacles to their contents. Routing refreshes during target or obstacle move,
  resize and rotation, including preview, cancellation, undo and replay. An
  enclosed bound port exposes a blocked route instead of crossing another body.
  A detached endpoint outside a body may escape its routing-clearance envelope
  through a cardinal lead that avoids actual bodies, including overlapping
  clearance envelopes. Route search treats object stroke bounds plus half the
  connector width as hard obstacles and prefers 16 additional world units of
  spacing. Length within that preferred margin adds four times its length to
  the route cost; each right-angle bend adds 16. Narrow open gaps remain
  routable, while truly enclosed ports remain blocked. Equal-cost routes prefer
  centered bends and deterministic coordinate/direction ordering.
- Each segment of a sole selected arrow can be dragged perpendicular to its
  direction using its line or small midpoint marker. Terminal drags add a bend
  while keeping the endpoint binding. One completed drag saves local `waypoints`
  and creates one Undo entry; click/no movement and cancellation create none.
  The schema admits at most 256 finite points in the existing coordinate range,
  with an independent empty array as the default. A waypoint may also carry a
  finite local-space `tangent` angle in [-pi, pi]; it requires an incident segment
  on the nearest world cardinal axis after rotation. Plain points remain
  positional preferences. Dragging a bound orthogonal segment captures the
  visible path as alternating interior axes (each local midpoint has `manual: true`
  and a tangent). Only the selected axis moves. Adjacent legs stretch and remote
  corners stay fixed. Terminal edits preserve a stub up to 16 world units.
  Manual paths may cross bodies and approach ports from either direction.
  Paths with diagonal leads store explicit local vertices marked `manual: "corner"`.
  Self-crossing and alignment preserve segment order. The arrowhead follows
  the last nonzero leg. Returning to
  the starting pointer position restores the original property. The contextual
  Reset route command clears manual preferences in one Undo entry. At the
  256-point limit a new segment preference is rejected without partial writes.
  Moving a target reconnects to
  the authored preferences; arrow/parent transforms and group scaling transform
  them. Copy, load, publication and replay preserve the same property.
  Automatic routing resolves a covered preference to the nearest clear boundary of
  the hard-obstacle union, then solves the complete ordered route with incoming
  direction carried between preferences. One graph and its lazily prepared
  obstacle intervals are shared across every preference and endpoint candidate
  in one admission pass. Authored values
  are not rewritten by this derived adjustment. Bound leg composition removes
  duplicate vertices and collinear retraced excursions after whole-route search
  and before midpoint and presentation; meaningful bends and border endpoints remain. Free arrows retain authored
  polylines. Labels, picking, selection, fit and export share the prepared route.
  Only changed route inputs reroute; repeated preview positions, camera, text
  and color changes reuse it. Endpoint/label controls retain pointer priority,
  double-click still edits text, and held Space still pans. Read-only and native
  text editing hide segment controls.
- A selected bindable object exposes four screen-sized connection handles. Drag
  from a handle to another object to create a bound arrow without changing tools;
  release on empty canvas for a free endpoint. A click, return to the source,
  Escape, pointer cancellation or tool interruption creates no document edit.
- Editing an existing arrow endpoint previews that same arrow through the local
  computed-data projection, preserving its style and opposite binding. No second
  drawing preview is shown. Cancel restores canonical endpoints and bindings;
  completion commits one Undo entry. Only changed arrows rebuild geometry.
- Moving or resizing a target updates bound endpoints. Deleting a target detaches
  attached endpoints at their last resolved positions in the same transaction.
  Undo restores both target and bindings. Duplicating a selected subgraph remaps
  internal references; links to unselected targets become free endpoints.
- Group transforms preserve endpoint meaning. Nested groups, target rotation,
  zero-size targets, self-bindings and cycles require explicit admission rules
  in P0; unreviewed cases block the binding implementation, not just its release.
- Freehand means sampled pointer strokes, not the Design Bezier pen. Decide
  pressure and simplification semantics with source-space tests before claiming
  support; no screenshot-only or fixture-specific geometry fixes.

## Public boundaries

`@asyra/whiteboard` v0.1.0 embeds the public App workspace. The separately owned
[SDK contract](../../sdk/whiteboard.md) defines JavaScript/React,
iframe isolation, typed node metadata, host providers and named UI slots.
The App `mountWorkspace` owns session/controller/UI/resize and awaited teardown;
its standalone entry supplies URL/room bootstrap, while `mountEmbedded` supplies
host document/storage options. Both consume the same commands and projections.

Custom definitions register a builtin shape, style and scalar field defaults.
Canonical board properties retain optional `nodeType` and `fields` under the
existing document version. Builtins use empty metadata; unknown schemas, unsafe
fields and wrong scalar types reject before writes. Type identity is immutable.
Load, clipboard and ordered inbound changes use the same schema admission.
Host journals and assets acknowledge durable work and asynchronous close. A failed
close remains observable; a fresh mount is admitted only after retired Core reset.
UI flags are booleans and invalid presentation fails before provider opening.

| Input surface                                                       | Expected output and failure contract                                                           |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Mount with container, initial document, feature policy and adapters | An asynchronous ready editor or structured startup failure; no partially ready editor          |
| Registered typed node schema and command                            | Validated canonical update or rejected result; no partial batch writes                         |
| Observation subscription                                            | Stable scoped read model and unsubscribe handle; no editable document mirror                   |
| Save/load or import/export                                          | Versioned document and asset references, or diagnostics preserving the current board           |
| Asset provider                                                      | Durable asset identity and bytes acknowledgement, or visible retryable failure                 |
| Collaboration provider                                              | Ordered publication acknowledgement and validated inbound changes; separate ephemeral presence |
| Destroy or document replacement                                     | Awaited teardown; retired callbacks cannot write into a successor                              |

Proposed modules are the main editor API, React binding and optional UI entry.
Keep the command vocabulary small: create/update/remove, selection, camera,
history, subscriptions, explicit document operations and lifecycle. UI and SDK
commands enter the same registered Features. Do not expose Core, private
singletons, a transport-specific socket or renderer internals as the public API.

Custom nodes must declare saved schema, rendering, bounds/hit behavior, editing
capabilities and export behavior. Unknown node types and unsupported schema
versions must produce diagnostics before replacing the active board, never
silently discard content. Extension migrations are explicit load paths. Decide
whether custom DOM-rendered nodes are supportable in P0; do not advertise them
based only on Design's field-based node extension.

## Property composition and presentation

Follow the [App composition guide](../../../public/start/custom-composition.md#compose-property-owners-before-adding-app-fields).
Both `board-node` and `board-frame` use the Preset position and dimension
slots and their aliases. `board-data` owns Whiteboard fields such as kind,
appearance, text, endpoints and waypoints. Flat command values describe an
edit. They do not define a second property store.

SceneTree owns membership, hierarchy and computed fields. Board geometry
reads individual values with `core.getElementComputedReader(id)?.get('x')`
and requests declared board fields from `core.getElementComputedData`
when a command needs a snapshot. Read authored drag origins through
`core.readElementPropertyValues`. At release, pass the net position keys to
`core.syncComputedToProperty`. When a Frame drop changes the parent, resolve
the source pose before reparenting and submit converted local values through
`core.updateElementProperties`. Keep local geometry readers scoped to a
single operation. Never retain a second table of element values, world
poses, sibling order or IDs in the App. Use the Preset hierarchy for
membership, `core.subscribeToAppliedChanges` for changes and Render's region order
for picking. During a gesture, nested connection geometry may need a workspace
pose before the next Render flush. Compose it from the applied parent chain.

`BoardGeometry` consumes applied field names to invalidate only affected
shapes, label placement, link dependencies and obstacle or route indexes.
Computed owns prepared label layouts, shape outlines and local arrow points.
An arrow can change when only an obstacle moves. Notify readers of affected
derived geometry even if the arrow's own input fields did not change.
Do not feed derived fields back into input processing.

Verify every independent applied row before translating spatial indexes.
Reuse the Preset selection only for an exact forward or reversed match.
The order token, selection, workspace and geometry revision must still
agree. An identical count or prefix is insufficient. Reuse a collective
range only across one verified translation with unchanged selection and no
rerouting of selected arrows. An unrelated link cannot change this extent. Full-board
fit can reuse one content extent for the current geometry revision. A
selected-only fit always uses the selected subtrees.
Dragging uses the authored position and the initial presented pose. Keep
cancel, replay, computed-only samples and axes that return to origin covered.

## Document and asset ownership

Scene Tree and Props remain canonical. Define one versioned whiteboard envelope
with document identity, schema version, element records, bindings and asset
references. Reuse existing primitive contracts when semantically equivalent.
Do not freeze wire keys before owner review; no Design document compatibility
or tldraw import is implied. Unsupported formats are rejected explicitly.

The version 1 import boundary splits original single-slot geometry before
Core preflight and translates its journal records in order. Reject partial
geometry, duplicate owners and identity collisions. New saves and live
deliveries use canonical property slots. Do not run import logic on drag,
Undo or Redo.

Load validates the envelope, required registrations and assets before canonical
application. Framework field fallback remains its own contract; App admission
must reject destructive incompatibility before that path. Export reports
missing assets/fonts and unsupported custom renderers rather than exporting a
silently incomplete image. App JSON carries referenced PNG/JPEG/WebP bytes with content-addressed IDs.
Import validates and decodes them before opening a new board. The SDK exposes
the host asset transfer contract separately.

Persistence consumes committed document publications through one session owner.
Runtime commit, local recovery, remote acceptance and durable server storage are
separate states. No-op/cancel/selection operations cause no document save.
A stable board storage identity is host supplied; it is never a shared default
across mounted boards. Retry preserves publication order and acknowledgement
identity. Durable asset bytes must precede durable references; deletion must
respect Undo, pending publications and recovery retention.

## Accepted App collaboration policy

Asa approved Design-equivalent synchronization on 2026-11-30. The App uses
server-ordered canonical publications, validated remote application with no
outbound echo or local Undo entry, and ordinary local Undo. A local Undo may
overwrite a later remote change to the same field. Selective Undo preserving
later remote edits and general CRDT merging are future work, not App acceptance
requirements. The App must still prove ordered convergence, deduplication,
reconnect recovery and ephemeral presence.

## Collaboration boundary

The optional collaboration adapter transports changes and awareness; the host
owns authentication, room access, tenant isolation, authoritative admission,
conflict handling and durable recovery. Remote application is validated state
application, not new local intent: no outbound echo or local Undo entry.

Commercial release requires a reviewed concurrent-edit and local-Undo policy,
reconnect recovery, duplicate/out-of-order delivery handling, permission changes
mid-session, target-delete/binding-edit conflicts and room replacement tests.
Do not claim conflict-free merging or offline durability from transport alone.
AI, if later added, uses the same Features and permissions; it is not required
for the first commercial SDK.

## Acceptance cases

| Case                          | Observable result                                                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| C1 - Empty and first edit     | Empty board is usable; create/move/Undo/Redo produces correct canonical state and one intended history entry                  |
| C2 - Connected diagram        | Two notes and a bound arrow remain consistent through move, resize, group, duplicate, delete and replay                       |
| C3 - Text and freehand        | IME composition is preserved; cancel leaves no edit; stroke geometry agrees across render, hit and PNG                        |
| C4 - Save and recover         | Two edits during a pending write retain order; failure is visible; retry and reload restore the acknowledged document         |
| C5 - Invalid admission        | Unknown type/version, bad fields, missing assets and oversized input do not partially replace a valid board                   |
| C6 - Embedded extension       | A typed business node and external control use ordinary history, persistence, hit and export paths                            |
| C7 - Lifetime isolation       | Two boards isolate document, history, tools, storage and subscriptions; late callbacks after replacement are rejected         |
| C8 - Shared session           | Two clients converge under the reviewed conflict policy; presence is ephemeral; reconnect does not echo or duplicate edits    |
| C9 - Read-only and permission | UI, host commands and remote admission respect their respective mutation authority                                            |
| C10 - Bounded work            | Unrelated changes trigger no unrelated geometry preparation; camera movement does not serialize documents or rebuild bindings |
| C11 - Consumer artifact       | Packed SDK runs in clean React and JavaScript hosts without repository aliases, private App imports or server dependencies    |
| C12 - Release preservation    | Shared-owner changes retain Design and existing SDK accepted behavior on the release source                                   |

The phase plan identifies when each case becomes executable. No case is passed
by this document. Commercial completion requires all cases, supported-device
qualification, reviewed distribution terms and explicit release authorization.

## Accepted App additions

Frames organize spatial regions and move their contained objects. Shape styles
include border color/width/solid/dashed/dotted/none, fill color/none and opacity,
corner radius and whole-object opacity. Shape labels expose size/color and
horizontal/vertical alignment. Multi-selection style changes form one Undo entry.
All style edits use canonical validated fields and the ordinary collaboration path.
Fill visibility is independent of fill color, fill opacity and whole-object
opacity. The eye control hides/shows the fill without replacing its color or
opacity; these settings persist through reload and history. A mixed visibility
selection offers Show fill, retaining each object's settings. Explicitly showing
a color of `none` initializes that object's default fill. One multi-object toggle
is one Undo entry, and canvas/export consume the same visibility field.
UI theme remains separate from saved object style. Gradient/pattern fills, multiple
strokes and shadows remain deferred. Collaboration is part of the App milestone,
not deferred until SDK extraction.

## App qualification boundary

The current handoff covers C1-C5, C8-C10 and the affected-owner portion of C12.
C7 is exercised as isolated browser pages and awaited sequential document
replacement; simultaneous mounts in one JavaScript realm belong to SDK
extraction. C6 and C11 are SDK milestones, not missing App implementation.
The reference App is qualified on desktop Chrome. Safari, Firefox and mobile
qualification remain required before advertising support for those platforms.

At 200% zoom and above, show a 5-unit grid. Snap the first selected origin
only within three screen pixels of an intersection. Apply one common world
displacement during movement and preserve spacing on release. Below that
zoom, drag freely. Keyboard nudges and rotation have separate constraints.
The App supports six-direction alignment, front/back ordering, uniform group
resize and complete rotated-corner containment for frame capture.
Frame membership preserves world pose when moving objects in or out. Freehand
samples are bounded at 100,000 points; pressure and simplification are not claimed.
Arrow endpoints bind to object-local normalized anchors and are directly editable.
Labels are plain text with measured wrapping and whole-line clipping; the editor
retains the complete text. PNG overview export has a 1024-pixel maximum dimension.

The same-origin reference collaboration service persists room metadata/assets
and a server-ordered log under the App's `.local/rooms`. Edit/view links are bearer
capabilities. They are suitable for this local App inspection, not a claim of
managed identity, tenant administration or commercial backend operations.
Asset retention deliberately preserves Undo and recovery; automatic garbage
collection is deferred. Existing Design-equivalent local Undo semantics apply.

## Manual review correction contract

Editor chrome uses consistent SVG icons with accessible names and hover/focus
labels for actions; property values retain readable labels. No selected-count
heading appears in the inspector. The title edits canonical workspace naming and
survives history, reload, portable transfer and shared updates; read-only cannot rename.
Names are non-empty, at most 120 characters, and preserve user-authored text.
Single-object transforms use four corner and four edge resize targets plus rotation
zones just outside the corners. Rotation preserves center; resizing preserves the
opposing local anchor, including rotated parents. Shift locks proportions or snaps
rotation to 15 degrees. Escape cancels; pointer release is one history entry.

Bottom controls share a responsive layout: zoom occupies the right of the
first row below 768px, with drawing tools centered on the second row. Properties
collapse behind an icon at that width. Controls, title input and action tooltips
stay inside the viewport without overlapping at the qualified widths down to 320px.

## Complete interaction review

The App uses a single-line editable title without an uneditable subtitle.
Sharing exposes edit/view links through a dismissible, keyboard-operable popup
with copy/open actions and explicit progress, failure and retry. Text editing uses
a transparent native textarea directly on the element or arrow label, following
its current world transform, rotation and camera. Double-click, Enter or Edit
text opens it without a popup. Enter inserts a newline; Cmd/Ctrl+Enter or a click
outside accepts before the next action, and Escape discards the draft. IME and
native text shortcuts remain local; interruption during composition cannot drop
or prematurely commit the draft. Panels omit redundant purpose headers; accessible
region and input names remain available. The narrow inspector toggle also closes
the panel. Inspector sections
omit visible Position, Appearance, Stroke and Text headings because their fields
already identify those controls; section names remain accessible to assistive
technology. Field labels, save status and actionable errors remain visible.
Text drafts live outside document transactions. Whiteboard prepares the draft
label and arrow gap once per change to text, typography or geometry. Camera
updates reuse them without measuring text or rerouting. Only engine-painted text is suppressed
while native input is active; shape fill/stroke and connector geometry stay visible.
Completion validates current text and permission and commits one ordinary history
entry. Cancel and unchanged drafts create no document edit. Conflicting, removed
or read-only targets retain a copyable draft with an error; runtime cleanup removes
transient presentation. Transform handles hide while typing.

Object opacity and fill opacity remain distinct editable properties. Popup and modal commands cannot
mutate the background board. All overlays fit narrow and short desktop viewports. Sharing creates a
shared copy; importing from a shared session opens a new local board without
retaining room credentials. Invalid startup settings or documents report an
actionable failure. Title validation retains the draft and focus on Enter, and
its message remains above document controls. Transient operation errors are
readable and dismissible without changing the document.

Incomplete numeric/hex text is a local draft. Enter/blur commits one validated
change; Escape restores the canonical value. Errors remain associated with the
field without displacing adjacent controls. Selection uses the registered Core overlay to follow each selected shape's
curves or routed/freehand path, including read-only boards. Outlines use the
Design-equivalent 2 CSS-pixel stroke. Multiple renderable selections additionally
show one collective range, retained after pointer release and during pan/zoom;
every single non-arrow selection retains a transformed bounds box in addition
to its actual contour. Single arrows retain their path without a rectangular box.
Text and structural groups retain bounds. No duplicate DOM selection outline is created. Collective world
bounds are recomputed only when selection membership or retained geometry changes,
not on camera-only frames.
Resize/rotate/connection handles keep their existing screen-space hit targets.
Shape fill, solid/patterned border, export and hit testing share Core-adaptively
sampled geometry prepared once per shape revision, bounded at the supported
800% zoom. Native curve definitions remain available to the Core overlay. None is an explicit color state; mixed selections do not display the
first object's value as a shared value. There is no visible object navigator or
previous/next dialog. Users select directly on the canvas and navigate with pan
and zoom. The object count remains announced to assistive technology without
visible controls or selected-node subscriptions. Toolbar zoom centers on the
actual canvas viewport. Tool shortcuts are visible in hover/focus hints and share
the toolbar action registry. Inspector fields subscribe individually to Core UI
properties. Preset geometry and board-specific scalar aggregates share the
framework mixed sentinel. Effective fill visibility follows the board fill
policy. Selection, previews, edits and history update derived values without
a second editable model. Drafts stay local and unmount releases subscriptions.

Shift+1 and Cmd/Ctrl+1 center the rendered-content bounds on the entire canvas. Symmetric
insets account for visible floating tools and properties when choosing the scale;
they never shift the center toward one side. It uses physical Digit1 through Core Input System
and the existing shortcut Feature, independent of the input layout. Prepared
world poses, connection paths and label bounds feed the same geometry used by
rendering and the shared zoom-fit utility. Each explicit fit aggregates once;
camera changes do not rebuild geometry or measure text. Selection, tool, history
and saved data remain unchanged. Read-only boards support fit. Empty boards or
unavailable viewports are a no-op; enlargement caps at 800%. Manual zoom accepts
finite positive scales so zoom-out after a large-board fit remains outward;
sub-percent labels retain two significant digits. Shift+2 uses the same producer
for selected objects and their Core-owned subtrees; an empty selection is a no-op.
Editable fields, dialogs, composition and unrelated modifier chords retain native
input. Only nudges repeat while held.

Compact viewports keep the bottom controls in one row: the drawing tool strip
stays left and zoom stays right. The strip scrolls horizontally when needed,
retains at least 32px button targets and reveals keyboard-selected tools. Zoom
never scrolls away with the strip. Desktop viewports retain the centered toolbar.

### Basic keyboard commands

All canvas shortcuts use physical keys through Core Input System and Features.
Space held lifecycle uses its own queued Feature so recovery cannot suppress an
immediate tool command arriving in the same native event.
Tool buttons and corresponding inspector actions expose shortcut hints.

| Action                                                        | Shortcut                                             |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| Select / Pan / Rectangle / Ellipse                            | V / H / R / O                                        |
| Note / Text / Draw / Arrow / Frame                            | N / T / D / A / F                                    |
| Temporary pan with the current tool preserved                 | Hold Space and drag; release or focus loss clears it |
| Select all / clear selection                                  | Cmd/Ctrl+A / Escape                                  |
| Cancel current gesture or text draft                          | Escape, before clearing selection                    |
| Edit one selected object's text (excluding structural groups) | Enter                                                |
| Move selected objects                                         | Arrow keys; Shift for 10 units instead of 1          |
| Delete                                                        | Backspace or Delete                                  |
| Copy / Cut / Paste / Duplicate                                | Cmd/Ctrl+C / X / V / D                               |
| Group / Ungroup                                               | Cmd/Ctrl+G / Cmd/Ctrl+Shift+G                        |
| Undo / Redo                                                   | Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z or Ctrl+Y              |
| Bring to front / send to back                                 | Cmd/Ctrl+Shift+] / Cmd/Ctrl+Shift+[                  |
| Zoom in / out / 100%                                          | + or = / - / 0 (also with Cmd/Ctrl)                  |
| Fit whole board / selection                                   | Shift+1 or Cmd/Ctrl+1 / Shift+2                      |

Copy/Cut with no selection leave the clipboard unchanged. Clipboard requests
run in order outside document transactions. Cut deletes only
the captured objects after successful clipboard writing and verifies they have
not changed while waiting. Failed writes, changed objects, lost permission and
runtime retirement preserve document content. Queued I/O cannot run in a successor
runtime. Native inputs retain editing, selection and clipboard shortcuts;
read-only boards retain selection, copy and camera controls without mutations.

Asa delegated the complete App UI/UX/DX review to the agent on 2026-12-01.
Agent review requires formal workflow evidence and actual screenshot inspection;
it does not imply direct human aesthetic approval or SDK qualification.

## Quiet save feedback

Local and host-storage sessions save automatically. Acknowledged saves and short
writes show no confirmation button, success icon or reserved status space. A
passive accessible Autosave status reports the actual acknowledgement and storage
location. Shared-room status remains separate; temporary boards retain a visible
information control and never claim durability.

The title card fits its committed name, capped by the available header width.
Editing expands to a useful bounded width and stays stable while typing; long
names remain editable without overlapping the narrow-screen properties toggle.
The name is the existing scoped title projection. CSS text sizing adds no document
reads or measurement cache.

Undo and Redo lead the upper-left document toolbar in one row, separated from
file actions by a subtle divider. Hiding document actions retains history controls;
hiding all UI removes both. Narrow screens place the properties toggle in the
upper-right header, with title space reserved so neither row overlaps.

Only writes lasting at least 500ms expose activity. This presentation delay never
defers storage. Failure keeps a visible warning and Save failed label with details
and retry; only a real acknowledgement clears it. Open details remain readable
after recovery, with the focused Retry button becoming Done. Closing save
details returns focus to the canvas. No success toast is emitted.
Timers/subscriptions end with the view.
SDK string status remains formatted from the same typed persistence state.

### Canvas gesture and handle presentation

Trackpad pinch (Ctrl/Meta-wheel) uses Core Input System and a registered Feature
to zoom the canvas around the supplied pointer without zooming the page. Pixel
pinch deltas use exp(-deltaY / 100), restoring the browser-reported scale instead
of applying a small fixed sensitivity. The shared calculateZoomToCenter utility
preserves the world point under that anchor. Desktop wheel events do not expose
the individual physical finger positions. Ordinary wheel
pans; panel scrolling remains native. Navigation is available in read-only mode.
Control points keep keyboard focus and cancellation, using at most 1-2px of
border emphasis without an external outline, ring or shadow.

### Framework interaction ownership

Whiteboard installs the Input, Viewport, Selection, Containers, Basic Shapes
and UI Context presets. Each active board uses the mounted Core runtime. The App and
embedded SDK read the same controller snapshots.

| Surface                   | Framework owner                                                 | Whiteboard responsibility                                                                                                |
| ------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Tools and navigation      | Input System, Features and primary tool and viewport properties | Bind the canvas and keyboard, define shortcuts and fit policy                                                            |
| Selection and inspector   | Selection and UI Context                                        | Project stable selected IDs, register style aggregates and effective fill visibility, restrict group edits to transforms |
| Drawing and text          | Render layers, system properties and UI Context                 | Provide contours, routes, preview geometry and transient inline drafts                                                   |
| Commands and history      | Core transactions and scene tree                                | Validate edits and record surviving selection before deleting subtrees                                                   |
| Storage and collaboration | Shared publications and collaboration sessions                  | Supply local storage, asset providers, transport and room policy                                                         |

Use Preset operations first and Core public APIs for remaining shared behavior.
Ordering and frame membership use Preset hierarchy moves. Whiteboard decides
which objects a frame captures and converts their poses to frame coordinates.
Copy, delete, group scaling, preview restoration and fit-to-selection share
one traversal over Core metadata and child pages.

The board enumerates the Preset property `flattenedElementIds` when opening a document.
It reads sibling order from Core when ranking competing frame candidates. Structural changes invalidate affected parents. Applied event batches
supply effective input fields for previews, cancellation, API edits, history
and remote changes. Movement cancellation restores the initial presentation
when still current. An intervening revision requires Core to project the
latest canonical properties. Derived
outlines, text layouts and routed points do not feed back as authored edits.
Shared publications still drive persistence and collaboration.

Every moved element receives its own position. For an exact common translation
of workspace leaves, only the spatial indexes can shift as a unit. Repair
stationary entries and check both vacated and occupied bounds against route
influences. Reuse a translated path only while its bindings and obstacle
relationships allow it. Routing uses stroke-aware world bounds before paint,
independent of the render picking index.

For a paired Chrome measurement, run `MEASURE_HISTORY=1 node scripts/drag-performance.mjs except-one 40000 1000 120 1 32`
from the app directory and repeat with `SHAPES_ONLY=1`. The control replaces
arrows with rectangles at the same positions. Compare frame intervals, release
and history independently. Use `all` for the full selection and `connections`
for moving sources with stationary targets.

React subscribes to individual field values. Preset live computed UI updates
selection aggregates during a Feature gesture and on cancellation. A group anywhere in the selection
limits the panel to transforms regardless of selection order. In style-editable
selections containing an arrow, hide fill color, visibility and fill opacity.
Keep overall opacity with stroke controls. This affects only the panel. Text drafts,
pan mode and command feedback are transient. They never create history entries
or shared document writes.

Canvas/handle mouse input, wheel and physical shortcuts enter Core Input System
and registered Features. The interactive DOM surface binds Core input during
layout, before its first paint can expose controls to the user. Feature sessions
own drag state, previews and one edit transaction. Escape, tool changes,
permission changes and history actions cancel
the transient gesture before the next action; cancellation creates no edit.
Synchronous embedded mutations during an active gesture reject with a busy error.
Selection and camera views observe Core, including external commands and history.
Create, paste, duplicate and group-result selection share their edit transaction,
so Undo/Redo restore the prior/result selection without a separate history entry.
Canvas marquee uses the Core spatial index only for candidate discovery.
Allow for the outer stroke in the query. Test the original area against
projected contours, visible fills, freehand paths, arrow shafts, heads and
text layout boxes. Styling gaps in dashed and dotted strokes belong to the
same logical stroke. Empty overlaps and group gaps do not select objects.
Whiteboard keeps the interior of a hollow shape clickable for text editing.
Click to select on release, then double-click to edit inline without enabling
the fill. A drag from the empty interior can start a marquee. A hit member selects its containing group once. Ignore hidden and locked
items. Preview and release use the same replace or Shift-toggle rule against
the selection at drag start. Read-only boards allow selection.
Drawing/marquee previews use a registered overlay layer with retained geometry;
preview state is a transient Core system property so updates and cancellation
request Render frames even when selection is unchanged. Unchanged frames do no
drawing work. Clipboard/image I/O uses detached Feature
tasks and finite accepted-result writes. Teardown aborts and drains work before
closing providers; failed teardown blocks replacement in that runtime.
