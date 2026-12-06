# BIM operations

Mod means Command on macOS and Control on Windows. Shortcuts are inactive while
editing text fields. Completed document edits save automatically in this browser.

| Operation | Input |
| --- | --- |
| Select | V, then click a member |
| Move | V, then left-drag a member; selected members move together |
| Box selection | Left-drag empty space; Shift/Mod drag adds |
| Toggle selection | Mod-click or Shift-click in canvas |
| Tree range | Shift-click a scene-tree row |
| Select all | Mod+A |
| Cycle overlapping members | Hover, press Tab, then click the highlighted member |
| Clear / cancel active drag | Escape |
| Orbit freely | Option/Alt+left-drag, middle-drag, or O then left-drag |
| Pan | Option/Alt+Shift+left-drag, Space+left-drag, right-drag, or H then left-drag |
| Zoom | Touchpad scrolling or mouse wheel |
| Frame selection / entire model | F / Home, or toolbar framing icons |
| Front / Right / Top / Perspective | 1 / 3 / 7 / 0 |
| Orient camera | Click a cube face or axis; drag the cube; arrow keys while focused |
| Column / Beam / Slab / Wall / Round pier | C / B / S / W / P, or the matching toolbar icon |
| Create | Drag to size on the active work plane, or click for default dimensions; returns to Select |
| Edit precise dimensions / position / appearance | Properties panel; automatic saving |
| Undo / Redo | Mod+Z / Mod+Shift+Z; Control+Y also redoes |
| Duplicate / Delete | Mod+D / Delete or Backspace |
| Load a demo | Taipei 101 or Danjiang Bridge button; resets selection, history and camera |
| File import / export / reopen | Top toolbar file, download and history icons |
| Help | ? or help icon |

Perspective/top/bottom creation uses an XZ work plane. Front/back uses XY,
and left/right uses YZ. The plane passes through the starting surface hit, or
the camera target when there is no hit; it remains fixed throughout the drag. Movement uses a plane parallel to the initial camera view through the actual
picked surface point. That grabbed point follows the pointer without a
world-axis constraint or distance multiplier; selected members retain their
relative offsets. Other dimensions retain defaults; use the
properties panel for exact elevation and size. There is no axis gizmo or snapping
constraint system yet. Escape, pointer cancellation, blur and tool replacement
cancel an incomplete drag with no Undo entry.

## Comparison with established BIM authoring tools

This App currently provides editable parametric solids, groups, geometry picking,
multiple selection, history and local document storage. Its five creation tools
are a starting subset, not a complete architectural or civil BIM authoring suite.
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
