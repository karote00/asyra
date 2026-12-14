# API surfaces

- `FarmConfiguration`, `DEFAULT_CONFIGURATION`, `validateConfiguration`, and `configurationSite` own editable dimensional inputs and validation.
- `createLayout` and `createStructure` own bay strips, passages, and greenhouse steel members.
- `createDrainProfile` owns the cross-section used by both the 3D projection and the section diagram.
- `createSupportAssembly` and `createPlantingNet` own poles, crossing joints, rails, mesh strands, and cable ties.
- Crop domain APIs own reusable cultivar variants and deterministic planting positions; see the water/crop specification.
- `buildSiteMeshes` returns the configuration's complete engine-neutral scene. View projection only changes visibility and presentation.
- `spatialV0` retains its existing render property identity. Mesh data passes shared `readSpatialDescriptor` from `@asyra/preset/spatial-contract`; all spatial adapters advertise `RenderEngineCapabilities.SPATIAL`. Domain validation and persisted App data remain App-owned.
- Runtime configuration methods are the only UI write route into Core history. Camera and view operations do not add history entries.

Cross-package imports use public `@asyra/*` facades. Do not import another app's runtime or renderer.

## Test process and profile selection

`test:local` and `test:ci` run ordinary tests through
`scripts/supervise-tests.py`. `test:profiles` discovers the exact
`src/**/__tests__/**/*.profile.test.ts` class. Files ending in
`.heavy.profile.test.ts` run independently. The source group runs
`.source.profile.test.ts` files. Other profiles run in the remaining group.
Only nonempty groups run. Ordinary and profile tests retain their permanent
process tests first and acknowledge worker task updates through `vitest.setup.ts`.
Profiles remain a required affected CI gate, independent of ordinary test jobs.
The repository classifier selects exact files; unknown relationships retain full
coverage. `test:affected --file <path>` runs selected ordinary files through the
same supervisor. `run-profile-groups.py --file <path>` runs selected profile files;
`--group` restricts their group and `--list` returns the discovered partition.
CI groups use separate runners. Heavy files each receive an independent matrix
job, with at most two concurrent jobs and no sibling fail-fast cancellation;
source and remaining groups keep their existing batched execution. Artifacts
include the matrix index to prevent upload collisions. The outer job allows
30 minutes for setup, the guarded process and evidence upload. Local execution
stays sequential. `--file`, optional
`--title` for one file, and finite `--hard-stop-ms` remain the supervisor's
only selection/deadline controls. Each mode rejects the other test class.
Each group retains the default 20-minute process wall deadline, owned
process-group cleanup and bounded output. Every selected group must produce
an exact receipt. The source group includes both crop geometry profiles and
site composition. Browser cases belong to a single group in
`scripts/e2e-ci-groups.mjs`.

## Canonical scene source

- `CropModel` retains source triangle ownership for fruit body/detail, synthetic
  tomato distal pedicel and later surface hairs; near/distant representations
  preserve the same fruit ID and original geometry/materials.
- Each near/distant part also supplies botanical `CropSourcePatch` metadata:
  a part-local ID, associated `targetFruitId`, `target-fruit` or `plant` owner,
  and `fruit-skin`, `fine-spines`, `calyx`, `retained-pedicel`,
  `plant-pedicel` or `fruit-detail` role. Its `SourcePatch` references one
  original region and exact triangle-aligned ranges. Plant-side association
  never changes plant-owned partitions. Unclassified triangles stay forbidden;
  these ranges describe geometry only.
- Leaf-producing parts may additionally expose the optional transient
  `crop-source-anatomy/1` record. Its exact triangle-aligned source patches use
  only `leaf-blade`, `leaf-vein-ribbon` and `leaf-hair`; absence leaves source
  triangles unclassified. Blade and raised vein-ribbon spans are authored around
  their existing emissions at both near and distant detail where present, while
  cucumber leaf hairs are authored only for the existing near hair emission.
  Stems, including parts that also contain fruit detail or pedicels, are never
  classified from a whole-part name. Existing exact `CropSourcePatch` roles take
  precedence over this plant anatomy metadata. No id, part name, layer, material
  or color is an anatomy classifier.
- SiteGeometry admits exact patch references with `readSourcePatches` and
  retains immutable ranges with the existing net-dimension cultivar lifetime.
- `SiteGeometry.prepareScene` composes immutable source metadata, installed plant
  and fruit identities, transforms and the complete pre-visibility scene. Existing
  cultivar and planting outputs are reused; empty populations create no cultivars.
- C source products carry immutable `SourceRegion` partitions of the original
  index buffer. `readSourceRegions` admits complete, ordered, unique ranges and
  detaches mutable callers. `sheet` has no enclosed material; `closed-solid`
  requires source closure evidence; `open-shell` preserves unresolved closure.
  Boxes declare closed regions, while original uncapped tubes, botanical poles,
  hairs/spines and unwelded cylinder seams remain open-shell. Original film,
  foliage and calyx faces are sheets. No triangles, caps or thickness are added.
  `SiteGeometry.primitive` retains shape and regions as one completed product;
  farm structures and both levels of cultivar detail retain that metadata.
  These declarations do not decide ray visibility, origin occupancy or contact.
- `FarmRuntime.getScene` reads that completed source without work;
  `isCurrentScene` rejects a retired source. Canonical farm changes replace the
  revision and disposal closes access. Camera and visibility changes reuse the
  current farm source. The scene is transient and local to the app.
