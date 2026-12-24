# Asyra BIM - Model Studio

An editable perspective modeler built on Asyra Core and the official 3D Preset.
Create columns, beams, slabs, pierced walls and round piers; select in the viewport
or member browser, edit dimensions/pose/colour, cancel a draft, duplicate, delete,
and replay one action with Undo/Redo. Completed actions save automatically to this browser and restore on refresh;
you can also download/open a versioned JSON document. Local `.env` is never saved
to Git. No cloud account or external model assets are required.

Taipei 101 and Danjiang Bridge are editable procedural exterior reconstructions.
Their documented overall dimensions and estimated profiles are distinguished in
Navigation help and the [modeling contract](../../docs/ai/apps/asyra-bim/specs/modeling.md).
They are not as-built engineering models. Orthographic drawings, general CAD
Booleans, hosted relationship editing and IFC remain later roadmap work.

## Rendering

BIM selects `spatial: { backend: 'webgpu', batchMeshes: true }` through the
official 3D Preset. Use a WebGPU-capable browser on localhost or HTTPS. Native
startup failure is explicit; there is no silent WebGL fallback. Other Preset
consumers retain their default backend. Backend selection is not saved in files.
The App still uses canonical detail changes, per-member selection and history;
only affected instance slots upload. Idle scenes do not submit GPU frames.
Thin-line aliasing research remains separate from this backend integration.

## Run

Use the repository's declared Node/Yarn versions and installed lockfile. If the
App `.env` is missing, create it from `.env.example`; preserve an existing file.
`APP_URL` is the single server and browser-verification origin.

```sh
yarn turbo run build:preset build:collaboration --filter=@asyra/preset --filter=@asyra/collaboration
yarn workspace @asyra/asyra-bim dev
```

Open the `APP_URL` shown by Vite. The example uses port 5186. Top tools contain
compact icon actions and two demo buttons. Scene rows support search and keyboard
navigation. At widths below 1024 px, Scene/Model/Properties tabs preserve a full
unobstructed panel; the desktop layout shows all three. There is no bottom status
bar. Errors remain visible; ordinary command feedback disappears automatically.

Option/Alt-left drag orbits and Option/Alt-Shift-left drag pans on a touchpad.
Middle drag and Shift-middle drag provide the same mouse gestures. Scroll to
pan horizontally or vertically. To zoom at the cursor, hold Ctrl or Command
while scrolling, or pinch on a trackpad that sends Ctrl + wheel.
The default Select tool uses left drag for box selection. Shift/Mod adds to selection.
Space-left drag temporarily pans. V/H/O select the pointer/pan/orbit tool. F frames selection;
Home or Mod+1 frames the model. 1/3/7/0 select front/right/top/perspective camera
directions, all still perspective projection. Mod+Z/Mod+Shift+Z and Ctrl+Y replay
history; Mod+D duplicates, Delete removes, Escape clears selection, and ? opens
help. Keyboard commands preserve editing and IME inside controls. Mod means
Command on Mac or Control on Windows. Each camera action uses the registered
Feature and public Asyra Preset camera helper, with no document writes.

Enter or blur applies one valid field in one transaction; Escape discards its
unfinished draft. Fill uses the shared Design System ColorPicker with a color plane, hue, opacity
and HEX/RGB/HSL formats. A continuous drag is one Undo action. Duplicate
and delete use Mod+D and Delete, without redundant property-panel buttons.
Every committed edit, Undo or Redo appends one ordered document increment
to IndexedDB. A new file, import or explicit save writes a checkpoint.
Reopen validates the checkpoint and complete tail before replacing the live
model. Failed writes block further acknowledgements until a successful save.
When another tab advances the same document, this tab cannot append or
replace its checkpoint. Export any unsaved edits before reopening the saved
model. Reopen loads the latest stored revision and resumes automatic saving.
Loading a demo replaces the current members in one undoable action.

## Shared documents

Set `VITE_COLLABORATION_WS_URL` to the reference socket URL and open
`/?fileId=example` in two windows. Configure the socket's `APP_URL` to match
the browser origin. The service uses the key `bim-example`. The socket
session owns saving and offline recovery for this file. If local retention
fails, keep the tab open and retry saving when storage becomes available.
The editor reopens once recovery data is durable. Opening a local
file leaves the shared session. Embedded hosts retain their storage choice.
The public reference server has no authentication. See the
[document service guide](../../docs/public/build/collaboration.md).

## Verification

```sh
yarn workspace @asyra/asyra-bim build:asyra-bim
yarn workspace @asyra/asyra-bim lint
yarn workspace @asyra/asyra-bim test:local
node apps/asyra-bim/scripts/verify-geometry.mjs
yarn workspace @asyra/asyra-bim verify:app
yarn workspace @asyra/asyra-bim verify:framework
```

`verify:app` runs App unit tests. Use `verify:catalog` or `verify:creation` for
focused source checks. `verify:framework` runs the framework integration cases.
Each command runs only its own group.

Start the live App at `APP_URL` before running `test:e2e:catalog`,
`test:e2e:creation-performance` or `test:e2e:all-modeling` explicitly. The
last command includes hardware cases and requires the native graphics setup.
It excludes manual experiments and recordings. Inspect visual evidence separately.
Verifier reports are under the main repository's `tmp/bim-implementation/`.
Direct Playwright runs use this App's ignored `test-results/`. Reviewed regression
baselines are permanent files in `e2e/snapshots/`. Native integration checks use Chrome with `MODEL_HARDWARE_RENDER=1`, viewport
1440 x 960, DPR 1, and actual render resolution 2. The legacy software-WebGL
evidence below predates backend admission and is not native performance proof. Do not
update baselines to conceal a failed geometry or rendering contract.

## Ownership

- `domain/` validates semantic input; `init/schema.ts` registers through Core.
- `common-apis/` prepares input before one canonical transaction. Registered
  Features in `init/runtime.ts` expose the supported actions and flush current
  publications before a following command.
- `geometry/` produces immutable solids with explicit error/resource limits and
  retains the public spatial admission receipt. Pose/camera edits reuse geometry.
- `derived-state/` reads affected Core IDs, retains stable member rows and uses
  the public property-owner index. It is never an editable document.
- `persistence/` admits the whole saved graph and geometry before Core load;
  ordered automatic writes acknowledge only the captured revision.
- `ui/` holds only incomplete field drafts; selection is a registered channel,
  status/readiness/save feedback are Core UI properties, and old/new rows alone
  update on selection. Teardown releases App observers and awaits Core reset.

The model uses finite double-precision metres. Round shapes use chord-error
control, lofts use a conservative interpolation bound, and the renderer retains
its antialiasing and resolution cap. Admission allows up to 50,000 members, 2,000,000 triangles and
40,000,000 serialized characters. Exceeding any budget rejects the input.
The performance proof uses a 1000-member normal-command workload, affected-ID and
coordinate-read counts, and zero geometry work on camera updates. It is not a
claim about untested hardware or arbitrarily large projects.

Editor selection uses the Core channel across Scene Tree and canvas. Meta/Ctrl
click toggles, Shift tree click extends the visible range, V then drag selects
intersecting projected bounds (including occluded members), and Mod+A selects all.
Shift canvas click toggles while Shift-left drag adds a selection box. Blue bounds identify selection;
amber bounds identify hover. F frames the whole selection. Duplicate/Delete apply
to the selection in one undoable transaction. Multi-selection exposes bulk actions
without editing an arbitrary member's properties. These transient interactions do
not trigger autosave. Permanent selection tests include a 1000-member feedback
latency budget in local Chrome software WebGL, not a cross-device FPS guarantee.

Open **multi-101** next to Taipei 101 for five independently editable towers
with 45,625 members. The browser test in `e2e/multi-101.spec.ts` exercises
40,000 individual members with 5,625 stationary peers and, separately,
the five complete tower groups. It checks the preview, a single history
entry, Undo, Redo and reopening the saved model. Browser documents use IndexedDB
for every size. The App acknowledges a save after the transaction commits.
Embedded documents use their configured storage slot. A missing slot starts
empty. The browser adapter does not import files from local storage.

The standard capacity browser test covers 10,000 members, automatic persistence,
reopening, and actual draw/upload counts during camera frames. The default browser
uses SwiftShader. Run `MODEL_HARDWARE_RENDER=1 yarn workspace
@asyra/asyra-bim test:e2e e2e/capacity.spec.ts` to use the browser's default graphics
backend; inspect the attached renderer string before interpreting GPU timings.
This opt-in does not itself guarantee hardware acceleration.

The toolbar separates **geometry** and **BIM components**. **B** selects Box and
**C** selects Cylinder: click for defaults or drag with the existing fixed-anchor,
nonuniform three-axis resize. Pointer down creates a 0.1 metre envelope; release
commits one Undo and returns to Select, while Escape rolls back.

Column, Beam, Slab, Wall and Pier icons open parameter dialogs. **Mod+B** opens
Beam, whose endpoints and rectangle/I-section/circular-tube section define the
result. Drafts do not change the model; confirmation creates one selected
component with one Undo entry and ordinary autosave. Invalid drafts remain visible.
Slabs currently use rectangular footprints and walls use straight segments.
See the [semantic creation acceptance contract](../../docs/ai/apps/asyra-bim/specs/semantic-creation.md)
for verification and the pending building/bridge expansion.

The upper-right view cube follows the camera. Drag it to orbit, click a face or
axis to orient the view, or focus it and use arrow keys; Home restores the
perspective direction. Front/back/left/right/top/bottom remain perspective
cameras. These controls preserve the target and distance without saving model
changes.

For the native integration slice, run only the relevant cases:

```sh
MODEL_HARDWARE_RENDER=1 MODEL_NAV_TRACE=1 yarn workspace @asyra/asyra-bim test:e2e e2e/native-driver.spec.ts e2e/instance-editing.spec.ts e2e/landmark-navigation.spec.ts e2e/landmark-edit-performance.spec.ts --output=../../tmp/bim-render-integration/app
```

In a linked worktree, replace the output argument with the absolute main
repository `tmp/bim-render-integration/app` path. Native queue instrumentation
checks actual submissions and matrix ranges; compositor traces check navigation
presentation. The complete 9125-member Taipei and 6921-member bridge workloads
target 60 Hz at 1824 by 1750 backing pixels. This is a controlled hardware result,
not a guarantee for every device or a claim that raster-quality work is complete.

The Task 36 integration uses the standard Render Scene Tree and Framework drag
sessions. Position, rotation, scale, geometry, Fill and role each have an
independent runtime property owner. Editing one field snapshots/projects only
that owner and sends only that changed field to Render and dependent UI. Resize
updates position/scale, preserving its grabbed corner. Positive scale reuses
the source mesh; reflection or required curve precision changes prepare shape. Name, visibility, lock and hierarchy remain Scene Tree-owned.
New files use version 8 with explicit scale and unchanged element/property IDs.
Versions 1-7 migrate only at load; affine translation/rotation/scale becomes TRS
where representable, while fixed sheared geometry retains its original shape.
Render, bounds and picking share the same shape and native scale.
Focused regressions cover every owner, no-ops, invalid atomic batches, mixed
edits, selection, sparse instance edits, Undo/Redo, creation, duplication,
deletion and reopening, including both full landmarks.

The 211-member gate remains open: after all owner isolation, the latest
complete-App run completed 120 model and compositor frames in 2,533.2 ms
(47.4 FPS), with zero geometry rebuilds or in-drag document captures and exactly
25,320 affected-member reads. The prior one-member control completed 120 in
2,000 ms. Inputs are browser
tasks outside the Render RAF batch; an earlier RAF-injected harness coalesced even
the one-member control into 60 frames and was unsuitable for frame-rate claims.
Do not generalize single-member results to large selections or describe all
performance gates as passed. Thin-feature raster quality remains a separate task.
