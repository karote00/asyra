# Asyra Relief

This [experiment](../README.md) measures how six rendering contexts share
simulation data and browser resources. The host distributes each frame to
active views. An application can share one Core across multiple features.

Run a flood rescue or wildfire response exercise in a local browser. All terrain, aircraft, reports, weather, clock readings and camera imagery are simulated. Use fictional notes only. Never use this exercise for dispatch, navigation or assessing real conditions.

## Local run

Use the repository's pinned Yarn and Node 24. From the repository root, prepare a clean checkout once.

```sh
yarn install --immutable
yarn workspace @asyra/asyra-relief build:dependencies
```

For development, run `yarn workspace @asyra/asyra-relief dev`. For a production preview, run these two commands instead.

```sh
yarn workspace @asyra/asyra-relief build
yarn workspace @asyra/asyra-relief preview
```

Use one server on `127.0.0.1:5196` at a time. Open the page in a WebGL 2 browser with hardware acceleration. The two HTML entries must share an HTTP origin. After the app loads, the simulation uses no map tiles, sensors, external services or account.

| URL | Initial view |
| --- | --- |
| `http://127.0.0.1:5196/` | Flood rescue with map, aerial view and timeline |
| `http://127.0.0.1:5196/?lang=zh-TW&layout=wall` | Flood rescue with six views and rainfall |
| `http://127.0.0.1:5196/?lang=zh-TW&layout=wall&exercise=fire` | Wildfire response with six views and air temperature |

The language control switches between English and Traditional Chinese without reloading. Selecting a different exercise loads a fresh scenario and keeps the language and initial layout from the URL.

## Try a handoff exercise

1. Open the wildfire wall. Compare the same helicopter at two times. The left camera starts 30 seconds behind the right. Pause playback and watch the live camera continue.
2. Return to live. Open the missing hikers report, then replay its timestamp. Check the report against the map and the timeline marker. Scrub backward past the event to see the report disappear. Resume at 2x or 4x to catch the moving live edge.
3. Select an aircraft from the map, fleet or camera tiles. Hold the main image or change its angle. The other aircraft continue moving during playback. Expand the aerial panel for a closer look.
4. Drag the map or zoom with the wheel. The layer menu controls the map perimeter, flight paths and weather. The aerial scene retains the scenario even when the map annotation is hidden. With weather enabled, opening a report shows the simulated station in its map cell at the current playback time. Select **Peak** to pause at the sampled time and locate the station with the highest value.
5. Use **New report** and pan to position the pin. Add a fictional observation, record a note and mark it reviewed. Undo and redo affect committed log changes. Playback, map gestures and view changes leave the edit history alone.
6. Export the exercise log as JSON before closing the tab. The export includes the entire exercise, even events beyond the playhead. Report and response times are seconds since 09:00:00. Coordinates use the fictional 1000 by 750 map with 10 meters per unit. Review status represents the current desk record across replay.

Each exercise keeps committed local reports and responses in a versioned `sessionStorage` record per tab. Reloading restores those entries and creates a new undo history. Unsaved edits do not survive a page change. If the browser denies storage, a warning asks the operator to export. Invalid records are preserved and block loading in that tab.

## Runtime ownership

- The map owns the exercise clock and an Asyra Core instance. Each of the five monitor documents loads its own Core, Preset and renderer. Same-origin frames isolate module registries and share typed data through the host. They can still contend for the browser main thread and GPU.
- All six runtimes initialize before the desk becomes interactive. This reserves additional WebGL contexts and memory up front. Hidden views receive no continuous submissions. The single-camera layout has three active surfaces. The wall runs a map, timeline, selected aircraft, two additional aircraft and a separate live comparison.
- Core frame completion drives the next projection. Preset input and feature sessions own map gestures and scrubbing. Retained overlay layers draw the scale and paths only when invalidated. The spatial preset and its Three engine render an app-defined landscape. Cameras receive pose changes through `submitCamera`.
- The app owns the synthetic terrain, flight model, log schema and weather. It builds one heightfield and one set of landscape data per exercise. Each GPU context owns its render resources. The clock shares one pose per aircraft per sampled time. Only a replaying comparison evaluates a second time for the selected aircraft.
- Weather computes 128 by 96 readings at 10 ticks per simulated second. Its reusable raster and summary share a sample. React subscribes to individual Core UI properties. A hidden scene component stores the log through Core transactions with atomic undo and redo.

## Verification

From the repository root with a current production build and installed Chrome, run the focused commands below. Stop the development server first so Playwright measures the production bundle.

```sh
yarn workspace @asyra/asyra-relief lint
yarn workspace @asyra/asyra-relief test:local
yarn workspace @asyra/asyra-relief test:e2e
yarn workspace @asyra/asyra-relief test:performance
```

The header shows the slowest active Core completion rate over a roughly two-second window. Open the chart for each view's rate and p95 and maximum gaps in milliseconds. A held camera and paused exercise intentionally stop requesting new images. A separate live view can continue. A completion is an application render event. It does not prove physical display presentation or a hard real-time deadline.

The performance run uses 1440 by 900 and 1920 by 1080 CSS pixels at scale 1, a single Chrome worker and both scenarios. Each case writes raw counts, durations and gap statistics to its own `completed-frames.json` under the main checkout's `tmp/relief-console/e2e-performance` directory. It opens all cameras, live comparison and weather. After the capture and a partial window, ten consecutive windows measure at least 20 seconds per case. The paced test checks the nearest integer refresh count for 60 Hz over the entire span. At 1440 by 900 the uncapped run disables the Chrome frame limiter and GPU vsync and requires at least 60 completions per second in every window on every view. Uncapped results describe throughput only. Startup and interaction tests separately record frame gaps around changes. The camera timing cases measure 40 changes via Playwright locators and another 40 via pointer coordinates. A same-origin HTML document served by the test runner swaps button text without loading any app code. Its measurements help distinguish general browser delays. All runs retain the actual callback arrival gaps even when the browser supplies a regular animation timestamp. Device, drivers, refresh rate, browser throttling and competing work can all affect results.
