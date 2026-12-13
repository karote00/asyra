# Asyra Office

A procedural office and neighborhood preview following the approved Office image
and the [product plan](../../docs/ai/apps/asyra-office/plans/office-rebuild-plan.md).
The furnished preview combines procedural assets and Blender-authored lounge
seating. The [current priority](../../docs/ai/apps/asyra-office/plans/office-rebuild-plan.md#current-priority---direct-human-intervention)
is direct supervision of real agent work. New furniture is paused. The current
preview uses synthetic activity and cannot control external jobs.

## Reference-first development

The persistent [app instructions](AGENTS.md) and the product plan's source
authority apply to every Office task. The approved reference controls all visible
assets and composition, subject to later explicit owner corrections. Do not
simplify or substitute visible objects for convenience or performance. Correct
conflicting numeric specifications; tests alone are not visual acceptance.

## Run

Use the repository's declared Node 24 and Yarn 4.3.1:

```sh
yarn install --immutable
yarn turbo run build:preset --filter @asyra/preset
yarn start:asyra-office
```

The workbench uses the URL in `.env` (default port 5194). Preserve an existing
`.env`; use `.env.example` only when one is absent.

The default route assembles the accepted single-floor structure and current
procedural room furnishings, pantry, planted sidewalks, street, outdoor seating,
canal and neighboring facades. The owner requested a partial merge checkpoint
for the shell, upper-left discussion room, lower-left work room and pantry;
see the [October checkpoint](../../docs/ai/apps/asyra-office/plans/office-rebuild-plan.md#merge-checkpoint---2026-10-29)
and [construction specifications](../../docs/ai/apps/asyra-office/implementation.md).
The expanded four rooms each gain 0.50 m depth. The temporary rear streetscape
is shifted 2.00 m. Current indoor content includes tables, shelves, posters,
calendar, plants, pantry appliances/containers and separate drink/sugar parts.
The lounge includes the sofa, pillows, orange armchair, table, rug, lamp and
six hanging frames. The separate white chair study remains a review asset.
The two discussion chairs, work chair, indoor people and animals remain deferred. The explicit
structure composition retains the unfurnished checkpoint. These are real meshes
through Core and the official Preset 3D profile, not projected reference artwork.

Places focus the camera. Agents and assigned tasks select a rear-follow view;
selecting a task opens no details. Tasks support status filtering, and search
locates named places, agents and tasks. Drag to orbit, use the camera controls to
zoom or restore Overview. WASD or arrow keys translate the camera on the ground
plane relative to its current heading. Hold to move continuously with a short
acceleration and release easing; Shift selects three times the speed. Diagonal
movement stays at the same speed. Losing focus stops movement immediately, and
no animation loop runs while idle. Search,
text editing, IME and browser modifier shortcuts retain their normal behavior.
The Street trees place opens a close inspection view. Narrow layouts expose both
panels through drawers.
The 3D scene's people, tasks, logs and laptop activity remain synthetic.
The work queue uses only the configured source. Office cannot start jobs or
change retry policies.

## Local work queue

Open `/` and select the bell in the header or under **Tasks**. Both bells open
**Needs attention** and show the same count at the upper right. A red badge
shows pending issues. A muted zero means no issues were found. A plus sign
means partial coverage. The badge disappears when the source is unavailable
or still loading. Monitoring continues while the panel is closed. Asset
review does not connect to the source.

The queue opens over the Office, including when 3D initialization fails.
Choose **Review** for details. Press Escape, click outside the active panel
or use its close button to return one level. Closing the queue keeps the
camera and demo filters in place. Live access requires the local Vite host.
The static build contains the UI only.

For a no-charge manual test, run the following in this checkout with the
existing Codex CLI (tested with 0.160.0). Leave `OFFICE_CODEX_PORT` unset.
The Office host starts an isolated app-server on the first queue read and
routes model requests to an offline loopback endpoint. The lab disables plugin
sync in its own process so a marketplace download cannot race with reset.
Your regular Codex settings stay unchanged.

```sh
yarn turbo run build:ai-agent-runtime --filter @asyra/ai-agent-runtime
OFFICE_LAB=1 OFFICE_ALLOW_INTERRUPT=1 yarn start:asyra-office
```

1. **Needs attention** shows one retry after three matching failures. **All runs**
   shows two running turns. Choose **Review** to see their IDs and error types.
2. Choose **Interrupt turn**, then **Cancel** or click the backdrop to leave
   without sending a request. Reopen the review and choose **Interrupt turn**
   and **Confirm interrupt**. Expect **Interruption verified**.
3. Reload, select the bell and inspect **History**. The other turn
   should still be running under **All runs**. **Needs attention** should now
   be empty.
4. Choose **Reset lab** to replace the two test jobs, clear lab history for
   all connected tabs and return to the original alert. **Refresh** only
   rereads the current state. Stop the lab host with Ctrl+C.

To exercise the protocol and keyboard journey separately, use an unused Office
port for the test host. Never pass lab options to a real source.

```sh
LAB_DIR="$(git worktree list --porcelain | head -1 | cut -c10-)/tmp/office-direct-control"
node apps/asyra-office/scripts/verify-control.mjs "$LAB_DIR"
APP_URL=http://127.0.0.1:52941 OFFICE_TEST_LAB_URL=http://127.0.0.1:52941 \
  OFFICE_LAB=1 OFFICE_ALLOW_INTERRUPT=1 yarn workspace @asyra/asyra-office \
  test:e2e e2e/operations.spec.ts --output="$LAB_DIR/e2e"
```

For real work use a dedicated trusted Codex app-server listening on
`ws://127.0.0.1:PORT` with a controller already running its work there.
Set only `OFFICE_CODEX_PORT` when starting Office for read-only inspection.
Add `OFFICE_ALLOW_INTERRUPT=1` only to authorize the local operator to stop
any eligible loaded turn on that server. Restart Office to change permissions.
Keep both services private on a single-user machine. A loopback port is not
account authentication. Desktop sessions on other servers are outside scope.
See [source coverage and history](../../docs/ai/apps/asyra-office/implementation.md#local-codex-delivery).

## Spatial runtime

The furnished scene and asset reviews use [one host](src/spatial/host.ts) per
Core lifetime. Only the interactive scene registers input. Preset handles
camera motion and frame admission. Office supplies the navigation policy,
authored content and review poses. Opening the work queue never reloads the
scene. See [runtime ownership](../../docs/ai/apps/asyra-office/implementation.md#spatial-runtime-ownership)
and [focused checks](../../docs/ai/apps/asyra-office/flow-inspector.md).

## Construction and review limits

`src/assets/` owns numeric geometry, named parts, local Z-up coordinates and
independently specified appearance. `src/scene/` owns placement and conversion to
renderer Y-up. A scene session constructs geometry once; camera navigation and
React panel filters do not rebuild it. Scene placements apply explicit scales.
The scene uses the calibrated 3,264-leaf recipe per tree with uniform
whole-tree scaling. Primary subtrees grow radially around the trunk; added primary/secondary counts,
attachment positions and lengths vary by seed (35..55 branches total). Leaf
groups cover branch interiors and ends rather than one tuft per spoke. Secondary
branches retain their actual parents. Six stable seeds produce different relative
branch shapes, with uniform sizes 0.68, 1.12, 0.82, 1.28, 0.95 and 0.73. These
variants are constructed once and share the same leaf prototype pair: 256 near
triangles and 32 distant triangles. Near curves use eight samples per authored cubic arc; the
half-millimetre outline regression checks the analytic shape. The public
renderer selects detail per instance using a declared 10 mm local error and
0.75 pixel threshold; instance scaling participates in the projected error.
This is not an all-assets LoD completion claim or a measured frame-rate guarantee.

The current preview is not an accepted production asset library. Complex garment
joins, hair/skin intersections, continuous wood unions, hidden furniture joinery,
full catalog surface recipes and final five-view asset fidelity remain unverified.
Character sitting is a static construction pose, not a rig or animation system.
Rejected cat/corgi meshes and their generator have been removed. Approved source
images and specifications remain for later Blender modeling, rigging and animation.
Permanent regression tests prohibit reintroducing the rejected placeholders. Potted plants use scoped stemmed, rosette, shrub, lanceolate, conifer and
owner-selected shelf-botanical recipes; street-leaf rim normals are isolated from both skins. The generic pot retains its 96-segment profile, bounded 0.8 mm rim rounding
and clipped soil cavity. Square and relief/cat vessels have separate numeric
recipes; do not apply the generic pot recipe to every scene plant.
Background shops are contextual procedural architecture. Basic lighting remains
separate from materials; no baked shadows, AO or cinematic filter stack is added.
The owner limited current comparison to implemented objects; optional full-scene
color grading is not an acceptance gate. Numeric and browser tests do not grant
visual acceptance or establish a 100% reconstruction of the reference.

`/?review=wall` retains the independently tested wall harness: five views, cap
magnification, replaceable appearance and a 64/32-triangle detail switch. Its
narrow perspective lens approximates orthographic views. `createWall` accepts
whole-unit local XYZ sizes and group/per-region appearance overrides.

Independent live reviews are available at `/?review=leaf`, `/?review=cluster`,
`/?review=bare-tree`, `/?review=tree` and `/?review=plant`. They consume the same
asset factories through Core, retain geometry across camera changes, and expose
front/back/side/top/three-quarter and close views. Foliage revision 4 distributes a fixed leaf budget over core and generated branch
locations, retaining filled subgroups, mixed sizes and camera-independent
orientations. Coverage regressions check crown interiors and individual clusters
from three axes. The owner accepted the pot and blade construction, then requested individual plant arrangements. Each plant now has 6..9 staggered leaves with seeded reach, width, rise, azimuth, roll and lateral curvature. Stable layout IDs select seeds; camera changes and reloads preserve each plant. Pot, soil, stem and materials remain unchanged.
Wood junctions still use separate sweeps rather than the required fused surface.
Full tree asset approval remains separate from this canopy-density correction.
Reference images remain intact.

## Validation

```sh
yarn workspace @asyra/asyra-office test:local
yarn workspace @asyra/asyra-office lint
yarn workspace @asyra/asyra-office build
for spec in apps/asyra-office/e2e/*.spec.ts; do
  yarn workspace @asyra/asyra-office test:e2e "e2e/${spec##*/}" || exit 1
done
yarn lint:naming
```

Run each spec as a group so the 150-second suite hang guard covers one
scenario group at a time. Individual cases have no elapsed-time limit.
Scene startup waits for the exact ready status, including after reload.

The E2E suite uses Chromium and the same `.env` URL as the live app. Set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE` only for an existing approved installation.
Screenshots under `test-results/` cover the overview, pantry/lounge close-ups,
mobile composition and wall views. Browser metadata records viewport and actual
WebGL context. Source-space tests cover wall topology, selected component bounds,
entrance joins, seating, eye surface projection, texture orientation, leaf detail,
rejected animal absence, keyboard input ownership and ground-plane movement,
construction work counts and session cleanup. The browser's existing software
renderer shadow policy may differ from hardware rendering; inspect the live tab
as well before claiming visual correctness. The production bundle currently
retains Vite's chunk-size warning; it has not been hidden or waived.


For hardware visual review, set `OFFICE_HARDWARE_REVIEW=1`. The shared Playwright
configuration then uses Chrome's normal graphics backend instead of forcing
SwiftShader, including camera and interior specs. Default CI keeps SwiftShader.
Use bounded spec groups within the existing 150-second suite guard; the flag
does not increase timeouts, workers or retries. The maintained
`e2e/render-workload.spec.ts` records the actual GPU identity and rejects a
software backend for hardware performance evidence.

Measure cold navigation separately with the same local hardware profile.

```sh
OFFICE_HARDWARE_REVIEW=1 yarn workspace @asyra/asyra-office test:e2e e2e/startup.spec.ts --repeat-each=3
```

Each run opens a fresh Chrome context at 1440 by 960 with DPR 1. The test records
first content paint, the first indexed draw, the actual WebGL renderer, the
in-page presentation mark (ready plus two frames) and elapsed navigation
time at the driver in `startup.json`. Use `startup.cpuprofile` to locate CPU
cost. Local targets are first content below 1.5 seconds and driver readiness
below 2 seconds. The test then checks navigation to the tea point without a
second scene download. Ordinary CI checks deterministic construction work
and equivalent output without a hardware timing threshold.

Start the development server or build and serve the production bundle before
measuring navigation. Vite prepares static scene data once during startup or
build. A development scene source edit triggers fresh preparation on the
next page request. The browser downloads a content-addressed asset (about
27 MB compressed, 116 MB decoded), inflates it in a worker and renders the
full scene using the 3D Preset. Keep the binary with the rest of the build.
Serve it as ordinary binary data without declaring its internal gzip stream
as HTTP content encoding. Budget for transfer time on remote connections.
