# Lounge furnishings

Status: implementation and review evidence for owner inspection. This does not
assert owner visual approval or close the Office rebuild plan.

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
| Cork noticeboard and five pinned cards | Office geometry plus raster print surfaces | [Board construction](review/noticeboard.svg) |
| Round bound rug | Office geometry | [Rug construction](review/round-rug.svg) |
| Low two-level console | Office geometry | [Console construction](review/console.svg) |
| Closed blue-grey book | Office geometry | [Book construction](review/book.svg) |
| Cup, tabletop plant, console plants | Existing mug/plant geometry owners | [Mug](../desk-items/review/02-ceramic-mug-v1.png), [plants](../small-plants/review/01-potted-leaf-plant-v1.png) |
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
and background authoring script, in that order. A script-only change therefore
requires regeneration and cannot pass the freshness gate with a stale export.

Sofa: twelve independently named regions, two seat and back cushions and four
short feet. Chair: nine regions, curved tapering arms, back, base, cushion and
four splayed wooden feet. Foot end sections are horizontal so floor contact is
real, not an assembly translation hiding angled tips below the floor. Pillows
use a pressure-membrane surface with concave side outlines and continuous
fullness across the diagonals. Each leans independently against the sofa while
its lowest point contacts the seat. The chair back wraps forward by 32 mm at
its sides, tapers at the top and retains the approved 690 mm total height.

Blender unwraps each surface before export. UV seams may split render vertices;
watertightness is therefore checked after identifying coincident geometric
vertices, not by assuming a UV seam is a hole. Normals remain smooth across UV
seams. Materials, colours and whole-object XYZ scale remain independently
replaceable through the existing AssetPart/OfficeComposer contracts. Loading
returns independent parts; changing one instance cannot mutate another.
The lounge tilts both completed pillow tiers once before placing two instances;
it retains the authored distant geometry and scales its error bound with the
instance. This restores LoD availability, not a measured frame-rate guarantee.

Known appearance gap: each pillow currently exposes only one material region.
The textile specification's independent body/seam materials and per-sample seam
mask are not implemented. Whole-part overrides work; independent seam overrides
do not. These requirements remain open, not superseded by the current export.

## Regular furnishings

- Floor lamp: 1.152 m total height, 90 mm base radius, 7 mm stem radius,
  85 mm curved return, hollow 2 mm bronze shade, softly emissive diffuser.
  Base touches the floor. The stem, shade and diffuser are separate material
  regions; no wall-sconce substitute or phantom wall mount remains.
- Rug: 2.05 m circular footprint, 12 mm height, continuous 13 mm bound edge.
  Isotropic XY mapping keeps the pile continuous through the centre. A 512-pixel
  woven surface supplies subtle albedo and normal detail through the existing
  shared surface contract; it contains no painted shadows.
- Console: 290 mm deep, 500 mm along the wall, 430 mm high, four legs and a
  lower shelf at 160 mm. Pots rest on the top and shelf; a separate pale-flower
  pot stands to its right. No flower stems begin above the soil.
- Book: 225 x 160 x 26 mm; two covers, page block, spine and page edges.
- Hanging frames: six distinct widths/heights and staggered positions in the
  room recipe. Each has 9 mm rails, recessed mat/print, a 14 mm cloth loop
  folded over a wall peg, and a peg inserted into the supporting wall. No
  front clip presses the photograph against the wall.
- Noticeboard: 460 x 400 mm, timber frame and cork backing, five separate
  white-edged cards with small pins. It is an assembly, not a blurred scene crop.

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
