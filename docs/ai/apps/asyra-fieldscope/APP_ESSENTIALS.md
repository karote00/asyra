# App essentials

- Package: `@asyra/asyra-fieldscope`, private version `0.1.0`, under `apps/asyra-fieldscope`.
- Purpose: configure the greenhouse, inspect its crops and operate the simulated four-legged harvester.
- Runtime: Asyra Core and Preset, React controls, an app-owned Three.js CUSTOM render engine.
- Coordinate system: X across the four bays, Y up, Z along the greenhouse. Origin is the front-left soil surface; one unit is one metre.
- Canonical configuration lives in Core Props. Unfinished field text, layer visibility, panel state, and camera are transient presentation state.
- Each completed field edit or discrete strip action is one transaction. Undo and Redo use Core history. Reload starts from defaults; there is no saved-project persistence yet.
- Keep project-authored source, documentation, and PR metadata in English.

See the specifications for numeric defaults and supported edits. These are visualization dimensions, not structural certification or validated crop/robot physics.
