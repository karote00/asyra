# App Contexts

This folder contains app-level implementation contexts.

Current apps:

- [Asyra Whiteboard](asyra-whiteboard/README.md) - implemented local/shared Whiteboard App;
  the separately packaged SDK embeds the same workspace at v0.1.0.

- `asyra-design/`
- [Asyra FieldScope](asyra-fieldscope/README.md) - greenhouse planning and crop visualization workspace.
- [Starter App](starter-app/README.md) - maintained complete App standard for new
  products and developer-Agent guidance.

- [Asyra Sim](asyra-sim/README.md) - free, pluggable simulation and experiment
  workbench; first product slice: local robot-workcell collision and clearance
  experiments. The development workbench is implemented and hosted; independent
  R0 release gates remain open. See its app-scoped closeout and release contracts.

- [Asyra BIM](asyra-bim/README.md) - perspective member authoring, atomic history,
  local persistence and editable landmark reconstructions; later roadmap stages
  remain open.

- [Asyra Quake](asyra-quake/PRODUCT.md) - household and community preparedness
  proposal, from family exercises to building assessments. The current
  [local exercise](../../../apps/asyra-quake/README.md) uses fictional data.

Each app folder documents:

- app-specific architecture and workflows
- app interaction contracts
- app rules/golden paths for implementation
- app plans and app-scoped decision history (`decisions/releases/*`)

Framework-level contracts remain in `docs/ai/framework/*`.
Project-owned development-tool contracts remain in `docs/ai/tools/*`.

## Project-wide Rules Inherited By All Apps

All apps, including future app folders under `docs/ai/apps/*`, inherit the
framework hard rules in `docs/ai/framework/rules/*`.

Before implementing a new app or an app feature/refactor, follow
[the Core App implementation guide](../../public/start/custom-composition.md#build-one-complete-data-path)
and
[App Optimization and Maintainability](../framework/rules/app-optimization-and-maintainability.md).
Plan responsibility and update boundaries from the first slice, separate views
from runtime/API orchestration, use Tailwind for web component styling, keep
TSX readable, and prove the affected work counts and behavior. Borrow concepts
from existing apps, never their entire architecture by default.

In particular, app bug fixes must follow
`docs/ai/framework/rules/bugfix-test-first.md`: before implementation, verify
whether existing formal tests detect the bug. If they do not, add or strengthen
the formal regression test/oracle first.

In particular, app code must follow
`docs/ai/framework/rules/no-patch-fixes.md`: app implementations must not add
patch UI, patch render output, patch export output, or app-specific fallback
paths to hide a framework or app pipeline defect. Fix the canonical owner step
and verify the normal product path instead.

Global decision-history rules are defined in `docs/ai/decisions/README.md`.
