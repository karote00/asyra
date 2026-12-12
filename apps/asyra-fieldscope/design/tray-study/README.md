# Loaded tray experiment

Compare a 44 mm liner wall with an 80 mm candidate on the installed
320 by 340 mm footprint. This is an offline design experiment. FieldScope
still runs the single-layer stationary harvest.

## Run the comparison

From a checkout with the repository's locked dependencies, run the following
from the repository root.

```sh
node apps/asyra-fieldscope/design/tray-study/verify.mjs
```

The script reads the mounted greenhouse fixture through Vite. It uses
Rapier 0.12.0 from the existing Three.js type toolchain only in this study.
It checks the solver version and compares the results with the committed
clearance fixture. It never updates that fixture. A solver or geometry
change requires reviewing the measurements again.

Open the printed `tmp/fieldscope-tray-study/tray-review.html` in a WebGL
browser. The single file works offline. Select **Start frame**, then
**Play**. Switch between the corner, centre and offset releases. Drag
to orbit either tray, scroll to zoom and use the timeline to compare
the same instant. Gold identifies the incoming tomato.

## Read the evidence

The [experiment](simulate.mjs) settles three batches of 77 freely moving
fruit in each container. It uses the same seed for both containers and
restores each container's own settled state before each challenge. A
trial fails if any prior fruit escapes. Exit means a body centre crosses
the outer wall or falls below the liner. Each trial runs for 6.5 seconds
at 120 Hz. The replay samples at 24 Hz and quantizes only for display.

| Trial | 44 mm | 80 mm |
| --- | --- | --- |
| Existing load with a longitudinal pulse | Retained | Retained |
| Corner challenge with and without the pulse | Added fruit exits at 0.40 s | Retained |
| Centre release with the pulse | Retained | Retained, mounted opening obstructed |
| Offset release at Z -120 mm with the pulse | Retained | Retained, stationary arm path clear |

The corner lies outside the commanded goal set. It deliberately tests an
escape mechanism. The two other releases separate containment from access.
The [verifier](verify.mjs) reconstructs outward-rounded obstacle bounds from
all samples of the 80 mm offset trial and the last second of the released
fruit. It compares those bounds and the final pose with
[loaded-tray.json](../../src/engine/__tests__/loaded-tray.json).

Run the independent mounted sweep from the repository root.

```sh
yarn workspace @asyra/asyra-fieldscope exec vitest run src/engine/__tests__/harvest-tray-clearance.test.ts
```

The [sweep](../../src/engine/__tests__/harvest-tray-clearance.test.ts)
must reject the centre opening and admit the offset transfer, opening and
withdrawal against the measured obstacle bounds. The replay does not
animate the robot. The study uses indexed skin hulls, assumed friction and
restitution, and a prescribed acceleration pulse. It excludes stems, calyces,
bruising, full gait, ground impacts and mounting forces. The 231-fruit
challenge establishes no operating capacity or automatic exchange threshold.
See the [open zone review](../../../../docs/ai/apps/asyra-fieldscope/plans/moving-harvest/plan.md)
for the remaining work.
