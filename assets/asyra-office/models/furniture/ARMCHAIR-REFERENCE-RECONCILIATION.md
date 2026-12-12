# Lounge Armchair - Approved Reference Reconciliation

## Reference authority

The approved multi-view image is the primary authority for visible form. Numeric
recipes, prose descriptions and reconstruction hints are secondary. When they
conflict, correct the recipe and oracle to the images; do not change the intended
shape to satisfy a stale number. Automated success is not visual acceptance.

The live app candidate uses the round-nose clay study. The current native white model and its five photographic comparisons are in the
[upholstery and camera review](#upholstery-and-camera-review).
The [armchair review archive](../lounge-furnishings/review/armchair-archive/README.md)
collects earlier comparison sheets, detail crops and individual app views.

The approved appearance remains `source/side-source-reset/five-views-v3-wider.png`.
On 2026-10-26 the user selected a 15% wider default: **713 x 610 x 690 mm**.
The earlier five-view construction study targeted 713 mm width, 690 mm height and 659 mm finished depth. The 610 mm figure is the construction pattern depth. The removable-cushion study below records its measured mesh dimensions separately.

## Upholstery and camera review

Open the [editable clay model](../lounge-furnishings/armchair-tailored-white.blend), [unmarked photographic comparisons](../lounge-furnishings/review/armchair-tailored-white-clean.jpg) and [the same views with the original traces](../lounge-furnishings/review/armchair-tailored-white-traces.jpg). Each row uses a single camera and a single whole-chair crop for the empty shell and the fitted chair. The loose cushion can be hidden independently in Blender.

Two previously unmeasured defects were visible in the clean photographs. A lower cushion corner could extend 26.4 mm farther forward than the middle of its own boxing. A centrally supported pad could also miss the apron immediately behind its front edge. The review now probes both cheeks at two heights and measures support at 21 stations across the front return. An independent Cycles pass assigns a distinct unlit color to each of the six physical parts. Its visible boundaries are checked against the beauty render and the camera-ray samples. The source digest prevents mixing studies, and each beauty image is checked against its original file digest.

The evaluated shell spans 713.000 mm. The seat has zero intersecting face pairs with the shell and a median clearance of 0.76 mm across 289 bearing samples. The largest lower cheek flare is 1.5 mm. The maximum secondary rise across the cushion crown is below 0.01 mm. The finished shell passed the 3 mm and 9 mm moving probes on both sampling grids.

The old reconstruction of a shifted camera ray missed a native Blender surface hit by 22.87 mm. The corrected reconstruction uses the camera film plane. Its maximum disagreement over five views of this file is 0.51 mm with integer-millimetre depth samples. Every view agreed on the interior part labels and transparent silhouette. The review uses Blender's native renderer and ray casts. The retired scratch rasterizers could crash the Python process when called through a raw pointer and are unnecessary for these checks.

At 480 pixels of registered chair height, mean outer contour distances in front, right, back, overhead and oblique order are 3.78, 5.37, 2.60, 2.38 and 6.19 pixels. These measure the silhouette only. In the unmarked photographs the inner shoulder turn is more distinct, particularly overhead. The lower side dart and the oblique feet also remain visibly offset. The clay review is separate from approval for the coloured production asset.

### White model surface smoothness

The [right-side detail](../lounge-furnishings/review/armchair-surface-side.jpg) shows the area below the arm seam at the same scale and studio exposure. The [five pairs under grazing light](../lounge-furnishings/review/armchair-surface-raking.jpg) show the previous and revised geometry with identical cameras and lighting. The outer arms were faired along the fabric panels while retaining the tighter radii at the nose and upper roll. The separate cushion has a continuous convex crown and its original bearing surface. The spline inventory, foot geometry, and camera transforms match the preceding white model.

The moving probe compares the depth at each panel sample to a cubic through four neighbours. The physical spacing is 12 or 21 mm on both axes. The following values are the 99th percentile of the absolute difference in millimetres, outside intentional seam compression.

| Surface | Before (mm) | After (mm) |
| --- | ---: | ---: |
| Left side | 0.361 | 0.111 |
| Right side | 0.360 | 0.112 |
| Outer back | 0.064 | 0.052 |
| Inner back | 0.194 | 0.160 |
| Cushion crown | 0.340 | 0.104 |

The deepest longitudinal hollow on the crown fell from 4.561 to 0.049 mm. Both staggered 3 mm and 9 mm curvature scans passed on the underlying foam and finished cover. The [comparison baseline](../lounge-furnishings/review/armchair-panel-fairness-baseline.npz) was measured from the previous white model (SHA-256 `c39236f74d5a91f7d14a86dd5e1514eda4bafae4761bcb9a8f57602a9cf73cf5`).

To regenerate the comparisons and audit their registration from the repository root:

```sh
model=assets/asyra-office/models/lounge-furnishings/armchair-tailored-white.blend
out=.yarn/armchair-tailored-review
scripts=apps/asyra-office/scripts
mkdir -p "$out"
baseline=assets/asyra-office/models/lounge-furnishings/review/armchair-panel-fairness-baseline.npz
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-panel-fairness.py" -- check "$baseline" "$out/panel-fairness.npz"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-panel-fairness.py" -- rake "$out/raking"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-removable-seat.py" -- fingerprint "$out/cushion.sha"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-removable-seat.py" -- render "$out/views" "$out/cushion.sha"
blender -b "$model" --python-exit-code 1 -P "$scripts/check-armchair-render-registration.py" -- capture "$out/ids"
python3 "$scripts/check-armchair-render-registration.py" check "$out/ids" "$out/views/assembled"
python3 "$scripts/check-armchair-edge-fit.py" "$out/views/assembled" --cushion-samples "$out/ids/native-rays.npz"
python3 "$scripts/review-armchair-removable-seat.py" clean-sheet "$out/views" "$out/clean.jpg"
python3 "$scripts/review-armchair-removable-seat.py" revised-sheet "$out/views" "$out/traces.jpg"
```

## Fixed-trace panel review

**Open.** The [Blender study](../lounge-furnishings/armchair-panel-registration-study.blend) is a review asset. The five original photographs, shell and assembly are available [without guides](../lounge-furnishings/review/armchair-panel-registration-clean.jpg) and [with the fixed photographic guides](../lounge-furnishings/review/armchair-panel-registration-traces.jpg). Both model columns use the assembled crop. The room asset has not been replaced.

The earlier 3.61 px result was a local cushion measurement. Testing that model against the complete chair finds 28 px of error at the side rise and 26 px at the overhead front arms. In this revision the two measurements are 2 and 21 px respectively, at a registered height of 480 px. Although the overhead mean improved from 9.47 to 6.66 px, the side mean increased from 7.12 to 8.67 px. In the unmarked images the front boxing still appears lifted, and the overhead arm ends are too narrow.

The [stitch detail](../lounge-furnishings/review/armchair-panel-registration-junctions.png) measures the real curve endpoints projected from Blender. The upper junction now misses the right and oblique marks by 0.61 and 0.19 px, respectively. At the lower junction the oblique photographic mark lies 15.63 px from the line of possible projections of the right mark under this registration. A single 3D endpoint cannot exactly hit both marks in this camera setup. This concerns that endpoint only.

The evaluated shell width is 713.000 mm. The finished-surface curvature check still fails after moving the pressed seams. Release remains open for the arm profiles, seat boxing, and smooth upholstery. Generate the permanent review evidence from the same saved model. Run the combined image check after sampling the chair and rendering the five views:

```sh
python3 apps/asyra-office/scripts/check-armchair-edge-fit.py "$out/views/assembled" --previous "$previous/views/assembled" --cushion-samples "$out/samples.npz"
python3 apps/asyra-office/scripts/review-armchair-removable-seat.py clean-sheet "$out/views" "$out/clean.jpg"
```

## 713 mm white armchair

Open the [editable Blender model](../lounge-furnishings/armchair-713-white.blend) or the [five-view comparison](../lounge-furnishings/review/armchair-713-white-five-views.jpg). Each row shows the photograph, the bare upholstered shell and the chair with its cushion fitted. The two renders share the assembled crop. Both use the original camera origins and viewing rays.

The shell measures 713.000 mm across its evaluated upholstery. The arm rolls turn continuously into the back. Each inside shoulder join crosses its roll and ends in the seat well. A separate cushion has a crowned top, a smooth front boxing panel, rounded front returns and a compressed underside. The evaluated cushion has zero intersecting face pairs with the shell. The median clearance on 289 central bearing rays is 0.69 mm. The Blender file is self-contained.

The complete exposed upholstery passed both moving-probe grids. On the standard grid the largest adjacent-turn changes were 3.98° at 3 mm and 9.49° at 9 mm. With the grid shifted half a pitch they were 3.75° and 9.42°. The respective limits are 4° and 10°. The probe excludes intentional seams and the concealed central bearing as specified in the review script.

The [visible cushion outlines](../lounge-furnishings/review/armchair-713-white-cushion.png) use the fixed 600 × 500 photographic frame.

| View | Mean contour distance | Visible area intersection over union |
| --- | ---: | ---: |
| Front | 3.14 px | 93.5% |
| Right | 3.97 px | 61.4% |
| Back | Fully concealed | — |
| Top | 1.71 px | 98.1% |
| Three-quarter | 4.69 px | 87.7% |

The exposed forward edge in the three-quarter view measures 3.61 px from its trace across rows 255–295, down from 25.88 px in the preceding model. Viewed from above, the rear edge measures 1.25 px and the two front corners measure 2.48 and 2.78 px. These values measure projected edges. They do not establish photographic identity.

To reproduce the comparison from the repository root:

```sh
study=assets/asyra-office/models/lounge-furnishings/armchair-713-white.blend
review=apps/asyra-office/scripts/review-armchair-removable-seat.py
probe=apps/asyra-office/scripts/review-armchair-surface.py
out=.yarn/armchair-white-review
mkdir -p "$out"
blender -b "$study" --python-exit-code 1 -P "$review" -- width
blender -b "$study" --python-exit-code 1 -P "$review" -- check-separation
blender -b "$study" --python-exit-code 1 -P "$probe" -- --finished
blender -b "$study" --python-exit-code 1 -P "$probe" -- --finished --half-step
blender -b "$study" --python-exit-code 1 -P "$review" -- sample "$out/samples.npz"
python3 "$review" check-finished-seat "$out/samples.npz"
blender -b "$study" --python-exit-code 1 -P "$review" -- fingerprint "$out/cushion.sha"
blender -b "$study" --python-exit-code 1 -P "$review" -- render "$out/views" "$out/cushion.sha"
python3 "$review" revised-sheet "$out/views" "$out/comparison.jpg"
```

## 713 mm shell and independent cushion

The [editable white model](../lounge-furnishings/armchair-713-shell-seat-study.blend) has a 713.000 mm evaluated shell. The reconstruction used the nominal 690 mm height. The shell and cushion are independently editable. The cushion has a new perimeter, a rounded upper panel and a compressed bearing face. At the fitted position the evaluated meshes have zero intersecting face pairs. The median vertical clearance across 289 central bearing samples is 0.48 mm.

The [five-view comparison](../lounge-furnishings/review/armchair-713-shell-and-cushion.jpg) shows each original photograph, the bare shell and the assembled chair. The two Blender renders share the same camera, lens and crop. The five camera origins and ray directions match the previous study exactly. The traced silhouette includes the cushion wherever it protrudes in the photograph.

The [visible cushion comparison](../lounge-furnishings/review/armchair-713-cushion-traces.png) compares the edges of the part visible from each camera. Distances below are bidirectional means in the 600 × 500 registered frame. The rear view has zero visible cushion pixels.

| Visible cushion | Previous (px) | Revised (px) | Revised area intersection over union |
| --- | ---: | ---: | ---: |
| Front | 3.30 | 2.53 | 94.7% |
| Right | 10.57 | 3.35 | 60.9% |
| Top | 8.25 | 2.65 | 97.0% |
| Three-Quarter | 8.88 | 6.25 | 83.6% |

Overhead, the rear edge improved from 13.21 to 3.07 px. The left front corner improved from 11.43 to 1.80 px and the right front corner from 11.34 to 1.81 px.

Both rising arm-to-back junctions passed the finished-skin moving probe on the standard and half-step grids. The inspected region is above 360 mm, behind the local Y station of −155 mm and more than 160 mm from the centre plane. The 3 mm and 9 mm probes reached 3.96° and 9.81° on the standard grid, and 3.99° and 9.92° on the offset grid. The limits are 4° and 10°. The whole-shell sweep remains open with 1,975 and 8,288 over-limit windows respectively on the standard grid. The highest scores occur near the front arm nose. Photographic deviations remain visible at the foot stance and at the cushion's exposed three-quarter edge. This asset is a review study.

To reproduce the measurements and paired renders from the repository root:

```sh
study=assets/asyra-office/models/lounge-furnishings/armchair-713-shell-seat-study.blend
review=apps/asyra-office/scripts/review-armchair-removable-seat.py
probe=apps/asyra-office/scripts/review-armchair-surface.py
out=.yarn/armchair-713-review
mkdir -p "$out"
blender -b "$study" --python-exit-code 1 -P "$review" -- width
blender -b "$study" --python-exit-code 1 -P "$review" -- check-separation
blender -b "$study" --python-exit-code 1 -P "$probe" -- --finished --shoulders
blender -b "$study" --python-exit-code 1 -P "$probe" -- --finished --shoulders --half-step
blender -b "$study" --python-exit-code 1 -P "$review" -- sample "$out/samples.npz"
python3 "$review" check-seat "$out/samples.npz"
blender -b "$study" --python-exit-code 1 -P "$review" -- fingerprint "$out/cushion.sha"
blender -b "$study" --python-exit-code 1 -P "$review" -- render "$out/views" "$out/cushion.sha"
python3 "$review" revised-sheet "$out/views" "$out/comparison.jpg"
```

## Removable cushion and isolated shell

The [editable white model](../lounge-furnishings/armchair-removable-seat-study.blend) uses the loose cushion from the original whole-chair study as a comparison baseline. Cushion shape approval is still open. The cushion's control mesh, evaluated subdivision mesh, connectivity and world transform reproduce the source fingerprint `e8f2181148ea90b859f9676f166af5d7a818eca7c34c928c1c1914a6ece3c53e`.

The [five-view comparison](../lounge-furnishings/review/armchair-shell-seat-five-views.jpg) places the source photograph, bare shell with fixed photographic traces, and fitted assembly with the same traces side by side. Each render pair shares one camera, lens, crop and scale. Green follows the complete photographic silhouette. Blue follows part boundaries and magenta follows upholstery seams. The bare view omits cushion-owned internal lines. The photographic outer silhouette still includes the exposed cushion in the right view. The source photographs show the cushion fitted, so the bare bearing surface has no photographic target.

The assembled native mesh measures 778.4 mm wide, 695.1 mm deep and 699.1 mm high including the feet. Before this isolated shell edit, the fixed-seat assembly was 770.3 mm wide, 695.1 mm deep and 699.1 mm high. The revision adds 8.1 mm of measured width. The 65.4 mm difference from the nominal 713 mm remains open. The photo registration normalizes height and cannot certify physical scale.

The side lining and rear lining fit around the baseline cushion. The deck supports its underside. Each distance below is sampled between the evaluated meshes in their assembly position.

| Interface | Samples | Gap range (mm) |
| --- | ---: | ---: |
| Side | 128 | 0.71 to 4.59 |
| Rear | 90 | 1.53 to 3.14 |
| Deck | 150 | 0.09 to 0.42 |

At column 370 of the right view, the rising arm silhouette coincides with the fixed photographic edge. At row 400 overhead, the two outer arm edges differ from the trace by at most one pixel. These stations sample the silhouette at those positions. The fixed inner shoulder landmarks have a mean error of 6.45 px obliquely and 12.35 px overhead, compared with 10.89 px and 23.95 px in the preceding trace-fit study. The finished shell still has 1,349 of 1,734,363 windows above 4° at 3 mm pitch and 2,062 of 1,494,470 windows above 10° at 9 mm pitch. Repeating the sweep on a half-step grid found 1,348 violations at 3 mm and 1,981 at 9 mm. Most failures are near the low front rail and bearing surface. Above 350 mm, three windows exceed their limits on the original grid and two on the offset grid. The remaining deviations keep the shell study open.

The [visible cushion contours](../lounge-furnishings/review/armchair-baseline-cushion-contours.png) show the photograph in magenta, the projected visible cushion in cyan and coincident edge pixels in white. The measured distances use both directions in the registered 600 × 500 frame. Detail panels are enlarged after measurement. The right-side measure includes occlusion by the near arm. The back view has zero visible cushion pixels. The baseline cushion also fails the existing flat-front test with a 6.84 mm bow and a 9.23° rake.

| Visible cushion | Mean contour distance (px) | Area intersection over union |
| --- | ---: | ---: |
| Front | 3.30 | 93.2% |
| Right | 10.57 | 15.4% |
| Top | 8.25 | 91.2% |
| Three-Quarter | 8.88 | 77.2% |

To reproduce the comparison from the repository root:

```sh
study=assets/asyra-office/models/lounge-furnishings
review=apps/asyra-office/scripts/review-armchair-removable-seat.py
out=.yarn/armchair-shell-seat-review
mkdir -p "$out"
git cat-file blob 50b03c31fe89841f4938d5db18cd95e6c569a1ba > "$out/seat-source.blend"
blender -b "$out/seat-source.blend" --python-exit-code 1 -P "$review" -- fingerprint "$out/seat.sha"
blender -b "$study/armchair-removable-seat-study.blend" --python-exit-code 1 -P "$review" -- assembly
blender -b "$study/armchair-removable-seat-study.blend" --python-exit-code 1 -P "$review" -- render "$out" "$out/seat.sha"
python3 "$review" sheet "$out" "$out/five-views.jpg"
blender -b "$study/armchair-removable-seat-study.blend" --python-exit-code 1 -P "$review" -- sample "$out/samples.npz"
python3 "$review" seat-errors "$out/samples.npz" "$out/cushion-contours.png"
```

## Front upholstery detail study

The preceding [editable Blender study](../lounge-furnishings/armchair-front-upholstery-study.blend) contains the revised arm and back upholstery. The [five-view comparison](../lounge-furnishings/review/armchair-front-upholstery-five-views.jpg) pairs each approved photograph with a full-chair clay render. The [surface inspection bands](../lounge-furnishings/review/armchair-surface-probe.jpg) compare the previous and revised shell with identical camera-relative bands. The loose seat, four feet and five review cameras match the preceding study.

### Photographic edge overlays

Open the [five-view edge overlay](../lounge-furnishings/review/armchair-reference-edges.html) to fade the traces in and out, or use the [full-size comparison sheet](../lounge-furnishings/review/armchair-reference-edges.jpg). Green follows the full silhouette, including the feet. Blue follows visible part boundaries and pink follows visible upholstery seams. The trace ends at an occlusion or where the edge can no longer be distinguished in the photograph. Broad changes in lighting and velvet texture are excluded.

Each view uses the established whole-chair registration in a 600 × 500 frame. Both chairs are fitted uniformly to 480 pixels high and centered horizontally. The reference trace is drawn once on the registered photograph. The renderer composites that identical layer onto the corresponding white model at the same coordinates. Keep these photographic paths fixed when revising a model. Re-render all five cameras and compare the same edges again before accepting a change. This registration compares proportions and projected edge positions. Absolute dimensions and surface smoothness require separate measurements.

The [editable trace-fit study](../lounge-furnishings/armchair-traced-fit-study.blend) contains the revised continuous shell, loose crowned cushion, separate feet and native stitch guides. The [unmarked five-view sheet](../lounge-furnishings/review/armchair-traced-fit-five-views.jpg) pairs the photographs with the actual white model. The reference drawings retain their original coordinates.

#### Camera and stitch registration

The original saved oblique render touched the left frame edge. Resizing this clipped image displaced the stitches in the comparison. Both the previous and current measurements below use an uncropped render. The current raw 860 × 860 images have a minimum clear margin of 36 pixels across all five views. The current edge checker rejects a clipped image.

The front, back and overhead perspectives retain their preceding poses. The revised right camera is at an azimuth of 85.57° from the front and an elevation of 6.59°. The oblique camera uses 52.69° and 5.37°. Camera distances to the target are 2.87 m and 5.23 m respectively. The oblique field of view includes the entire chair before image registration.

The initial reconstruction used symmetric foot contacts and leg roots, the front arm roll and loose cushion boxing, followed by the side-panel traces. The upper dart junction was reserved for that estimate. In one calibration its two rays nearly intersected, but their intersection projected about 19 pixels outside the front silhouette and 28 pixels outside the rear silhouette. The final fit constrains the upper junction to lie on the actual upholstered panel, uses it in the camera fit, and measures the lower junction separately. A trial that brought both junctions closer by rotating the oblique camera to 46.47° increased the mean oblique outline error to 9.37 pixels with the entire chair in frame, compared with 5.34 pixels for the selected camera.

Open the [photographic stitch detail](../lounge-furnishings/review/armchair-stitch-registration.png) to see each saved 3D endpoint projected onto both photographs. The circles mark the source traces and the crosses mark the model. The teal line shows where any point on the corresponding right-camera ray could appear in the oblique image.

The [enlarged source traces](../lounge-furnishings/review/armchair-source-trace-detail.png) show two limits of the fixed targets. A sample on the overhead rear crown lies 1.93 pixels outside the photographic chair mask. A sample on the oblique shell above the feet lies 2.14 pixels outside. These source discrepancies are separate from the larger errors on the modeled inner shoulder.

| Dart endpoint | Prior right / oblique error (px) | Current right / oblique error (px) | Current mark-to-ray distance (px) |
| --- | ---: | ---: | ---: |
| Arm roll junction | 20.02 / 13.72 | 0.77 / 1.06 | 0.22 |
| Lower dart end | 12.87 / 11.29 | 7.95 / 8.68 | 16.05 |

#### Five-view geometry

At column 370 in the right view the photographic arm rise crosses row 69 and the model crosses row 69. Overhead, the outside arm edges at row 400 are at columns 33 and 565 in the photograph and 34 and 565 on the model.

| Registered silhouette | Prior mean (px) | Current mean (px) | Current 95th percentile (px) |
| --- | ---: | ---: | ---: |
| Front | 3.28 | 3.29 | 10.00 |
| Right | 4.70 | 5.26 | 16.30 |
| Back | 3.86 | 3.87 | 15.00 |
| Top | 2.23 | 2.89 | 6.71 |
| Three-quarter | 5.99 | 5.34 | 16.12 |

These distances cover the visible outer boundary in both directions in a 600 × 500 registered frame. The oblique and overhead inner-shoulder landmark errors are 10.89 and 23.95 pixels. The rear plan changes heading by at most 5.73° per 10 mm. The cushion crown's largest depression over 748 sampled chords is 0.18 mm. The three horizontal cushion nose sections and the overhead nose outline pass the continuous-turn check.

| Finished-cover probe | 3 mm above limit / sampled (peak) | 9 mm above limit / sampled (peak) |
| --- | ---: | ---: |
| Default | 0 / 1,802,665 (3.79°) | 0 / 1,550,620 (9.87°) |
| Half-step | 0 / 1,803,014 (3.99°) | 0 / 1,551,004 (9.46°) |

The whole-chair check stopped at “Front rail face spans 17.54 mm in depth”. The rear-cover detail check stopped at “Missing vertical rear cover section”. The study remains open.

```sh
model=assets/asyra-office/models/lounge-furnishings/armchair-traced-fit-study.blend
scripts=apps/asyra-office/scripts
out=.yarn/armchair-edge-review/traced-fit
mkdir -p "$out"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-whole.py" -- --render "$out/views"
python3 "$scripts/review-armchair-edge-overlay.py" "$out/views" "$out"
python3 "$scripts/check-armchair-edge-fit.py" "$out/views"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-trace-consistency.py" -- --cameras "$out/projections.json"
python3 "$scripts/review-armchair-trace-consistency.py" --source-detail "$out/source-trace-detail.png"
python3 "$scripts/review-armchair-trace-consistency.py" "$out/projections.json" "$out/views" "$out/stitch-registration.png"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-surface.py" -- --finished
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-surface.py" -- --finished --half-step
```

### Preceding front upholstery study measurements

The earlier cage had short, tightly spaced edges next to long edges. Smooth shading and the silhouette checks left abrupt changes of surface direction between measured sections. The revised shell uses a remeshed continuous surface. The arm rolls and back panel were faired over neighbouring surface sections and the existing stitching paths were projected back onto the fabric. The [previous arm and back close-ups](../lounge-furnishings/review/armchair-back-and-arm-details.jpg) record the preceding study.

The moving probe samples eight horizontal directions, eight elevated directions, both arm interiors and the top. Each projection uses four sweep directions. Four consecutive surface contacts compare the change between two signed, arc-length-normalized turns. The grid has a 3 mm pitch. The wider test uses every third contact. Diagonal sweeps have a longer physical step by a factor of √2. Silhouette breaks, grazing rays, the loose seat and the central front rail do not count. The bare-shell run includes the fabric under the stitch paths. On the finished cover the test excludes a 20 mm band around those paths. Separate photographic checks cover the actual stitches.

The table gives **windows above the limit / valid windows** and the maximum change. Windows overlap, so a count is not a count of distinct surface defects. Shifting the sampling grid by 1.5 mm checks the intervals between the first set of traces.

| Surface | 3 mm grid step, 4° limit | 9 mm grid step, 10° limit |
| --- | ---: | ---: |
| Preceding foam | 59,357 / 1,950,377 (92.60°) | 54,760 / 1,721,242 (86.45°) |
| Revised foam | 1,362 / 1,904,071 (14.03°) | 2,826 / 1,702,667 (36.38°) |
| Revised foam, half-step offset | 1,360 / 1,904,127 (12.95°) | 2,881 / 1,703,285 (36.75°) |
| Finished cover away from seams | 0 / 1,620,176 (3.55°) | 0 / 1,399,157 (9.84°) |
| Finished cover, half-step offset | 0 / 1,620,775 (3.82°) | 0 / 1,400,202 (8.95°) |

To reproduce the measurements and comparison renders from the worktree root:

```sh
model=assets/asyra-office/models/lounge-furnishings/armchair-front-upholstery-study.blend
scripts=apps/asyra-office/scripts
out=.yarn/armchair-reconstruction/surface-review
mkdir -p "$out"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-surface.py"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-surface.py" -- --half-step
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-surface.py" -- --finished
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-surface.py" -- --finished --half-step
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-surface.py" -- --render-bands "$out/bands"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-front-upholstery.py" -- --sample "$out/details.npz"
python3 "$scripts/review-armchair-front-upholstery.py" --photos "$out/details.npz"
blender -b "$model" --python-exit-code 1 -P "$scripts/review-armchair-whole.py" -- --render "$out/views"
python3 "$scripts/review-armchair-whole.py" --sheet "$out/views" "$out/five-views.jpg"
```

The moving-probe gate remains open wherever a row has a nonzero count. Its limits are independent of the photographic landmark checks. Whole-chair review remains open. Both the preceding and revised models reach the same existing failure at the separate cushion's front section at 250 mm height. The Office room continues to use its production asset.

## White model study

### Shape preservation before another edit

The first white study is the preferred rollback baseline. The approved five
photographs remain the design target. For this recovery, restore the preceding
shape exactly and prove that the rejected shoulder revision fails the following
comparison first. The Office production asset is outside this change.

Compare the evaluated Blender surfaces using the five baseline cameras, at
their original scale and position. At 320 square samples per view, require:

- At least 98.5% whole-chair silhouette overlap in **every** view.
- At least 96% visible-mask overlap for the shell, seat and each clearly
  visible foot, individually. For a foot visible in fewer than 50 samples,
  allow at most two changed samples.
- In the shared visible area of the shell and seat, at most 2% of samples may
  differ in camera depth by more than 6 mm, separately for each part and view.
- Keep the existing twelve physical cushion-clearance checks.

These are engineering tolerances for detecting drift. For this exact rollback
also require identical sampled part IDs and millimetre depths, and compare the
recreated contact sheet with the one saved before the rejected edit. Candidate
builds must check the stored baseline before replacing the editable study.
For a later local change, specify its intended movement and its affected regions
in the five views before sculpting. Preserve the rest of each view against this
baseline; check the target feature separately against the photographs. A gain
in a single view cannot compensate for a regression elsewhere.


### Arm roll under magnification

The [editable arm study](../lounge-furnishings/armchair-roll-study.blend),
[five camera comparisons](../lounge-furnishings/review/armchair-roll-five-views.jpg)
and [arm detail crops](../lounge-furnishings/review/armchair-roll-microscope.jpg)
compare the reference photograph, preceding white model and revised white model.
The authoring changes affect the setback of the rounded terminal, the arm height
through the shoulder, the curved transition into the outside panel and the seat
nose where it meets the arm. Both models use the same cameras, material and lighting.

The previous test measured movement away from the rollback model. It could pass
with 278 visible right-view cushion samples even though the registered projected
seat had zero overlap with the traced seat. The photographic check registers
the entire chair at 480 pixels high with uniform scale, then measures the arm
without separately aligning it. Blender supplies visible part IDs and camera
depth at 320 square samples. Python reconstructs visible world positions to
distinguish the two arms. The average distance from each image trace to the
nearest corresponding model boundary is reported in registered image pixels.
Missing spans of the far arm contribute to that distance. For the side-panel
turn, the photographed line is compared to the first visible surface whose
absolute lateral normal component exceeds 0.93. That threshold indicates a
change in orientation; it does not recover fabric tension or an exact physical
edge from the photograph. Enlarging the images adds no source resolution.

| View | Near crown before / after (px) | Far crown before / after (px) | Outside panel proxy before / after (px) |
| --- | ---: | ---: | ---: |
| Right | 5.6 / 3.5 | 34.8 / 29.0 | 3.2 / 4.5 |
| Oblique | 20.5 / 17.3 | 27.6 / 20.7 | 20.7 / 14.1 |

Right and oblique seat-mask overlap with the photograph changed from 0.0% to
8.3% and from 64.6% to 72.5%, respectively. The twelve flank clearance samples
remain within 5 mm. Overall silhouette overlap for front, right, back, top and
oblique is 94.8%, 82.3%, 94.1%, 97.0% and 78.8%, respectively. The right far
arm emerges too late and the oblique terminal still turns too sharply. The
right outside-panel proxy also regressed by 1.3 px. This study is available
for inspection separately from the preceding study and the live room model.

Reproduce from the repository root with background Blender and system Python.
Use the existing five raw captures from the preceding white study, or recreate
them with the original white-study build before collecting its samples.

```sh
blender -b assets/asyra-office/models/lounge-furnishings/armchair-white-model.blend --python-exit-code 1 -P apps/asyra-office/scripts/check-armchair-white.py -- --samples .yarn/armchair-reconstruction/white-model/samples.npz
blender -b --python-exit-code 1 -P apps/asyra-office/scripts/study-armchair-white.py -- --photo-roll
python3 apps/asyra-office/scripts/study-armchair-white.py --photo-roll --sheet
blender -b assets/asyra-office/models/lounge-furnishings/armchair-roll-study.blend --python-exit-code 1 -P apps/asyra-office/scripts/study-armchair-white.py -- --photo-roll --verify
```

### Five-view arm revision

Use the same symmetric upholstery pattern for every camera. Advance the
upper return of the arm nose and ease the rise toward the back. Preserve
the seat-bearing lower arm, feet, camera rigs and cushion fit. Evaluate every
candidate from all five fixed cameras before selecting it. Compare silhouettes
against all five original photographs as well as the preferred model. The far
arm must start measurably earlier in both right and oblique projections, with
the near arm and visible cushion still checked. Measure the visible far-side
surface using world coordinates and camera depth; the outer chair outline
alone cannot distinguish the two arms.

The [current editable study](../lounge-furnishings/armchair-white-model.blend)
and [five photographic comparisons](../lounge-furnishings/review/armchair-white-model-five-views.jpg)
retain the original cameras. The revision brings the inner nose and crown
forward, rounds the outer cheek, and starts the rise into the back slightly
earlier. Sample the visible far arm over six 8 mm height bands from 354 to
402 mm. Require an average advance of at least one image column in each
affected view, no band retreat, and no retreat of the leading visible far-arm
column. All existing five-view shape and seat-fit limits also apply.

| Camera | Preferred silhouette vs photo | Revised silhouette vs photo |
| --- | ---: | ---: |
| Front | 94.36% | 94.40% |
| Right | 80.52% | 80.81% |
| Back | 94.82% | 94.76% |
| Top | 97.40% | 97.40% |
| Oblique | 77.25% | 77.36% |

Scores measure registered silhouette intersection over union. The preferred
column uses the stored ray mask; the revised column uses the rendered alpha
mask resampled to the same grid. Right far-arm advance by height is 0, 1, 2,
2, 4 and 4 samples. Oblique advance is 1, 1, 0, 1, 2 and 3. The first visible
oblique column is stationary. Right visible cushion area is 278 samples
(previously 288) and the twelve physical flank clearances remain 1.2–3.2 mm.
The revised oblique and right outlines still look narrow and the near-side
rise is steeper than the photo. This is a partial shape revision.

### Restored study and regression evidence

The restored first white study supplied the immutable baseline. Its 714 × 646 × 690 mm body includes a continuous
shell and a distinct cushion. At 290 mm above the floor, the twelve lateral
samples have 1.2–3.2 mm clearance. The right and oblique projections are still
narrower than the photographic target. Full reference matching remains open.

| Fixed camera | Photo width/height | Restored white model width/height |
| --- | ---: | ---: |
| Front | 1.025 | 1.015 |
| Right | 1.002 | 0.928 |
| Back | 0.982 | 0.988 |
| Top | 1.113 | 1.101 |
| Oblique | 1.109 | 1.004 |

The [fixed reference fixture](../lounge-furnishings/review/armchair-white-baseline.npz)
contains visible part IDs, axial depths in millimetres and the five camera ray
frames. It was sampled from an isolated rebuild of the saved pre-edit pattern
after its five-view sheet matched the archived JPEG byte for byte (SHA-256
`0c49472b904ef92e8cb8adde3714f137da949f8f5bafe4e0f32d92ccfc7d0523`).
Builds read the fixture. They do not regenerate it. The rejected revision gave
86.5% right silhouette overlap and 79.0% oblique visible-cushion overlap with
the preferred shape. Both failed before the authoring pattern was restored.

The shape check runs before saving a candidate Blender study. To verify a saved
restored baseline directly, run from the repository root:

```sh
blender -b assets/asyra-office/models/lounge-furnishings/armchair-white-model.blend --python-exit-code 1 -P apps/asyra-office/scripts/study-armchair-white.py -- --verify --exact
```

Omit `--exact` to verify the current revision and its far-arm curves. The contact-sheet command also
checks each rendered alpha silhouette before writing the JPEG. Measurements
against the original photographs remain separate from baseline preservation.

### Right-view failure isolated by replay

The first combined shoulder fit already hid the entire visible cushion in the
locked RIGHT camera. The arm pattern is mirrored. Reducing its upper nose
setback coefficient from 62 mm to about 4.5 mm moved both arm fronts, even
though the fitting target concerned the far arm. The row-180 silhouette scan
used the first occupied pixel; it did not identify which arm occluded the
cushion. The fitting surrogate also held the seat fixed while the actual build
recut it to the changed shell.

In an isolated Blender replay at 320 square samples, the preferred seat occupied
288 samples. Applying the nose change alone **with the preferred cushion held
fixed** reduced that to zero. Applying only the resulting recut cushion inside
the preferred shell retained 275 samples. Right whole-outline overlap with the
preferred study was 89.16% at the first combined edit and 86.46% at the rejected
result. These reproduce the final recorded failure. See the [right-view
replay](../lounge-furnishings/review/armchair-right-shape-diagnosis.png).
For a later arm edit, check near-arm occlusion, visible cushion and the arm-to-back
curve in RIGHT at the first geometry change before proceeding to another view.
Identify the actual visible surfaces when measuring the far arm.

## Photo landmark review

The [five photo and Office pairs](../lounge-furnishings/review/armchair-photo-pairs.jpg)
show the rebuilt chair with its rounded cushion boxing, padded apron and
short inner returns. The [registered panel measurements](../lounge-furnishings/review/armchair-visible-panels.json)
test the portion of the seat that the shell actually leaves visible. The panel
traces, rendered mesh and fixed cameras share one floor and height registration.
The translated diagnostic is separate from the reported overlap.
The back view has no visible seat.

| Fixed view | Complete silhouette overlap | Visible cushion overlap |
| --- | ---: | ---: |
| Front | 96.3% | 90.1% |
| Right | 90.2% | 68.5% |
| Back | 93.8% | Hidden |
| Top | 92.2% | 90.9% |
| Three-quarter | 86.7% | 90.2% |

The five approved photographs govern the proportions and all five camera poses
match the preceding review. Reference C was consulted visually for the arm nose
and cushion contact only. The Blender master uses the project's own geometry and
cloth. The cushion front bows forward at its centre, then returns into the arms
at both cheeks. Its narrow boxing stitch follows the turned edge. The inner and
outer halves of each padded arm turn around the cheek at different depths.
The [front and oblique details](../lounge-furnishings/review/armchair-front-contact.jpg)
show the same arm and seat crops from each column. A mesh cross-section
regression checks the turn on both sides.

Visible cushion overlap in three-quarter rose from 88.4% to 90.2%. It fell
from 70.2% to 68.5% in the right view. In that view the far arm emerges too far
back. In front, the lower seat edge lifts in the centre more than in the photo.
In plan, the arm ends turn inward more sharply and the width-to-depth ratio is
1.025 versus 1.113 in the photo, 7.9% below the target. In the oblique view the
seat face looks more angular. The mean colour difference across the five view
medians is 3.47 CIE76. The front left roll measures 18.1 L* lighter than its
panel against 10.0 L* in the photo. Both the overhead aspect and the left roll
contrast are outside tolerance. The image-based seat checks also find a wider
front opening in plan (287 mm half-width versus 260–261 mm), a maximum 10.1 mm
difference at the toe gap, and an earlier seat-to-back contact (0.248 versus
0.272 of depth). The front cushion crown reaches 0.409 versus 0.428 of image
height. The two right-view foot silhouettes resolve at both review heights.
Visual acceptance remains open.

The exported bounds are 713.0 × 693.4 × 690.0 mm, including the feet. The
19,960 triangles fit the 20,000-triangle budget. The following sections record
earlier review passes.

### Earlier landmark pass

The [before-and-after comparison](../lounge-furnishings/review/armchair-panel-fit-five-views.png) uses four columns: approved source, previous Office, current Office and current Office with the source silhouette in cyan. The overlay uses one scale for both axes and registers the floor. The five directions stay fixed. The right camera's vertical field of view changed from 4 to 16 degrees to check foreground and distant foot overlap against the photograph.

The rear inside lining sits farther back under the cushion. Each sewn inner corner follows a traced line on the padded tub, from the seat contact to the roll. Its compressed pile and indentation taper before reaching the outside panel. An independent curved dart runs down the outside cover towards the heel. The rounded front arm ends follow a fuller cross-section, beside a lower, bowed seat crown. The four splayed feet share a stained wood surface with a polished finish.

After the hardware Office material capture, run `review-armchair-comparison.py --app-contact-sheet --photo-landmarks --check-proportions --check-seat-opening --check-seat-toes --check-panel-fit --check-supports`. Pass `--compare-photo-sheet` with the saved previous sheet for the four-column evidence. Run `review-armchair-color.py --check` on those same captures. The comparison preserves the residual side and oblique silhouette differences.

| Measured feature | Photograph | Current Office |
| --- | ---: | ---: |
| Centre of the seat-to-back contact, fraction from rear in TOP | 0.272 | 0.264 |
| Front cushion crown, fraction from top in FRONT | 0.428 | 0.418 |
| Foot silhouettes at 85% and 87.5% height in RIGHT | 2, 2 | 2, 2 |
| Contrast across left and right inner tucks, red-channel levels | 30.0, 31.8 | 30.5, 39.0 |
| Front roll to boxing lightness, left and right L* | 10.0, 10.0 | 8.7, 10.2 |

At the approved width the front corner opening difference is 2.9 mm. The
remaining silhouette aspect errors are -1.2%, -4.9%, -0.2%, -4.5% and -5.6%
for front, right, back, top and oblique respectively. The right and oblique
chair still read narrow. The inner back-to-arm joins appear straighter in
the oblique render and the rear outline is squarer in TOP.

## Previous five-view fit

[Reference, previous Office export, current Office export and contour overlay](../lounge-furnishings/review/armchair-proportions-five-views.png).
[Front and oblique arm details](../lounge-furnishings/review/armchair-proportions-detail.png).

| Camera | Reference width / height | Previous Office | Current Office |
| --- | ---: | ---: | ---: |
| Front | 1.025 | 1.039 | 1.039 |
| Right | 1.002 | 0.902 | 0.961 |
| Back | 0.982 | 1.023 | 1.021 |
| Top | 1.113 | 1.138 | 1.067 |
| Oblique | 1.109 | 0.986 | 1.024 |

All renders use the same five poses. The oblique camera is 60 degrees from the
front and 10 degrees above horizontal. Depth improves the side and oblique
projections at the cost of a narrower top silhouette. The top opening is also
sampled at six depths to check that the arm pads do not crowd the seat.

The continuous shell has a raised terminal crown, narrower shoulders and a
tucked lower rear skirt. The thicker cushion meets the inner pads. The foot
centres follow the depth fit while their cross sections stay round. Distinct
pile responses on the boxed sides and curved noses follow the shell surface.

[Five views before and after, with the reference outline](../lounge-furnishings/review/armchair-proportions-five-views.png).
[Matched front and oblique arm details](../lounge-furnishings/review/armchair-proportions-detail.png).

In the front view the terminal clears the shoulder and the seat has a visible
contact line. The side retains a steeper rise near the back. The rear lower
corners are still broader than the photograph. In plan the opening tapers
towards the lumbar pad. The oblique view shows more of the side panel, although
the back still reads taller than the source at equal width.

The median visible cloth colour differences (CIE76, front through oblique)
are 5.57, 2.60, 6.68, 3.30 and 3.25. The front rolls are 11.1 and 11.5 L*
lighter than their respective panels; the photograph measures 10.0 on both.
The outside back still appears darker under Office lighting. Use
`--app-contact-sheet --check-proportions --check-seat-opening` with
`review-armchair-comparison.py` after the hardware captures. Run
`review-armchair-color.py --check` on those same captures.

## Multi-view upholstery construction

A single subdivision cage follows each half-elliptical nose through the arm
and around the reclining back. Each station has separate inner and outer rim
and foot positions. The narrowing rear rim and fuller lower rear panel cover
the splayed foot contacts in plan. The independent cushion has a gently bowed
front edge, crown and shallow boxing seam.

Blender joins the seat support into the shell on a 2 mm voxel grid. After
smoothing, the outer panel line turns down the arm nose toward the foot. A
diagonal rear dart and the inner back-panel joins are shallow deformations of
the upholstered surface. The burnt-orange cover uses Blender-baked nap and local upholstery contact
in both the authoring file and the app. The export contains six parts and 19,576 triangles
within the 20,000-triangle budget.

The front/back width envelopes at Z=500/600/650 mm are respectively
550–640 / 490–580 / 450–540 mm. Inner wrap at X=±200 mm exceeds 25 mm. The
topmost 2 mm of the crown spans less than 65 mm in depth, rejecting a flat roof.
These additional constraints address failures hidden by the former side-only
review; all existing topology, contact and silhouette gates still apply.

The SIDE image is elevated: both far and near arm crowns are visible. Its upper
contour must not be directly mapped onto physical arm height. At source columns
575/630/685/740/795/850, the paired far/near rows are 165/212, 159/204, 146/196,
106/172, 51/108 and 29/65. Their mean provides an approximate centre-plane rise;
the formal check retains 25 mm uncertainty for projection and raster tracing.
FRONT and THREE-QUARTER independently show a low front arm beside the cushion:
front/middle crowns remain 25–75 mm above the cushion apex. The rejected model
exceeded that relationship; its far-contour-only side test was the incorrect
oracle, not an appearance requirement to preserve.

The rear arm must ease into the crown in one continuous arc. A source-space
regression samples the exported upper profile every 10 mm from Y=160 to
240 mm and rejects a second upward shoulder above a 2 mm second-difference
allowance. Live side-view review exposed that shoulder after the first low-arm
revision; refining the rear arm control removes it at the authoring owner.

Reference-elevation front, side and oblique Blender renders complement true
orthographic views. Their cameras approximate the photographed view rather than
claiming calibrated camera recovery. Historical comparisons retain their original camera labels.

Actual exported arm cross-sections must be narrower than 50 mm at 3 mm below
the crown and wider than 60 mm at 20 mm below it. The rejected slab measured
about 77 mm at the first station. The crown height at the front section follows
the low-arm source relationship rather than the superseded far-view height. Rear-section tests also reject a protruding
base ledge. Existing checks retain back wrap, outer convexity, closed surfaces,
normal/UV validity, foot contact and independent instance/material behavior.

`apps/asyra-office/scripts/review-armchair-sections.py` renders clay and colour
front/right/back/top/three-quarter views from the completed `.blend`, plus a
perspective front comparison and a projection-aware side landmark diagram. The
side diagram separates near/far image crowns from the approximate centre-plane
profile rather than overlaying unprojected height on the far crown. The permanent
`review-armchair-comparison.py` composes the approved source, rejected baseline
and current result into `../lounge-furnishings/review/armchair-multiview-comparison.png`.
Its JSON records bounding-box-normalized silhouette diagnostics for the four
principal views. These discard physical size and do not measure interior shape.
The three-quarter image is visual-only because its perspective is not calibrated;
no misleading silhouette score is emitted for it. Metrics never certify likeness.
The real app's six-view microscope and room overview use the same exported asset.
After the maintained E2E run, `--app-contact-sheet` adds
`../lounge-furnishings/review/armchair-app-six-views.png` from those app captures.

The method incorporates the multi-view silhouette and cross-section guidance in
<a href="https://github.com/colinurbs/claude-modeling-skills/tree/main/skills/reference-modeling" target="_blank" rel="noopener noreferrer">reference-modeling</a>
and the runtime inspection guidance in
<a href="https://github.com/colinurbs/claude-modeling-skills/tree/main/skills/game-asset-modeling" target="_blank" rel="noopener noreferrer">game-asset-modeling</a>.
These instructions were adapted to the existing background Blender and Asyra
asset pipeline. No external helper code, dependency or alternative engine was
installed. The authored mesh, source-space regressions and actual app review
remain the authority.

## Delivery comparison

[Five views - source, Blender and Office](../lounge-furnishings/review/armchair-delivery-five-views.png)
uses the same exported asset as the room. Read each row across. The current app oblique preset and the corresponding Blender comparison use the same direction.

| View | Inspection |
| --- | --- |
| Front | The cushion sits between low rolled ends. Darkening at both arm contacts and under the front lip separates the seat from its support. |
| Right | The outer panel returns down each nose. The seat projects 12.6 mm ahead of the shell. Between 170 and 560 mm above the floor the rear contour recedes about 66 mm, matching the approximately 43 px displacement on the 419 px source body. |
| Back | The tapered back has a fine seam below the crown. The revised nap remains visible across the rear panel. Its exact sheen depends on the lighting. |
| Top | Both rear foot rims are covered. The inner panel joins meet the curved back and the cushion bows slightly ahead of the two arms. |
| Three-quarter | The arm rises into the back without a second shoulder. The side dart and the front return are shallow relief within the shell. The side of the cushion darkens into the arm. The revised view exposes more of the outer panel. The reference has a broader chair silhouette and a more rounded arm nose. |

[Five views - reference, previous app fabric and revised app fabric](../lounge-furnishings/review/armchair-nap-comparison.png)
preserves the owner's 85% geometry baseline. The mesh positions, indices,
normals and UVs match that delivery exactly. Both app columns use the same
preset cameras. The right and back views isolate the nap; front, top and
oblique show the contact shadow around the cushion.

The shell and cushion each have a 512-square UV bake. Blender samples
object-space pile and fine fibre noise, short-range ambient occlusion (65 mm)
and distance to the opposing piece of upholstery (32 mm falloff). The distance
term handles tucked edges where surfaces intersect. The stronger of the two
local shading effects is used. The baked neutral tint and tangent normals
follow the UVs through camera changes. Room lighting still shades the object.
The two immutable Asyra surfaces are prepared once per loaded asset module.

### Arm terminal and chair width at the corrected camera

[Five views with a common camera for both exports](../lounge-furnishings/review/armchair-roll-five-views.png).
[Front and oblique arm details at a common chair-height scale](../lounge-furnishings/review/armchair-roll-detail.png).
The outer panel, its stitched return and the crown sweep backward together.
At the nose centreline the leading face recedes about 38 mm between heights
of 180 and 380 mm. The rim turns across the arm and around its leading end.
The inner pad depths follow the visible seat opening. The front cut width of
the cushion increases from 579 to 592 mm; the rear cut tapers into the back.

The Blender shell is 713 mm wide. At 15%, 25% and 40% of the depth from the
rear, the measured shell spans 81.6%, 87.0% and 90.8% of the maximum width.
The corresponding top-photo widths are 81.6%, 86.7% and 91.0%. The seat opens
towards the front on both sides. To check the visible contact line, run
`review-armchair-comparison.py --app-contact-sheet --check-seat-opening`
after the hardware armchair review. It traces the dark contact trough at six
matched depths and compares the two sides using the approved width as scale.

| View | Reference width / height | Office width / height | Observation |
| --- | ---: | ---: | --- |
| Front | 1.025 | 1.039 | The opening between the roll ends is clear. The photo separates the terminal more strongly from the rising arm. |
| Right | 1.002 | 0.902 | The panel return rises along a curve. The reference still reads deeper at the same displayed height. |
| Back | 0.982 | 1.023 | The shoulders taper into the crown. The lower body looks slightly wider than the photograph. |
| Top | 1.113 | 1.138 | Both inner pads narrow the opening progressively towards the lumbar corners. |
| Oblique | 1.109 | 0.986 | At 60 degrees azimuth and 10 degrees elevation the terminal turns back towards the arm. The full reference silhouette still reads wider. |

Ratios use the bounding box of the visible chair including feet. The pixel mask
requires red to exceed green by 12 and blue by 23, in both the source and the
raw app capture. Top uses the plan-view width and depth. These are projected
image proportions; the lenses of the source views are unknown.

### Oblique inspection camera

[Same chair in the original and corrected Office views](../lounge-furnishings/review/armchair-oblique-camera-comparison.png).
In the fifth reference crop (origin 620, 510 on the sheet), the left front,
right front and right rear ground contacts lie near (101,442), (313,508) and
(602,457). The horizontal spans across the front and along the side are
212 and 289 pixels. The front edge descends 66 pixels towards the near foot.
Fitting these spans to the model's ground contacts under a weak-perspective
camera gives approximately 60 degrees from the front towards the right and
10 degrees above horizontal. This is a working estimate of the photograph.
The chair review opens at this angle. Returning from a cardinal view or
resizing the viewport uses the same pose. Blender reads the same two angles.
The wider silhouette and rounder arm tip in the reference remain visible.

### Shape review after the colour pass

[Five-view comparison with the source outline](../lounge-furnishings/review/armchair-shape-comparison.png).
The middle two columns show the previous and revised exports. The first four
Office cameras match. The fifth row labels the historical and corrected camera angles. The last column registers the source outline in cyan on a clay
render using one uniform scale, horizontal centring and a shared floor line.
For the elevated views the Blender cameras approximate the photographed views.
The oblique comparison looks further along the side, inferred from the three
visible foot contacts. The chair placement is common to both camera reviews.

| Depth from rear | Source width / maximum width | Revised shell width / maximum width |
| --- | ---: | ---: |
| 15% | 81.6% | 80.4% |
| 25% | 86.7% | 86.2% |
| 40% | 91.0% | 90.4% |

The side and lower shell stations follow the top outline. At 105 mm behind
the centre of the asset the seat is 83.2% of its width at 230 mm forward.
Its sewn cross-sections form a rounded front band and crown above a tucked
hem. The lumbar surface rolls towards the sitter and its seams follow the
inner corners. Both rear feet sit within the narrowed upholstery footprint.
The UVs and baked contact shading follow the revised surface. Fabric dye and
finish settings are those of the previous colour pass.

The plan and the inner seat taper are closer to the photograph. At a common
width the side and oblique overlays still show a taller back; the front roll
and the photographic seat edge remain more pronounced in the reference.
That earlier candidate used the original 610 mm pattern depth. Appearance acceptance
remains open.

### Earlier colour and rolled-arm review

[Reference, previous app and corrected app in five views](../lounge-furnishings/review/armchair-colour-comparison.png).
Separate shell and cushion swatches compensate for their different orientations
in the fixed Office lighting. Shell roughness is 0.80 and the cushion retains
0.93. The flat shell uses 0.84 of the crest's linear diffuse reflectance. The
transition follows distance from the actual roll at each depth, with the sewn rim
depth as its falloff scale. This acts on pile tone before contact darkening. The
cushion's packed nap, contact and normal map is byte-identical to the previous
finish. Both parts retain their original geometry and UVs.

| Camera | Previous colour difference | Revised colour difference |
| --- | ---: | ---: |
| Front | 13.48 | 5.14 |
| Right | 9.94 | 3.65 |
| Back | 14.96 | 8.81 |
| Top | 18.19 | 4.69 |
| Three-quarter | 11.58 | 6.67 |

Values are CIE76 distances between median visible orange RGB samples in the
photograph and unmodified app screenshot, converted from assumed sRGB to D65
Lab. Each view has equal weight. This compares displayed appearance under
different lighting and projection; it does not measure physical fabric dye.
In the front view, crest-to-side lightness differences measure 8.6 and 9.9
L* on the two arms, against approximately 10 L* on each reference arm. The
right side is the closest colour match. The rear panel in the Office lighting
remains darker than the reference, and the oblique view is brighter.

Run `python3 apps/asyra-office/scripts/review-armchair-color.py --check`
after capturing the hardware chair microscope. The test checks mean and maximum
view differences and the two roll lightness contrasts. Inspect the contact
sheet separately for the distribution of the nap and the cushion shadow.

The same-room screenshot from the hardware review is written to
`apps/asyra-office/test-results/lounge-lounge-overview-and-unobstructed-upholstery/lounge-upholstery-detail.png`.
The reference does not establish exact camera intrinsics, upholstery reflectance
or hidden construction. The images above are the visual review record.

## Foot-contact correction from the approved side image

Reference geometry takes precedence over a conflicting earlier numeric recipe.
In the 1374 x 1145 approved sheet, the SIDE body spans approximately X=494..913
pixels; its ground-contact centres are X=521 (front) and X=842 (rear). Mapping
that 419 px span onto the 610 mm body depth with front Y=-305 mm gives
`Y=-305+(pixelX-494)*610/419`. Rounded to millimetres, the front feet now contact
at Y=-266 mm and the rear feet at Y=202 mm. Upper centres are Y=-225/161 mm,
preserving the observed outward rake of about 41 mm. The plan fit narrows the rear foot track by 38 mm per side. Ground heights
and foot widths are defined in pattern space. The finished depth fit moves these contacts to about -283 and +215 mm while keeping the feet round.

The old rear contact Y=254 mm left only about 29 mm between the rear foot rim
and the backrest envelope, contrary to the visible side view. The revised gap
is about 80 mm. Named-part regressions check that relationship. These are traced
image ratios with millimetre rounding, not a physical survey.

The full office image separately controls the placed instance's XYZ extents and
pose. Its visible front-left contact and uncertainty boxes for the two
plant-occluded foot tips are recorded in the app's
`scene/reference/interior-landmarks.json`; the fitted dimensions and projections
are retained in `interior-fit.json`. A matching whole-object bounding box alone
cannot determine chair orientation and must not override those contacts.

The near-front and rear-right tips are partly hidden by border plants in the
complete reference. Their visible dark endpoints are not precise ground contacts.
Preserve uncertainty boxes instead of treating inferred endpoints as measured
exact pixels. The visible orange rear silhouette reaches X=815 at rows 478..485;
the former X=818 bound included background.

The existing `construction.test.ts` shell-only assertion is superseded by the
approved widened silhouette and current continuous-shell topology and the reference regression in
`furniture-reference.test.ts`. Five-view live-app review and close inspection are
still required; numeric defaults and width approval do not certify visual fidelity.

## Current production route

The complete armchair is authored in background Blender, including its curved
arms, back, seat, base and flat-ended splayed feet. The partial-panel Blender
plus procedural-component route is removed. The app loads completed geometry
only. See the [lounge contract](../lounge-furnishings/README.md).

### Whole-chair white study

[Editable Blender model](../lounge-furnishings/armchair-whole-study.blend) |
[Five-view photographic comparison](../lounge-furnishings/review/armchair-whole-five-views.jpg) |
[Cushion comparison at higher magnification](../lounge-furnishings/review/armchair-cushion-contact.jpg)

The single subdivided shell carries both arms, the back and the seat deck.
The rounded arm ends continue down to the front rail. The cushion cheeks
follow the inside arm surfaces and the front rail supports the cushion nose.
The cushion and four tapered feet are separately editable. The saved study
measures 743 × 735 × 685 mm across its evaluated surfaces. These are the
dimensions of the photographic study. The live asset retains its own dimensions.

The right and three-quarter cameras were estimated by reflecting the near
crown into the far crown using the half-width visible from above. The right
camera uses 85.43° yaw, 6.11° elevation and 16.73° field of view. The
three-quarter camera uses 54.74°, 7.36° and 3.14°. These are estimates from
the photographs. Both preceding camera poses are also present in the Blender
file. The front, rear and overhead cameras retain the preceding poses.

| Photograph | Whole-chair silhouette IoU | Exposed cushion IoU |
| --- | ---: | ---: |
| Front | 96.2% | 89.3% |
| Right | 94.1% | 60.4% |
| Rear | 93.6% | — |
| Overhead | 90.9% | 94.6% |
| Three-quarter | 92.8% | 93.2% |

IoU divides the overlapping area of two masks by their union. Each image uses
one translation and a single uniform scale for the entire chair. The cushion
uses that same registration, including where the arm occludes it. On the right
the exposed cushion is a narrow strip. The comparison measures its position
and width together. The mean near/far crown distances are 5.3/5.0 pixels on the
right and 8.2/5.0 pixels in three-quarter at a registered chair height of 480
pixels. The lower side-panel shading cue measures 2.8 and 16.9 pixels
respectively using the existing surface-normal estimator.

The following camera calibration comparison predates the cushion revision.

| Camera comparison | Preceding right / three-quarter outline | New right / three-quarter outline |
| --- | ---: | ---: |
| Preceding camera poses | 82.3% / 78.8% | 88.0% / 89.2% |
| Photo-calibrated poses | 83.6% / 83.7% | 93.8% / 93.3% |

Both rows compare the two meshes using identical cameras within the row.
The saved six meshes have closed control surfaces and smooth shading. All
four feet meet the floor. At a height of 290 mm, 64 side-clearance measurements
over 385 mm of cushion depth range from 1.29 to 2.22 mm.

The arm roll continues from the base of one front arm, around the upper back
and down the opposite arm. Two curved side darts meet that roll and descend
toward the lower side returns. Each inside shoulder has a separate join from
the crest to the cushion. Three editable Blender curve objects drive local
compression of the subdivided shell and the fine groove in the clay material.
The front boxing has a slight rake and a short rounded return into the crown.
In 13 vertical sections across 460 mm of width, between 249 and 322 mm above
the floor, the maximum departure from the chord is 0.87 mm. The previous
boxing bowed 6.84 mm in the same sections. A fine, closed pressed seam
follows the upper edge of the boxing into the cushion sides. The lower return bears on
the independent seat deck.

On the side panel the original surface turned back outward below the arm
seam, producing a second highlight even with seam compression disabled.
The revised control surface flows into the arm roll. At 13 depth stations
on each side, the largest reverse turn between adjacent 4.3 mm intervals
in the band 10–57 mm below the seam fell from 6.84° to 1.74°.

Measured against vertical in the front photograph, the left and right edges
of the backrest tilt by 18.10° and 16.10°. The symmetric white study measures
17.12° on each side, previously 21.36°. These estimates fit the silhouette
from row 40 to 150 at a registered chair height of 480 pixels. The crest and
outer rear contour turn by at most 11.19° and 4.22° per 10 mm respectively.
The inner lining at 500 mm height turns by at most 19.40° per 10 mm.
The exposed cushion in the right view has 60.4% mask overlap, compared with
63.1% before reshaping the boxing.

[Front boxing, arm panel and backrest detail comparison](../lounge-furnishings/review/armchair-upholstery-profiles.jpg)

The photographic seam check registers the whole chair, then measures the
mean distance from hand-traced stitch landmarks to the corresponding
projected guide. With chair height set to 480 pixels, the rear cross seam
measures 5.7 pixels. The right outer roll and dart measure 8.2 and 7.8 pixels.
In the oblique view they measure 9.1 and 9.9 pixels. The inner join has the
largest residual, 21.0 pixels overhead and 24.1 pixels obliquely. The turn
of the inner shoulder and the placement of that join remain visibly different
from the photographs. Mask overlap alone does not measure this discrepancy.

[Photographic seam landmarks](../lounge-furnishings/review/armchair-seam-traces.json) |
[Earlier seam revision in five views](../lounge-furnishings/review/armchair-tailoring-five-views.jpg) |
[Previous backrest comparison](../lounge-furnishings/review/armchair-backrest-five-views.jpg)

The earlier cushion had a shallow reversal at the center rear and abrupt turns
at the back corners. The revised cushion and inside back lining follow the same
rounded rear contour. Ninety radial clearance measurements at 290 and 310 mm
height now range from 1.55 to 3.49 mm. The preceding maximum was 13.53 mm.
Across the central 305 columns of the overhead photograph, the mean vertical
error of the rear edge is 0.97 pixels and the 95th percentile is 6 pixels.

The removable cushion has a continuous convex crown that turns into its front
face. To check for a trough, take three vertical rays along each of 748 short
lines across the top and compare the middle height with the chord between the
endpoints. The preceding study dipped as much as 3.53 mm below the chord.
The revised crown stays on or above each sampled chord to 0.01 mm precision.

The removable cushion turns continuously across its front width. For each
of three horizontal sections and the overhead outline, the geometry check
samples the leading edge every 20 mm across 560 mm. It measures the change
in tangent direction between neighboring intervals. On the overhead outline,
the preceding cushion ranged from −1.63° to +6.08° and the revised cushion
ranges from +0.58° to +3.81°. The rounded nose sits above the straight rail.

[Overhead details, oblique views and measured front contours](../lounge-furnishings/review/armchair-cushion-front-curve.jpg)

The frame has a straight front cross rail between the rounded arm ends. The
removable cushion has its own curved nose. The rail face varies in depth by
0.24 mm across 165 samples over a width of 560 mm. Including the rounded
upper and lower edges, the foremost point varies by 1.52 mm across that span.
The previous rail face varied by 40.99 mm. In the revised study the cushion
projects 16.35 mm at the center and sits 16.08 mm behind the rail at its outer
sample. These are model measurements. The original photographs establish the
visual relationship. In the right photograph, the exposed cushion reaches
farther down the front of the arm than in the white study.

The cushion bears on the deck inward of its rounded lower return. Measurement
begins behind both leading edges at each lateral station. Signed clearance at
150 bearing samples ranges from +0.02 to +0.28 mm. At 17 width stations the
underside rises 4.55–5.53 mm between 24 mm and 4 mm behind the cushion face.
The four feet and five review cameras retain their preceding geometry or poses.

[Frame revision with the preceding cushion removed and refitted](../lounge-furnishings/review/armchair-front-rail.jpg)

From the worktree root, the following commands recheck the saved file against
the reviewed surface depths, part masks and camera poses, then render the same
five views for inspection.

```sh
model=assets/asyra-office/models/lounge-furnishings
review=apps/asyra-office/scripts/review-armchair-whole.py
captures=.yarn/armchair-reconstruction/whole-review
blender -b "$model/armchair-whole-study.blend" --python-exit-code 1 -P "$review" -- --verify "$model/review/armchair-whole-baseline.npz"
python3 "$review" --photos "$model/review/armchair-whole-baseline.npz"
blender -b "$model/armchair-whole-study.blend" --python-exit-code 1 -P "$review" -- --render "$captures"
python3 "$review" --sheet "$captures" "$captures/five-views.jpg" "$captures/cushion-contact.jpg"
```
