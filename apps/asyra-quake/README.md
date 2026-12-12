# Asyra Quake

A local earthquake exercise for a fictional district. A household can review a sample assessment, plan a meeting and see what changes when a fault interrupts a street or an exit closes. The district console follows the same building through an outage and delayed satellite passes.

**Practice only.** No address lookup, structural certification, route guidance, government filing, real camera, dispatch or satellite connection is provided. The app does not infer safety from a building's age, its simulated displacement, or checklist completion. The official resources in the household view open in a separate tab only on request.

## Run locally

Use Node 24, the pinned Yarn release, hardware acceleration and a WebGL 2 browser. From the worktree root, prepare the existing workspace dependencies.

```sh
yarn install --immutable
yarn workspace @asyra/asyra-quake build:dependencies
```

Run one server at a time. For development use `yarn workspace @asyra/asyra-quake dev`. For production preview use the following commands.

```sh
yarn workspace @asyra/asyra-quake build
yarn workspace @asyra/asyra-quake preview
```

Both HTML entries must share the same origin. The UI defaults to Traditional Chinese. Set `lang=en` in the query string for English.

| Address | Entry |
| --- | --- |
| `http://127.0.0.1:5208/?mode=home` | Household preparation, paused at T−00:15 |
| `http://127.0.0.1:5208/` | District exercise, playing at T+00:29 |

## Try a household handoff

1. Pick building A. Compare the fictional file with the original and retrofit response peaks. Try B or C to see how the questions for the local authority change. The file remains independent of the scenario switch.
2. In the family drill choose the east meeting point. Compare the three time slices. For A the east route is available before the rupture and disconnected afterwards. Change the floor or click a room to inspect the selected exit.
3. Mark documents and arrangements, undo an edit, then download the text exercise card with the three route checks, questions and official resources. Each building has its own checklist. The current tab's session storage preserves these choices across reloads. The undo history ends on reload. Storage errors keep the original record intact.
4. Start the drill. During shaking, the movement indicator pauses. Jump to the first image, select B, and switch between original and retrofit. Inspect the building, stairs, roads and response together.
5. Drag the 3D view to orbit, use the wheel or zoom buttons, drag the section to sample the exaggerated elevation change, and drag the time or response chart to seek. Playback loops from +165 to −15 seconds.
6. Drag the orbital comparison divider. Inspect acquisition and delivery times in the history. Toggle the terminal to compare two whole exercise histories with and without backup connectivity.

## What the exercise models

- Fixed building records illustrate the difference between missing documentation, a request for further assessment, retrofit planning and an outstanding inspection. There is no resident identity or real inspection data.
- The synthetic waveform drives two linear unit-mass oscillators per building at 100 Hz. Semi-implicit integration uses relative acceleration `−a_ground − 2ζωv − ω²x`. The illustrative variant changes the assumed period to 82% of the baseline and damping from 6% to 23%. The chart reports relative displacement in millimeters. Visual movement and height changes are exaggerated.
- Damage, partial collapse, debris, ground offsets and closures are authored scenario states. They are independent of the response calculation and satellite feed. The 3D view shows the exercise state even when the ground feed is lost.
- The outdoor graph has 35 intersections. Each exit is checked against the room, floor and damage state. The planner compares connected paths with a preference for the nearer side of the room. Displayed lengths cover the outdoor portion only. No building code, site inspection, capacity, travel time or crowd model is applied.
- Ground imagery stops at +5 seconds. The backup relay carries surviving local sensor samples from +12 seconds with two seconds of model latency. It is unavailable during [43, 63) and [81, 101) seconds. The queue shows unsent samples. The next open interval catches up to the modeled delay.
- Orbit captures at +18, +58, +100 and +145 seconds arrive at +26, +67, +108 and +153 seconds. Only delivered scenes replace the archive. A working relay does not restore the failed camera. The orbital texture is generated locally from the same fictional district.

## Asyra ownership

The host runs one Core with the spatial preset layer and a ThreeEngine driver extension. Six same-origin frames each own a separate Core and Pixi overlay stack for orbital comparison, floor, cross-section, response, relay and timeline. The separate JavaScript realms isolate the singleton service graphs. They still share browser resources and the main thread.

The spatial frame-complete subscription drives one monotonic clock. The model passes the same time sample to active views. Household mode updates only four visible views. Static layers invalidate on relevant state changes, with a separate motion layer per panel. Core features and input combinations own gestures. Core UI properties and subscriptions update the controls. An Asyra property component and transactions own household edits, undo and redo.

The district reuses prepared terrain elevations, fixed building batches, response arrays and the current route for each terrain phase. Moving landmark walls and roofs use ordinary transforms, independent of the static instance buffers. The extension updates their world matrices on changes because the spatial engine controls world updates for its registered objects.

## Focused checks

Run from the workspace root. Build before the browser tests. Leave port 5208 free for the Playwright preview server or run the matching production preview there.

```sh
yarn workspace @asyra/asyra-quake lint
yarn workspace @asyra/asyra-quake test:local
yarn workspace @asyra/asyra-quake build
yarn workspace @asyra/asyra-quake test:e2e
yarn workspace @asyra/asyra-quake test:performance
```

The top-right meter shows the slowest active Core in the latest window. Click it for per-view rates and gaps. The Chrome tests use device scale 1. They record ten consecutive windows of at least two seconds after warm-up. Normal pacing checks the completed frame count against the nearest 60 Hz count at 1440 × 900 and 1920 × 1080. The uncapped runs check every window for at least 60 completions per second and reject long stalls. Interactive playback also changes buildings, floor, meeting point and retrofit state at 4×. These counts measure Core completions. Actual display presentation depends on the browser, GPU, refresh rate and competing work.

The main checkout's `tmp/quake-console/` contains test evidence. Each performance project writes raw windows and long-animation-frame observations to `e2e-performance/`. For diagnosis only, prefix the performance command with `QUAKE_PROFILE=1` to sample CPU stacks for the longest recorded stall. Sampling can affect timings.
