# Lounge furnishings

Status: lounge fidelity remains under owner review. The owner removed the left
wooden display cabinet, plant stool and all their contents. The central table,
separate floor flowers and other lounge furnishings remain. The armchair has been rebuilt from continuous padded sections; final owner
approval remains separate from automated and agent visual review. All work
uses the existing local Blender without additional spending.

The [current white armchair and photographic review](../furniture/ARMCHAIR-REFERENCE-RECONCILIATION.md#upholstery-and-camera-review) include unmarked renders of the shell and the independent cushion in all five views, fixed trace overlays, a grazing-light comparison and physical measurements of panel smoothness.
The [713 mm armchair white model and five-view overlays](../furniture/ARMCHAIR-REFERENCE-RECONCILIATION.md#713-mm-white-armchair) document the independently fitted cushion and the whole-shell surface measurements.

The [fixed-trace panel review](../furniture/ARMCHAIR-REFERENCE-RECONCILIATION.md#fixed-trace-panel-review) records the open geometric discrepancies, the physical stitch locations and the unmarked five-view comparison.

## Authority and production owners

The [complete approved scene](../architecture/review/approved-office-reference.jpg)
and the owner's subsequent lounge crops govern arrangement, silhouette and
appearance. The numerical [room recipe](lounge-furnishings-spec.json) fits these
items inside the current expanded room; unknown photographic subjects, hidden
joinery and exact flower species remain explicit reconstruction assumptions.

Each item has exactly one production route:

| Item | Production route | Individual reference or construction sheet |
| --- | --- | --- |
| Sage two-seat sofa | Background Blender | [Approved sofa sheet](../furniture/review/03-sofa-v1.png) |
| Orange armchair | Background Blender | [Approved widened chair sheet](../furniture/source/side-source-reset/five-views-v3-wider.png) |
| Two yellow pillows | Background Blender, two instances | [Pillow sheet](../textiles/review/03-throw-pillow-v1.png) |
| Curved floor lamp | Office geometry | [Lamp construction](review/floor-lamp.svg) |
| Six cloth-hung photographs | Office geometry plus raster print surfaces | [Frame construction](review/hanging-frame.svg) |
| Round bound rug | Office geometry | [Rug construction](review/round-rug.svg) |
| Closed blue-grey book | Office geometry | [Book construction](review/book.svg) |
| Cup and tabletop plant | Existing mug/plant geometry owners | [Mug](../desk-items/review/02-ceramic-mug-v1.png), [plants](../small-plants/review/01-potted-leaf-plant-v1.png) |
| Dark floor plant and pale flowers | Plant geometry plus named flower parts | Original lounge crop; leaf recipe `broadleaf-round` in the plant specification |

Construction SVGs explain the authored geometry and dimensions. They are not
photographs recovered from the source. Generated model views are separate
implementation evidence: [sofa](review/two-seat-sofa-model-review.png),
[chair](review/lounge-armchair-model-review.png), and
[pillow](review/throw-pillow-model-review.png). Final placement and appearance
must also be inspected in the real app.

## Blender-only upholstery

`apps/asyra-office/scripts/build-lounge-upholstery.py` reads the approved
furniture/textile numeric recipes, creates the objects in background Blender,
and writes [the editable authoring file](lounge-upholstery.blend) and
`apps/asyra-office/src/assets/generated/lounge-upholstery.json`.
The Blender file retains named collections and parts, materials and UVs. Toggle
the three overlapping asset collections/objects for individual authoring.

Run the existing installed Blender executable with:

```sh
blender --background --factory-startup --python apps/asyra-office/scripts/build-lounge-upholstery.py
# Add -- --render-review for the separate individual model PNGs.
```

No app-side sofa, armchair-panel or pillow generator remains. `catalogAsset`
and `throwPillow` only load completed meshes for these items; missing artifacts
fail the build rather than invoking a procedural substitute. The retired
partial armchair exporter, panel generator and panel-only artifact are removed.
Numeric component definitions remain Blender inputs, not a second app route.
The source fingerprint covers the furniture specification, textile specification
and background authoring script followed by the approved chair photograph, in that order. A script-only change therefore
requires regeneration and cannot pass the freshness gate with a stale export.

Sofa: twelve independently named regions, two seat and back cushions and four
short feet. Its arms rise towards the rear; the reduced base still overlaps
the seat undersides by 20 mm. Chair: six regions - one connected Blender-remeshed
outer shell, separate seat cushion and four splayed wooden feet. Foot end sections are horizontal so floor contact is
real, not an assembly translation hiding angled tips below the floor. Pillows
use a pressure-membrane surface with concave side outlines and continuous
fullness across the diagonals. Each leans independently against the sofa while
its lowest point contacts the seat. The armchair has one upholstered shell with a horizontal padded front apron.
Each inner arm meets the back along a short, rising tuck. The separate seat has a
bowed front, rounded cheeks and a sewn edge where the crown turns into the boxing.
The inner half of each arm nose curves back around the adjacent seat corner. The four
splayed wooden feet support the upholstered volume. The seat and shell bakes
measure proximity to the opposing mesh along their contact.
See the [five fixed-camera photo pairs](review/armchair-photo-pairs.jpg),
[before-and-after overlays](review/armchair-panel-fit-five-views.png) and
[visible panel measurements](review/armchair-visible-panels.json).
The app uses the Blender export
with separate UV-matched nap and contact bakes for the shell and seat. Both
cloth maps include fine tangent normals. A third surface map wraps the photographed wood grain around the four feet. Instances share the immutable maps.
The turned arm fabric is brighter across its rounded crown and fades into the
flat side panel. The colour review uses five fixed Office cameras. Nominal dimensions are
713 x 659 x 690 mm for the construction recipe. The finished chair including the front boxing measures 713.0 x 693.4 x 690.0 mm and uses 19,960 of the 20,000 triangles. The approved multi-view images take priority over numeric/prose hints.
Front/back taper, crown depth, inner wrap, low arm clearance over the seat, paired
near/far side landmarks, rear-arc continuity, arm sections and rear silhouette constrain the exported
geometry. Five-view clay and colour comparison can reject a numerically passing
asset; see the [multi-view reconstruction](../furniture/ARMCHAIR-REFERENCE-RECONCILIATION.md).


Blender unwraps each surface before export. UV seams may split render vertices;
watertightness is therefore checked after identifying coincident geometric
vertices, not by assuming a UV seam is a hole. Normals remain smooth across UV
seams. Materials, colours and whole-object XYZ scale remain independently
replaceable through the existing AssetPart/OfficeComposer contracts. Loading
returns independent parts; changing one instance cannot mutate another.
The lounge sizes pillows independently of the sofa and applies each instance's
individual XYZ lean to both completed tiers before seating the lowest point;
it retains the authored distant geometry and scales its error bound with the
instance. This restores LoD availability, not a measured frame-rate guarantee.

Pillows now expose independently replaceable `body` and `seam` materials.
The two clipped surface regions share one closed Blender silhouette. Body
albedo uses the physical weave recipe; the 1.5 mm seam remains solid. Both
near/far tiers share projection charts, are sized before material preparation,
and retain their instance-specific tilt/contact placement. No app-side pillow construction
or fallback exists. The coffee table now uses its documented physical grain and
continuous normal-weighted rim blend; its legs and underside stay solid.

Material preparation uses existing admitted 512-square surfaces and ordinary
Preset materials. It adds no runtime shader, frame loop or lighting texture.
The asset review suite records six views per asset (including the underside),
with the lounge suite checking the same assets in their actual room.

## Regular furnishings

- Floor lamp: 1.152 m total height, 90 mm base radius, 7 mm stem radius,
  85 mm curved return, hollow 2 mm bronze shade, softly emissive diffuser.
  Base touches the floor. The stem, shade and diffuser are separate material
  regions; no wall-sconce substitute or phantom wall mount remains.
- Rug: 2.05 m circular footprint, 12 mm height, continuous 13 mm bound edge.
  Pile base is #817B91 and binding #655E74. The centre is dark from 0 to
  R/2, where R is the complete 1.025 m radius including binding; the annulus
  from R/2 to R has fine warp/weft and irregular flecks. The 512-pixel surface
  uses planar XY coordinates and one-texel antialiasing. Only the outer field
  receives woven normal detail. There is no crescent or baked furniture shadow.
- The left display cabinet, plant stool and their attached plant/book/ceramics
  are removed by owner direction, including their constructors and room recipes.
  The separate pale-flower floor pot retains its previous position.
- Book: 225 x 160 x 26 mm; two covers, page block, spine and page edges.
- Hanging frames: six distinct widths/heights and staggered positions in the
  room recipe. Each has 9 mm rails, recessed mat/print, a 14 mm cloth loop
  folded over a wall peg, and a peg inserted into the supporting wall. No
  front clip presses the photograph against the wall.

## Clear photographic content

[Photo atlas](review/lounge-photo-atlas.png): six 512 x 512 source tiles in a
1536 x 1024 raster. Printed content uses the existing shared artwork preparation
and explicit 512-pixel sampling. Frame aspect ratios choose an undistorted crop;
only print interiors receive these pixels. Room lighting and geometry are never
painted into the room as a backdrop.

Built-in imagegen prompt: six equal edge-to-edge cells in a 3 by 2 grid, no
frames/borders/text; sharp warm photographs of terracotta jug and cup, country
house, green leaves and vase, espresso and pot, cafe facade, and pottery with
apricot flowers. Cream, sage, ochre and brown palette; no blur or bokeh.
The original source cannot resolve the subjects, so these are reconstructed
photographs rather than claimed high-resolution originals.

## Verification boundary

Permanent tests cover inventory, distinct frame sizes and suspension, sharp
print sources, circular rug, supported geometry admission, grounded feet,
pillow-seat contact, rear-wall clearance, closed upholstery, non-collapsed UVs,
source digest, per-instance isolation and absence of procedural construction.
The app's existing scene budget and structural/table preservation tests still
apply. Hardware E2E captures the actual app overview and enlarged room details;
passing tests alone does not establish reference equivalence.

## Current reference correction limits

The room uses sofa scale 1.12, chair scale 0.95 and independent pillow scale
0.90. Chair centre is (2.234, -1.15) m to clear the coffee tabletop and yaw -94.956864 degrees. The left/right
pillow rotations are (-18,-8,-9) and (-14,11,13) degrees; neither inherits the
sofa scale. Placement checks require clearance from the table at tabletop
height as well as grounded feet and supported pillows. These reconstruction
values are editable; passing them does not supersede the reference or the owner.

The table keeps its canonical circular top and three splayed supports, with
26/34 mm nominal lower/upper leg diameters. Its lounge finish is warm brown
#9D704C, grain #795135 and supports #382A1F. Other catalog users inherit the
corrected leg geometry, not the lounge palette or placement.

The retained [lounge source](../architecture/review/lounge-proportion-source.png)
is the comparison authority. Individual construction diagrams separate source
interpretation from implementation; their contents are not source photographs.
Formal tests check the removed furniture and dependent contents remain absent,
retained floor flowers and table, and radial coverage in eight directions.
Actual-app E2E includes the cleared left wall and enlarged rug views.

The owner replaces the previous crescent with an exact concentric radius rule;
there is no remaining motif-identification question. The room coffee-table
instance is 840 mm in diameter and 350 mm high, independently of its unchanged
620 x 620 x 320 mm catalog default. This source-guided size is pending owner
visual review; the other two office tables retain their placements and sizes.

## Reconstruction assistance research

The five-view armchair sheet remains the geometry authority. The owner requires
zero additional spending. Use the already-installed background Blender for
authoring, physical sizing and source-aligned front/side/back/top/three-quarter
comparison; do not require a paid generator or subscription.
The rebuilt export must pass source-space shape tests and actual-app multi-view
inspection; topology tests alone do not establish likeness.

- <a href="https://docs.meshy.ai/en/api/multi-image-to-3d" target="_blank" rel="noopener noreferrer">Meshy Multi-Image API</a>
  accepts one to four views of the same object. Generation is a candidate, not
  evidence of accurate reconstruction.
- The connected Runway tool exposes multi-view Tripo generation, but current
  authentication is expired. Model access and generation cost are unverified.
- The connected Blender generator is unavailable; the addon reports an obsolete
  protocol. No addon update was performed. Background Blender remains available.
- <a href="https://github.com/microsoft/TRELLIS#installation" target="_blank" rel="noopener noreferrer">TRELLIS requirements</a>
  include an NVIDIA GPU with at least 16 GB and CUDA; it is not a ready local
  macOS route. No dependency was installed and no paid generation submitted.

The researched cloud options have restricted free tiers, not an assured free
multi-view API workflow. <a href="https://help.meshy.ai/en/articles/15696428-what-is-included-on-the-free-plan" target="_blank" rel="noopener noreferrer">Meshy Free</a>
currently offers 100 monthly credits and 10 monthly Meshy 6 Lite downloads;
API access is excluded. <a href="https://www.tripo3d.ai/product-doc/getting-started/pricing-credits" target="_blank" rel="noopener noreferrer">Tripo Free</a>
currently offers 200 monthly credits with export limited to H2.5. Free output
attribution and licensing conditions require review before adoption. These are
optional research findings, not approved dependencies or required accounts.
No spending has occurred. The previous tool/access-choice question is superseded
by the owner's zero-spend constraint.

## Section reconstruction review

Run the existing background Blender with `lounge-upholstery.blend` and
`apps/asyra-office/scripts/review-armchair-sections.py` for deterministic clay
and colour views. [Side silhouette overlay](review/armchair-side-overlay.svg)
compares the exported geometry with the retained original side image.
[Front](review/armchair-front-clay.png), [side](review/armchair-right-clay.png),
[back](review/armchair-back-clay.png), [top](review/armchair-top-clay.png), and
[oblique](review/armchair-three-quarter-color.png) show the authored result.
The front illustration has perspective; [the additional perspective view](review/armchair-front-reference-color.png)
is a comparison aid, not a recovered original camera. Actual app review remains
required because Blender lighting differs from the production scene.
