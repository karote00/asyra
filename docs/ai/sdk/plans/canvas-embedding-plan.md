# Caller-owned canvas SDK

Canvas owns the lifetime and exclusive claim on the supplied HTMLCanvasElement.
Creating a binding preserves all pixels, children and attributes. The base does
not acquire a drawing context, install tools, process input or start a clock.
A product attaches one tool session through the public mount contract.
Closing a binding settles pending startup, retires the product once and then
releases the claim. A failed mount can be retried on the same open binding.

Design owns its isolated Core composition, 2D Preset, drawing, selection,
document history and storage format. Simulation independently owns transient
playback with the existing simulation playback clock. Its host supplies frame
presentation. Neither product depends on the other. This slice does not migrate
the complete Design or Sim applications or change workcell analysis.

Verify independently packed consumer installations and dependency boundaries,
canvas identity and untouched pixels, pending mount teardown, simultaneous
targets, design edits and replay, simulation time and cancellation, reattachment
and existing Framework container and canvas lifecycle behavior.

## Design editor entry

The Design SDK owns the one-call editor on a supplied HTML container or canvas.
For a container, Design adds its own resizable editor area, canvas and optional
controls, retaining existing host children. A container admits one editor until
disposal completes. Failure or disposal releases the claim and owned nodes.
For an existing canvas, Design borrows the exact target and preserves it. Its
default controls select Rectangle, Select, Undo and Redo. Callers can replace
the ordered controls with built-in commands and named actions receiving the
same public Design tools, or supply their entire UI. Registered actions can also
run by ID with the toolbar hidden. All document writes and
history go through the existing Design session. The canvas binding owns the
session lifetime. Failed initialization and disposal release the binding and
SDK-owned controls. The packed browser cases exercise each mode, history and
reuse of the target. This step changes only the Design entry and its consumer
proof, documentation and flow.

## Place the editor as a component

The Design SDK owns the public AsyraDesign component and asyra-design HTML
tag. These are public distribution names. A browser element owns one Design
session, mounts at its template position, preserves state across a synchronous
DOM move and releases its session after removal, including during startup.
React exposes the named component. Other hosts can use the registered element or createDesign. TypeScript compiles the SDK implementations and their public declarations for distribution.
Mount options reach the same Design action registry. The Canvas SDK has no UI
or framework dependency. Verify the package exports, JSX types, startup,
editing, independent instances and disconnect/reconnect in packed consumers.

### Element sizing

The declarative element fills the layout space assigned by its parent. With
an indefinite parent height its intrinsic height is the dynamic viewport
height. On a page containing only the editor, browser-default body margins
yield to an edge-to-edge layout. Authored margins and panel padding remain
part of the application's layout. Toolbar and canvas share this area. The
existing canvas ResizeObserver owns drawing buffer updates. Packed browser
checks resize the window and panel independently, including a framework root.

## Full Design workspace

The default container and declarative entries mount the maintained Design app's
non-conversation workspace. Its registered editing features, layers, properties,
menus, renderer, text overlay and optional collaboration session have the same
owners in apps/asyra-design. A host supplies initial document or collaboration
settings and named actions without Framework imports. Browser input, portals and
styles belong to each workspace. The borrowed-canvas API retains its lightweight
tools. Verify real editing, isolation, configured actions, lifecycle and packaged
assets from an independent JavaScript installation.

### Feature availability

The embed step owns a per-instance runtime policy over the local commands
cataloged in sdk/design/FEATURES.md. Resolve it at mount, gate the distinct
input and facade paths, and preserve schema registration, remote replay and
rendering. Host chrome visibility is independent. Acceptance runs on packed
consumers with the full workspace and borrowed canvas.

### Host-owned Design controls

With workspace chrome hidden, host controls read projected properties and
call the same app operations for text, paths, selection, layers, appearance,
viewport and recovery. The host receives detached reads and subscriptions
scoped to its editor. Reset rebinds observers and destroy releases them.
Validate using a packed JavaScript consumer, including disabled operations,
document reload, Undo and collaboration recovery.

### Workspace common APIs

The embed step binds Design common operations to the creating container editor.
The app owns signatures, work and feature admission. The host receives grouped
commands, detached document reads, transaction handles and scoped observers.
Reset retains the editor entry and retires session-local resources. Destroy
releases the owner. Verify the catalog, mixed feature policy, callback lifetime
and independent documents with two editors in a packed plain JavaScript consumer.

### Extension UI and live availability

Each editor exposes its own accepted IDs through the read-only `features` property, including disabled features, host actions and registered extensions, from the same registry used for validation.

The SDK mounts each registered group in declaration order at its default outlet,
a host element named by `moveUITo`, or a temporary manual target. Clearing an
explicit target restores the default. Each editor owns its mounts and cleans
them up on disposal. Live feature admission updates commands and visible groups.

The host owns the container's position, pointer interactions and any per-user
layout preferences. Moving the host container keeps the same controls and
editor. The packed browser fixture demonstrates dragging its own toolbar,
restoring its position, editing a selected object, and undoing that edit.
Verify that SDK-mounted groups expose only their controls.

The packed React quickstart must automatically save committed edits with a stable local storage key and reopen the board in
both a default Vite development server and production preview. Replacing the
document reference or collaboration identity on a declarative host retires
the old editor before opening its successor. Keep built-in feature IDs
reserved for their owning commands. If extension UI fails to mount during
activation, restore the previous policy before allowing a retry.

### Ready editor, packaged tools and persistent nodes

React reports each ready editor through `onMount`. Design exports framework-independent
Position and Dimension definitions from `@asyra/design/inspector-rows`. The host lists
standalone groups in `ui` and supplies optional HTML element IDs in `moveUITo`.
Position and Dimension each own one app-rendered control surface per editor. Installed rows move between the original panel and external targets without duplication. Target changes preserve the editor and document history. React consumers install Design as one direct dependency and can enable browser persistence with a storageKey prop.
The app registers an extension's stable component type, scalar property schema
and preset render strategy before validating a local or supplied document.
Reads and rendering remain available while the owning extension is disabled.
The packed consumer checks editing, undo, redo, real rendered geometry, pointer
selection, reload and feature policy through public APIs.

Keyed local boards persist structured snapshots in IndexedDB. The board owns
one connection, coalesces committed edits within one turn and closes the
connection on disposal. A missing IndexedDB record admits one validated legacy
snapshot from the same key. Atomic import precedes removal of that legacy
value. A failed import leaves the original available for retry.

### Compose inspector row items

The container editor exposes Position and Dimension through `getUI(rowId)`.
The row owns its layout and offers named native items, complete ordering through
`setItems`, and relative insertion through `insertAfter`. Independent insertions
return their own removal functions. Item IDs are scoped to a row, transient,
and independent of document property identities.

The SDK holds one ordered snapshot per editor and row across frame replacement.
The app renders the same keyed controls in the native panel and external row
surface. It owns numeric input styling, parsing and commit interaction. A host
supplies a numeric item's current value, subscription and write callback.
Native fields retain their app projections and edit commands. A row update
notifies only that row. Moving it preserves its controls and subscriptions.
The packed consumer checks order, native and custom edits, undo, independent
removal, invalid changes, row relocation, cleanup and editor isolation.

### Configure the workspace directly

React accepts common presentation and feature settings directly. Presentation
changes update the mounted workspace. Built-in rows accept target IDs without
a separate UI package. Explicit group definitions retain their owner and order.
Rows support zero-based insertion and removal alongside named anchors.
A registered numeric field binds one selected node to the existing property
command and document schema. Disabled nodes remain readable. The packed JS and
React consumers exercise the shortcuts, explicit composition, history and type
errors. The app owns rendering and transactions, the SDK owns row composition,
and each subscription lives only as long as its mounted field.

### Inspect workspace UI by purpose

The app owns the static inspector row registry. Its row IDs, default field
order and placement feed native rendering, the packed SDK, getUI declarations
and inspection markers. A relocated row has one marker in its current host.
Each SDK-owned workspace surface and control exposes a domain-specific DOM
attribute at its rendering owner. Host extensions own the contents of their
marked mounts. Rendering a marker does not register a composable template.
Packed React and JavaScript hosts verify the catalog, field markers, panel
ownership and relocation. Debug examples cover the same-document workspace and shadow boundaries.

### Compose and place workspace controls

The embed step exposes per-editor handles for named workspace chrome. The app
owns each control, contextual visibility and command handlers. The SDK owns
ordering, custom item lifetimes and exclusive host placements. Group items
render in template order. An external placement wins over the default home.
Releasing it restores that home. Hidden panels can service explicit placements.
Canvas rendering and document record identities stay under their current owners.
Expose native groups and leaves as framework-independent SDK component definitions
from the workspace registry. React provides named JSX adapters for the same IDs
using the nearest ready editor. Per-editor actions resolve through live handles.
Verify discovery, order, command dispatch, feature changes, teardown and editor
isolation using separately installed React and JavaScript tarball consumers.

### Share a ready editor across React components

The embed step gives each React provider one board host. Sibling controls read
the nearest provider across files. The browser host owns startup, replacement
and disposal. Its current editor is the provider snapshot, including null while
loading or after release. Document edits do not publish editor identities.
A configured React board and its hook share the action catalog from one
registration. The hook verifies the nearest ready board belongs to that
definition. The browser host delivers active startup errors to React and keeps
browser error reporting when unhandled. Action admission reports the disabled
owner and attempted action from its existing registration.
The React adapter mounts after hydration with the caller's settings. Equivalent
failed target settings do not trigger another startup. A configured board can
select a document per instance. Catalog definitions are fixed for a session;
replacement requires a new mount, while feature availability stays live.
Document preflight and action registration preserve the owner's diagnostic.
Keep standalone mounting and onMount for product-owned cross-board controls.
Verify independent and nested providers, replacement, consumer cleanup and
unmount in a Strict Mode React application installed from the SDK tarball.

### Complete workspace extension and storage contracts

The embed step owns the public catalog, placement lifetimes, action context and
local storage feedback. Resolve native parts, installed groups and action buttons
once per editor. Both declarative targets and imperative mounts use those owners.
Disabled groups remain readable by default and reject interaction. The app owns
selected-node projections and guarded scalar writes for number, text and checkbox
inputs. Public observations describe the registered app projections. Each local
document reports its own writes and retries the latest state. Preserve collaboration
recovery, hidden chrome, exclusive placement, history and independent editors.
Verify the declarations and actual interactions in separately packed JS and React
consumers, including disabled controls and a failed IndexedDB write.

The packed declarations carry the installed node schemas into property reads, common
commands, callbacks and configured React hooks. Use the editor's field catalog for
completion and the requested keys for result projection. Document IDs and host-owned
strings remain dynamic. The packed consumer checks valid and invalid TypeScript calls,
language-service completions and a real custom-node read. It also exercises standalone
extension actions, settings with erased field schemas, and keyed fill and stroke edits.

| Public surface | Name owner and inference boundary |
| --- | --- |
| Canvas and Simulation | Canvas accepts a host canvas and infers the tool session. Simulation takes playback times and callbacks. Neither accepts a named field or command catalog. |
| Design editor and React | Registrations supply feature, action, UI, node and scalar field names. React props, configured hooks and mount callbacks share the board configuration. |
| Element reads and writes | Computed fields, high-level geometry and text edits, and bounded design-context columns each follow their own owner. An arbitrary element ID cannot determine which installed node is present. |
| Common APIs and observations | Use registered element types, vector record fields, snapshot keys, raw tool IDs and per-editor feature IDs where the SDK owns the source. Custom data sources supplied to a reader or inspection adapter own their data. |
| Host, storage and user values | DOM targets, room and storage keys, record IDs, render layer names registered at runtime, CSS cursors and colors, text, names and opaque metadata are supplied by the host or document. |

## Shared workspace customization

Both container SDKs own reversible command, shortcut, tool and extension
lifetimes. The Input System owns keyboard dispatch. Native tools keep their
App policy. Contributions supply data, callbacks and presentation only.
A failed install rolls back the whole contribution. Dispose views before
their session, and restore registrations after replacement without sharing
any active tool or callback with another editor. Keep raw canvas and base
Canvas contracts unchanged.

Node schemas enter the native App registry at startup. Only data enters
documents. Mount interactive views for visible registered nodes, derive their
positions from App viewport and geometry, and send field edits through the
App commands. Host controls own their events. The workspace keeps the rest.
Verify packed consumers for key hints, tool dispatch, ordering, disposal,
collisions, interactive fields, history and visibility. No release or merge.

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
