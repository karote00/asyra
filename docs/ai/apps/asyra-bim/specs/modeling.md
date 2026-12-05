# Semantic modeling and landmark reconstruction

## Current implementation target

Deliver the plan's shared modeling foundation and editable building/bridge
models, including Taipei 101 and Danjiang Bridge demonstration documents.
The user authorized pushing validated implementation and demos on 2026-12-05.
No publication, deployment, dependency upgrade or third-party asset purchase
is implied. Later IFC, coordinated orthographic drawings and collaboration
remain separate milestones, not prerequisites for a perspective modeling slice.

## Precision contract

Canonical coordinates and dimensions use finite IEEE double precision meters.
Geometry is generated in local coordinates, with world poses applied exactly
once. Supported authoring dimensions range from 0.001 to 10000 meters; nonfinite,
negative, zero or resource-exhausting input rejects before canonical mutation.
This numeric range is not a survey-accuracy claim.

Straight edges are exact analytic segments. Circular tessellation is selected
from an explicit chord-error bound, never a fixed low segment count. For radius
r and n sides, the maximum radial error is r * (1 - cos(pi / n)). Reject any
request that would exceed the declared vertex budget rather than silently
lowering quality. Meshes have consistent outward winding, finite unit normals,
nondegenerate triangles and closed boundaries where solids are promised.
Hard architectural edges remain hard; smooth surfaces use analytic normals.

Rectangular wall openings are actual missing volume, not painted rectangles or
intersecting cover geometry. Opening admission requires strict host containment
and non-overlap; touching boundaries need a separately specified topology.
Primitive decomposition must represent exactly the union of the solid material.
No hidden volume may inflate net quantity reports.

Render antialiasing and geometric accuracy are different gates. Use the existing
spatial renderer's antialiasing and DPR contract. Inspect full-view and close-up
screenshots at recorded DPR and viewport sizes, including diagonals, cables,
curved profiles and coplanar seams. A finite pixel display cannot guarantee zero
aliasing at every scale. Acceptance means the declared geometric tolerance and
reviewed operating views pass; no universal 'perfect shape' claim is allowed.

## Landmark evidence

Original procedural demo data may use documented public dimensions. Third-party
meshes, textures, drawings or photographs are not bundled without usable rights.
Every known measurement has a source and unit; inferred proportions are labeled.
The model is a reconstruction, not an as-built engineering deliverable.

- Taipei 101: 508 m total height and 101 above-ground floors, according to the
  <a href="https://land.dof.gov.taipei/cp.aspx?n=F2C9F6EA2A053B01" target="_blank" rel="noopener noreferrer">Taipei Department of Finance</a>.
- Danjiang Bridge: 920 m main bridge and 450 m main span; the architect describes
  a 200 m mast in its
  <a href="https://www.zaha-hadid.com/architecture/danjiang-bridge/" target="_blank" rel="noopener noreferrer">project description</a>.
  Government publications also report 211.4 m tower height. These references
  do not establish an identical elevation datum: do not average or silently
  substitute them. The demo must state its chosen datum and source explicitly.
- The <a href="https://www.thb.gov.tw/News_Content_table.aspx?n=12181&s=280160&sms=14672" target="_blank" rel="noopener noreferrer">Highway Bureau</a>
  corroborates main bridge and main span dimensions.

Facade offsets, taper stations, cable anchor locations, deck profiles and
foundation geometry need drawings or declared reconstruction assumptions.
Neither mathematical mesh precision nor visual similarity proves those guessed
measurements correct. Commercial product release requires clearing source and
asset rights for its actual distributed content; this task does not claim that
public visibility of a reference grants redistribution rights.

## Owner route and errors

Input -> registered Feature -> validated App API -> Core Scene Tree/Props in one
Factory transaction -> affected read projections -> SpatialLayer/Render and UI.
Save/reopen uses the document-session and Core load contracts. Undo/Redo uses
owner replay. No UI/mesh state acts as another editable document.

Geometry is an App domain producer. It accepts admitted parameters and returns
immutable local geometry and analytic quantities. Renderer, picking and exports
must consume that result instead of independently recreating shapes. Current
proof files own pure geometry only, not runtime admission or rendering.

Geometry failure returns a bounded error. No box fallback, reduced-fidelity
success, partial canonical document or stale retained geometry may mask it.
Camera-only updates must call the supported camera projection path and perform
zero geometry work. Pose and appearance updates preserve shape output.

## First owner step and formal cases

Task 1's first segment owns `apps/asyra-bim/src/geometry/` and its permanent
`__tests__` only, plus this specification and its exact flow. Implement analytic
rectangular sections, tapered extrusions and error-bounded round members, then
prove: finite/index-valid mesh, signed volume, outward winding, nondegeneracy,
chord error, host opening volume, rejection and resource limits. Quantities
compare to independent analytic formulas, not snapshots of generated arrays.

No reusable Framework geometry capability is replaced by this App domain
producer. Public spatial admission is a separate integration gate. Production
runtime wiring cannot begin until that integration and whole-flow review pass.
New persisted identifiers remain undecided until the schema owner step.

## Performance and verification

Measure generated vertex/triangle counts and generation time at fixed dimensions
and tolerances. Geometry limits are deterministic; timing is reported with the
machine and input. Camera reuse, affected-entity updates, disposal and persistence
require normal-caller tests in subsequent owner steps. Passing pure geometry
cannot close those runtime or visual criteria.

## Design review - initial geometry feasibility

Public spatial admission accepts the generated wall, tapered block and round
member through `@asyra/preset/spatial-contract`; immutable admitted descriptors
retain identity on repeated admission. The independent tests check volume,
watertight edge incidence, normal lengths, nondegenerate faces, resource rejection
and local Float32 conversion error at the 508 m landmark scale. No concrete
renderer or new dependency is required for these supported primitives.

This establishes only the initial geometry segment. Whole-flow implementation
readiness remains open for canonical schemas, revision-bound preparation, durable
storage, dependency propagation, landmark curved surfaces and visual interaction.
The user confirmed public-data reconstruction with explicit provenance on
2026-12-05. Missing as-built data is not a reason to falsify demo accuracy.

### Curved tower feasibility

The bounded elliptic-loft producer uses four cubic controls per center/radius
axis and monotone height. Positive radius controls prevent collapsed rings.
The tessellation bound includes longitudinal, angular and mixed derivatives;
analytic side normals preserve smooth shading, while caps keep hard normals.
A 250,000-vertex budget rejects finer requests rather than clamping quality.
The proof includes public spatial admission, source-space interpolation error,
watertight topology and finite unit normals. This does not claim a general CAD
Boolean/NURBS kernel or establish Danjiang's true tower profile.

Run `node apps/asyra-bim/scripts/verify-geometry.mjs` from the repository root.
The producer fingerprints its geometry, tests, configuration, specification and
public admission inputs; it accepts only a complete successful runner report
and updates the geometry criterion. It does not accept the remaining App flow.

## Command admission checkpoint

The next bounded checkpoint owns semantic validation and public Core schema
registration in `apps/asyra-bim/src/init/schema.ts`.
A member has one Scene Tree name; Props owns role, geometry, position, rotation
and RGB color in a single validated `data` field. Names are never duplicated in
Props. The neutral persisted component and property identities are `model-member`
and `model-member-data`; the slot is `memberData`. No previous BIM document format
has shipped, so this is a new contract without migration or compatibility paths.

The command route admits detached immutable input before entering a transaction.
Malformed tuples, sparse arrays, extra geometry fields, invalid quaternions,
unsupported geometry kinds and exhausted tessellation budgets reject. Schema
validation uses the same admission owner and returns false for invalid values;
Framework invalid-load fallback semantics remain unchanged. App file admission
must reject invalid documents before invoking Core load.

This checkpoint does not register Features or start a production runtime. Its
DoD is strict runtime/load-value validation, shared geometry admission without
mesh generation, formal regression tests, TypeScript build, lint and naming.
Actual canonical transactions, revision-bound preparation, projection reuse and
save/reopen remain subsequent integration checkpoints. Passing this checkpoint
cannot satisfy the entire command owner or whole-flow readiness.
