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

## Run

Use the repository's declared Node/Yarn versions and installed lockfile. If the
App `.env` is missing, create it from `.env.example`; preserve an existing file.
`APP_URL` is the single server and browser-verification origin.

```sh
yarn turbo run build:preset --filter=@asyra/preset
yarn workspace @asyra/asyra-bim dev
```

Open the `APP_URL` shown by Vite. The example uses port 5186. Top tools contain
compact icon actions and two demo buttons. Scene rows support search and keyboard
navigation. At widths below 1024 px, Scene/Model/Properties tabs preserve a full
unobstructed panel; the desktop layout shows all three. There is no bottom status
bar. Errors remain visible; ordinary command feedback disappears automatically.

Option/Alt-left drag orbits and Option/Alt-Shift-left drag pans on a touchpad.
Middle drag and Shift-middle drag provide the same mouse gestures; scrolling zooms. The default
Select tool uses left drag for box selection; Shift/Mod adds to selection.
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
Each completed edit, Undo/Redo or demo load captures a snapshot immediately and
writes in order, with no debounce or Save button. The top status dot reflects
acknowledged local saving. Failed writes retain the last good document and expose
an error with retry. Reopen explicitly restores the last successful local save.
Loading a demo replaces the current members in one undoable action.

## Verification

```sh
yarn workspace @asyra/asyra-bim build:asyra-bim
yarn workspace @asyra/asyra-bim lint
yarn workspace @asyra/asyra-bim test:local
node apps/asyra-bim/scripts/verify-geometry.mjs
node apps/asyra-bim/scripts/verify-app.mjs
```

Start the live App at `APP_URL` before browser verification. The App verifier runs
permanent unit, Render/Pixi/spatial and browser cases, fingerprints current source
and visual baselines, and publishes current automated Flow results. Manual image
review is a separate criterion; test success alone cannot accept it. Reports and
performance attachments are under the main repository's `tmp/bim-implementation/`;
browser captures are in this App's ignored `test-results/`. Reviewed regression
baselines are permanent files in `e2e/snapshots/`. Browser tests use Chrome with
software WebGL, viewport 1440 x 960, DPR 1, and actual render resolution 2. Do not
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
its antialiasing and resolution cap. Maximum admission is 10000 members and
2000000 triangles; these limits reject excessive input, not lower fidelity.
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

The declared-capacity browser test covers 10,000 members, automatic persistence,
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
