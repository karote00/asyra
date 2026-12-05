# Asyra BIM

The first implementation slice provides tested, App-owned analytic geometry
for the planned building and bridge editor, strict semantic input admission,
and public Core property schema registration. It is not yet an interactive App.
Taipei 101 and Danjiang Bridge reconstruction demos remain in development scope;
this slice does not claim that either demo is delivered.

## Geometry verification

From the repository root:

```sh
yarn workspace @asyra/asyra-bim build:asyra-bim
yarn workspace @asyra/asyra-bim lint
yarn workspace @asyra/asyra-bim test:local
node apps/asyra-bim/scripts/verify-geometry.mjs
```

The verifier runs the permanent geometry tests and updates only their current
Flow criterion. It records runner evidence under the main checkout's
`tmp/bim-implementation/`. Failed, skipped or incomplete test reports cannot
satisfy the criterion. Other runtime, persistence and visual work stays open.

Supported solids: rectangular/tapered prisms, rectangular walls with strictly
contained disjoint openings, round tapered members, and monotone-height cubic
elliptic lofts. They emit immutable local triangle meshes with outward winding,
unit normals and explicit finite resource limits. Round/loft refinement has an
analytic error budget. These functions are not a general CAD Boolean kernel.

See the [modeling contract](../../docs/ai/apps/asyra-bim/specs/modeling.md) and
[plan](../../docs/ai/apps/asyra-bim/plans/building-and-bridge-modeling-plan.md).
