# BIM operations

Mod means Command on macOS and Control on Windows. Shortcuts are inactive while
editing text fields. Completed document edits save automatically in this browser.

| Operation                                       | Input                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| Select                                          | V, then click a member                                                              |
| Move                                            | V, then left-drag a member; selected members move together                          |
| Box selection                                   | Left-drag empty space; Shift/Mod drag adds                                          |
| Toggle selection                                | Mod-click or Shift-click in canvas                                                  |
| Tree range                                      | Shift-click a scene-tree row                                                        |
| Select all                                      | Mod+A                                                                               |
| Cycle overlapping members                       | Hover, press Tab, then click the highlighted member                                 |
| Clear / cancel active drag                      | Escape                                                                              |
| Orbit freely                                    | Option/Alt+left-drag, middle-drag, or O then left-drag                              |
| Pan                                             | Option/Alt+Shift+left-drag, Space+left-drag, right-drag, or H then left-drag        |
| Zoom                                            | Touchpad scrolling or mouse wheel                                                   |
| Frame selection / entire model                  | F / Mod+1 or Home, or toolbar framing icons                                                  |
| Front / Right / Top / Perspective               | 1 / 3 / 7 / 0                                                                       |
| Orient camera                                   | Click a cube face or axis; drag the cube; arrow keys while focused                  |
| Box / Cylinder geometry | B / C, or the matching geometry icon; click for defaults or drag to resize |
| BIM components | Column, Beam, Slab, Wall and Pier icons open parameter dialogs |
| Beam parameters | Mod+B; enter endpoints and select rectangle, I-section or circular tube |
| Edit precise dimensions / position / appearance | Properties panel; automatic saving                                                  |
| Undo / Redo                                     | Mod+Z / Mod+Shift+Z; Control+Y also redoes                                          |
| Duplicate / Delete                              | Mod+D / Delete or Backspace                                                         |
| Load a demo                                     | Taipei 101 or Danjiang Bridge button; resets selection, history and camera          |
| File import / export / reopen                   | Top toolbar file, download and history icons                                        |
| Help                                            | ? or help icon                                                                      |

Both geometry tools use one session. Pointer down creates a 0.1 metre
object-axis envelope; releasing without dragging restores the tool's default
shape and size. Dragging resolves a 3D endpoint from the view plane and resizes independently
along the object's three axes. An unobservable depth axis retains its template
extent away from the camera; no fixed camera-normal sheet is generated. The starting
envelope corner stays fixed. There is no construction parameter panel. Effective
world X/Y/Z extents of resized members are editable in the ordinary inspector.
One release creates one Undo entry; Escape rolls the entire preview back.

BIM dialogs create nothing while editing. Confirm creates one component and one
Undo entry; Escape or Cancel leaves the document unchanged. Column uses base/top
elevations and a rectangular section; Beam uses endpoints and a section; Slab
currently supports rectangular footprints; Wall is a straight segment; Pier is
round with independently specified base/top radii. Coordinates do not depend on
the camera. Beam section depth points toward projected world-up; exactly vertical
beams use a deterministic section orientation. Sections and length remain editable
in the inspector after creation. No engineering-analysis certification is implied.

Scene Tree blank click clears selection. A blank-origin drag selects intersected
visible rows; Shift/Mod adds to the initial selection. Row-origin drag moves the
row or selected set: the upper/lower part of a row inserts before/after it, the
middle of a group inserts into that group, and blank space appends to the
workspace. These moves affect hierarchy only and support Undo and autosave.
Escape cancels a pending drag; native text selection is disabled in the list.

Movement uses a plane parallel to the initial camera view through the actual
picked surface point. The grabbed point follows the pointer without a world-axis
constraint or distance multiplier; selected members retain their relative offsets.
There is no axis gizmo or snapping constraint system yet. Escape, pointer
cancellation, blur and tool replacement cancel an incomplete operation without
an Undo entry. Completed edits save automatically; tool parameters alone do not
change the document or its history.

## Comparison with established BIM authoring tools

This App currently provides editable parametric solids, groups, geometry picking,
multiple selection, history and local document storage. Its two geometry tools
and five parameter-built components are a starting subset, not a complete architectural or civil BIM authoring suite.
Doors/windows as hosted families, curtain-wall grids and independent panels,
levels/grids, constrained snapping, quantity schedules, IFC exchange, MEP systems
and construction-document production are not currently implemented.

Taipei 101 and Danjiang Bridge are public-source exterior reconstructions, not
as-built engineering models. Tower glass is one envelope per tier; frames are
separate objects. Tab can reach actual geometry behind a frame, but cannot select
a nonexistent individually authored glass pane. Known dimensions and estimates
remain documented with the landmark sources.

Established tools also distinguish dragging selected elements from box selection
and provide ways to cycle overlapping objects. See
<a href="https://help.autodesk.com/cloudhelp/2024/ENU/Revit-Model/files/GUID-4CB0246D-D7E9-4CEA-BF4C-159269220B53.htm" target="_blank" rel="noopener noreferrer">Revit movement</a>,
<a href="https://help.autodesk.com/cloudhelp/2022/ENU/Revit-GetStarted/files/GUID-71F54593-506C-4068-89BC-3385D5576F02.htm" target="_blank" rel="noopener noreferrer">Revit selection</a>, and
<a href="https://help.graphisoft.com/AC/25/INT/_AC25_Help/040_ElementsVB/040_ElementsVB-2.htm" target="_blank" rel="noopener noreferrer">Archicad construction tools</a>.

Blender free Move follows the pointer and camera; SketchUp Move uses a picked
reference and geometry inference with optional axis locking. BIM direct dragging
uses the view-parallel grab-plane behavior; axis gizmos and inference snapping
remain separate, unimplemented features. See
<a href="https://docs.blender.org/manual/en/4.4/scene_layout/object/editing/transform/move.html" target="_blank" rel="noopener noreferrer">Blender Move</a> and
<a href="https://help.sketchup.com/en/sketchup/moving-entities-around" target="_blank" rel="noopener noreferrer">SketchUp Move</a>.

Application updates preserve saved documents. Click a landmark demo button to
load its latest authored geometry; reopening an older saved file keeps its
original geometry and edits. Document v5 separates editable semantic fields at load without changing member
identity, dimensions, appearance or position. Versions 1-4 remain supported at
the explicit migration boundary.

Navigation resolves visible depth at gesture start. Pan tracks the grabbed
surface in CSS pixels at every zoom level; wheel zoom preserves the world point
under the cursor. Orbit keeps the viewing direction while rebasing its pivot
to visible depth. Empty space uses the current camera target depth. Camera
operations do not modify document geometry or create Undo entries.

The compact orientation cube uses T/R/F/B/L/D for top/right/front/back/left/down;
its accessible controls retain full face names.

## Document loading and whole-model Fit

Whole-model Fit (toolbar, Home or Mod+1) resets to the default perspective angle,
world-up and framing, including zoom and pan. File import, saved-model reopen,
startup restoration and demo loading use this same operation after admitted data
loads. Camera state is transient and is not stored in model files. Selection
Focus (F) preserves the current inspection angle while framing selected members.

Group rows select their descendant members without expanding or collapsing.
Only the separate disclosure icon toggles expansion with the pointer; it neither
selects nor starts hierarchy dragging. Left/Right retain keyboard disclosure,
and Enter/Space select the focused row. Modifier row selection retains the
existing toggle behavior.


Select a group to edit it as one target. Its X, Y and Z show the center of
its world bounds. Editing one axis translates the contents by a common offset
in one Undo step. The panel omits member-only fields for groups. A direct row
click selects that row. Shift selects a visible range and Mod-click toggles.
A partial selection highlights its ancestor groups. Completing a sibling set
selects the group alone, recursively. Its children receive a lighter highlight
and remain outside the selection. Dragging resolves the affected geometry
separately, so no child is moved twice.
Use Mod+G to group same-parent elements, Mod+Shift+G to ungroup, Mod+D to duplicate
selected subtrees and Delete/Backspace to remove them. F2 renames a tree row.
Visibility and lock controls affect descendants. Canvas marquee excludes hidden
and locked members; tree rows remain available to inspect and unlock them.

Multi-selection exposes compatible properties with Mixed values. Enter or blur
commits one field for the whole selection; Escape cancels the draft. Rotation uses
XYZ degrees; structured profile/opening values have individual numeric fields.
Unchanged formatted values preserve full saved precision. Undo during an incomplete
creation rolls back its preview before applying history.

During a move, the canvas and position fields follow the pointer. Coordinates
that differ across the selection still show Mixed. Releasing the pointer applies
the final displacement as a single shared edit and Undo step. Escape or a return
to the starting point leaves the document unchanged. Dragging a gap inside the
selection bounds moves the selection. Dragging outside starts marquee selection.

The theme preference restores on reload and applies to shared dialogs and controls.
The drafting canvas remains neutral light in either UI theme for consistent
material inspection. Theme and camera changes are not saved into model documents.

## Canvas contacts

Tap or drag with a touch contact or primary pen tip to use the active tool.
Use two fingers to pan, pinch to zoom about the centroid and twist to orbit.
Navigation operates on the camera and creates no model history entry.
