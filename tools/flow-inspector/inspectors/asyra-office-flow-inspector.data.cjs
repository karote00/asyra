;(function () {
  const data = {
    schema: {
      id: 'flow-inspector',
      version: 2
    },
    target: {
      id: 'asyra-office',
      kind: 'application',
      title: 'Asyra Office rebuild',
      subtitle:
        'Modular assets, retained work, canonical growth and independent presentation'
    },
    authority: {
      specPath: 'docs/ai/apps/asyra-office/implementation.md',
      inspectorPath:
        'tools/flow-inspector/inspectors/asyra-office-flow-inspector.data.cjs',
      semanticOwner: 'Asyra Office and Preset owners',
      inspectorOwner: 'Flow Inspector'
    },
    links: [],
    lanes: [
      {
        id: 'product',
        title: 'Product owners',
        order: 1
      }
    ],
    steps: [
      {
        id: 'construct-asset',
        order: 1,
        laneId: 'product',
        title: 'Construct approved modular assets',
        purpose: 'Construct approved modular assets',
        ownerPackage: '@asyra/asyra-office',
        inputs: [
          'approved asset specification',
          'requested extents and appearance',
          'deterministic vegetation variation seed'
        ],
        outputs: ['artifact:asset'],
        conditions: [
          'Validate complete geometry before publication; retain named regions, physical UVs and LoD error. Lounge Blender upholstery preserves rising sofa arms and a single connected chair shell with a continuous cage around both rolled noses and the reclining back, outer panel returns down to the base, a separate crowned cushion and four feet. Approved multi-view images override numeric recipes and prose hints. Front/back transverse taper, inner-back wrap, low front-arm clearance over the seat, paired near/far side-reference crowns, rounded arm cross-sections and rear silhouette constrain construction before app review. Background Blender bakes the chair nap, local contact to the opposing upholstery and tangent normals against the two finished UV charts. Reuse their immutable surfaces across placed instances. Reference-aligned multi-view inspection can reject a numerically passing asset. Blender pillow body and seam partition the completed surface without duplicate faces. Prepare immutable intrinsic material atlases from resized local coordinates before placement; plain replacement materials bypass baking. Retain at most four atlases per asset owner, rebuild on a miss, and exclude camera, lights and world placement from preparation. The owner-removed lounge left display, stool and attached contents have no active construction route. Unsupported capability stops production.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: ['immutable asset module geometry and recipe lifetime', 'base and secondary colors', 'XYZ size'],
        implementationBoundary: ['apps/asyra-office/src/assets/', 'apps/asyra-office/scripts/build-lounge-upholstery.py'],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#asset-construction-boundary'
        ],
        failureOwnerStepId: 'construct-asset'
      },
      {
        id: 'preview-asset',
        order: 2,
        laneId: 'product',
        title: 'Review one asset through Core',
        purpose: 'Review one asset through Core',
        ownerPackage: '@asyra/asyra-office',
        inputs: ['artifact:asset', 'review camera intent'],
        outputs: ['artifact:preview-scene'],
        conditions: [
          'Read-only asset session; camera updates reuse completed meshes. Core startup, resize and cleanup are owned here.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/src/preview/',
          'apps/asyra-office/src/main.tsx'
        ],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#stage-1---wall-asset-harness',
          'docs/ai/apps/asyra-office/implementation.md#vegetation-specification-reconciliation---bounded-model-iteration'
        ],
        failureOwnerStepId: 'preview-asset'
      },
      {
        id: 'admit-source',
        order: 3,
        laneId: 'product',
        title: 'Retain validated provider evidence',
        purpose: 'Retain validated provider evidence',
        ownerPackage: '@asyra/asyra-office',
        inputs: [
          'provider events',
          'connection identity and fidelity',
          'archive acknowledgement'
        ],
        outputs: ['artifact:activity'],
        conditions: [
          'Admit whole event batches atomically. Gaps do not prove streaks or rewards. Local Codex work snapshots stay separate from archived activity and use validated thread and turn identities.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/src/connections/',
          'apps/asyra-office/server/source.ts',
          'apps/asyra-office/server/connection.ts'
        ],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#integration-and-projections'
        ],
        failureOwnerStepId: 'admit-source'
      },
      {
        id: 'project-agent',
        order: 4,
        laneId: 'product',
        title: 'Project keyed tasks and work',
        purpose: 'Project keyed tasks and work',
        ownerPackage: '@asyra/asyra-office',
        inputs: ['artifact:activity'],
        outputs: ['artifact:work'],
        conditions: [
          'Keep full task assignment separate from last activity. Updates notify only affected keys. Match typed failures on the same input, reset continuity on gaps and reconcile recorded requests by exact turn.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/src/work/',
          'apps/asyra-office/server/projection.ts',
          'apps/asyra-office/server/host.ts',
          'apps/asyra-office/server/journal.ts'
        ],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#integration-and-projections'
        ],
        failureOwnerStepId: 'project-agent'
      },
      {
        id: 'membership',
        order: 5,
        laneId: 'product',
        title: 'Maintain stable membership and work anchors',
        purpose: 'Maintain stable membership and work anchors',
        ownerPackage: '@asyra/asyra-office',
        inputs: ['validated membership intent', 'canonical membership'],
        outputs: ['artifact:members'],
        conditions: [
          'Retain identity on departure; first join produces attributable onboarding evidence. Preview actors cannot earn grants.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: ['apps/asyra-office/src/membership/'],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#office-interaction'
        ],
        failureOwnerStepId: 'membership'
      },
      {
        id: 'life',
        order: 6,
        laneId: 'product',
        title: 'Choose bounded ambient routes',
        purpose: 'Choose bounded ambient routes',
        ownerPackage: '@asyra/asyra-office',
        inputs: ['artifact:work', 'artifact:members', 'artifact:layout'],
        outputs: ['artifact:pose'],
        conditions: [
          'Work is immediate even during walking. Validate traversal and occupancy; no provider completion from animation.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: ['apps/asyra-office/src/life/'],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#office-interaction'
        ],
        failureOwnerStepId: 'life'
      },
      {
        id: 'validate-layout',
        order: 7,
        laneId: 'product',
        title: 'Validate decorate, dress and expand intent',
        purpose: 'Validate decorate, dress and expand intent',
        ownerPackage: '@asyra/asyra-office',
        inputs: [
          'human or agent Feature intent',
          'expected revision',
          'canonical layout',
          'configured authority and balance'
        ],
        outputs: ['artifact:layout-intent'],
        conditions: [
          'Validate complete candidate, fit, contact, passages and funds before mutation; invalid or stale input commits nothing.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: ['apps/asyra-office/src/layout/'],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#layout-and-persistence'
        ],
        failureOwnerStepId: 'validate-layout'
      },
      {
        id: 'commit-layout',
        order: 8,
        laneId: 'product',
        title: 'Commit canonical layout and local spending',
        purpose: 'Commit canonical layout and local spending',
        ownerPackage: '@asyra/core',
        inputs: ['artifact:layout-intent'],
        outputs: ['artifact:layout'],
        conditions: [
          'Core transaction owns layout writes; spending and acquired benefits settle atomically. Undo cannot replay external rewards.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/core'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'packages/core/src/',
          'apps/asyra-office/src/document/'
        ],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#layout-and-persistence'
        ],
        failureOwnerStepId: 'commit-layout'
      },
      {
        id: 'retain-layout',
        order: 9,
        laneId: 'product',
        title: 'Persist ordered publications and recover',
        purpose: 'Persist ordered publications and recover',
        ownerPackage: '@asyra/asyra-office',
        inputs: ['artifact:layout', 'canonical publication'],
        outputs: ['artifact:saved-layout'],
        conditions: [
          'Acknowledge only durable source-bound writes. Invalid restore preserves the previous valid document.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: ['apps/asyra-office/src/persistence/'],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#layout-and-persistence'
        ],
        failureOwnerStepId: 'retain-layout'
      },
      {
        id: 'reward',
        order: 10,
        laneId: 'product',
        title: 'Grant attributed personal and office achievements',
        purpose: 'Grant attributed personal and office achievements',
        ownerPackage: '@asyra/asyra-office',
        inputs: [
          'artifact:activity',
          'artifact:members',
          'artifact:pose',
          'accepted grant identities'
        ],
        outputs: ['artifact:awards'],
        conditions: [
          'First-agent recognition is immediate. Qualify and deduplicate evidence; learning achievements never farm currency.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: ['apps/asyra-office/src/progression/'],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#office-interaction'
        ],
        failureOwnerStepId: 'reward'
      },
      {
        id: 'compose-office',
        order: 11,
        laneId: 'product',
        title: 'Compose full office and focused UI',
        purpose: 'Compose full office and focused UI',
        ownerPackage: '@asyra/asyra-office',
        inputs: [
          'artifact:asset',
          'artifact:layout',
          'artifact:work',
          'artifact:members',
          'artifact:pose',
          'artifact:awards',
          'place, agent or manual camera intent',
          'presentation frame clock (manual camera input only)',
          'explicit synthetic reference scene (preview only)',
          'owner-approved building construction specification'
        ],
        outputs: ['artifact:spatial-scene'],
        conditions: [
          'The separate queue needs only work. The Office Feature confirms one current revision. The host journals before dispatch and checks source readback before verification. Preview work cannot reach control.',
          'Reference composition omits rejected assets instead of retaining placeholders; task click only follows its agent. Manual camera movement preserves ground height and does not rebuild assets. Manual keyboard intent arrives through Core key-combination registration and InputSystem held snapshots; the App never installs raw keydown/keyup listeners. Scene lifetime owns registration/disposal; App camera integration owns velocity and editable-target/modifier admission. Held keys produce elapsed-time movement with smooth start and release; focus loss cancels movement and idle presentation schedules no movement frames. An explicitly synthetic preview supplies frozen layout, actors and work without live membership or rewards. Structural authoring review consumes the owner-approved building construction specification: one shared office floor, individually identified stepped walls, coplanar west dividers, a flush white pantry floor band and the complete fixed-left/operable-right entrance assembly at uniform scale. It omits indoor furnishings, decorations and occupants while preserving exterior geometry. Do not refit approved construction without owner authorization. The owner-authorized four-room expansion moves the rear envelope 1.00 m and intermediate partitions 0.50 m rearward, preserving frontage, widths, heights, thickness and shared elevation. Floors and connected returns extend with the envelope; attachments follow their supports without asset rescaling. The separately authorized rear neighborhood group translates 2.00 m rearward; front and side streets remain fixed. The owner-requested lower-room revision may deepen work and lounge inward from the fixed frontage, preserving wall heights, thickness, stepped topology, common floor, shell outline, complete entrance, camera and exterior. Shared rear partitions and their contiguous returns/floor band follow the revised depth. After owner approval, the tables-and-chairs stage admits the writing desk, round tea table and round coffee table with uniform source-width scaling inside the current owner-directed room bounds; the source-mismatched green work chair is omitted; rejected wraparound tea chairs remain absent; the owner-authorized lounge completion admits background-Blender sofa, armchair and pillows after geometry and app review; structural-only review remains selectable. The owner-authorized room-furnishings stage adds regular code-generated furnishings in work, discussion, pantry and lounge order, using original-reference-relative placement and catalog geometry. Preserve structural-only and tables-and-chairs review stages. Floor/table/wall attachments must be physically grounded; source-mismatched work/discussion chairs and occupants remain omitted pending Blender review. Lounge upholstery consumes named background-Blender mesh parts; pillows have independent scale and lean with seat contact, and chair placement preserves coffee-table clearance; preserve body and seam regions in both exported tiers and prepared surface identity through placement and batching; differently sized wall photographs use cloth suspension and sharp reconstructed prints. Lounge left-wall composition omits the owner-removed display cabinet, plant stool and all attached contents; separate floor flowers remain grounded at their existing position. Scene-owned rug surface preparation creates a dark concentric disc from zero to half the full radius and a finely woven outer annulus, never a crescent or baked lighting. The lounge coffee-table instance uses explicit diameter and height while preserving a circular top and its three supports. The owner-authorized entrance recovery preserves door dimensions, offsets its right edge one facade thickness left of the divider left face and restores the short pier projection into the lounge; the remaining frontage stays open. All other approved structural geometry and exterior remain unchanged. Simulation and work stay separate; hidden presentation does not stop canonical work.'
        ],
        bypasses: ['No invalid input bypasses this owner.'],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/src/scene/',
          'apps/asyra-office/src/ui/',
          'apps/asyra-office/src/main.tsx',
          'apps/asyra-office/src/operations.tsx'
        ],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#office-interaction',
          'docs/ai/apps/asyra-office/implementation.md#local-codex-delivery'
        ],
        failureOwnerStepId: 'compose-office'
      },
      {
        id: 'render-spatial',
        order: 12,
        laneId: 'product',
        title: 'Render through the official 3D provider',
        purpose: 'Render through the official 3D provider',
        ownerPackage: '@asyra/preset',
        inputs: ['artifact:preview-scene', 'artifact:spatial-scene'],
        outputs: ['artifact:visible-office'],
        conditions: [
          'Accept preview OR office scene through Core. Optional triangle vertex normals are finite unit vectors, detached and frozen at admission, included in shape equality, and uploaded unchanged; absent normals are computed from geometry. Shared descriptor admission, projected-error LoD and resource lifecycle remain authoritative. Optional neutral emissive color/intensity produce self-lit materials with zero defaults; appearance updates reuse geometry and material, including distant instances. Emission alone does not imply bloom or illumination of other surfaces. Optional neutral spatial bloom settings enable an emission-only mask and separable screen-space glow before overlays, preserving opaque occlusion and transparent attenuation. Preset owns resize-aware targets and source-material masks, updates masks from source values, releases them with their sources, restores renderer/scene state on failure and disposes all resources at engine teardown. No added animation loop or app-specific rendering branch is allowed. Per-mesh environmentIntensity defaults to zero; opted-in materials share a lazy engine-owned studio reflection map. Environment construction runs once per engine lifetime, preserves renderer state, and releases its target at teardown; it never assigns the global scene environment or changes non-opted-in materials. Optional neutral optics descriptors provide transmission, refractive index, physical thickness and attenuation color/distance through the physical material path. Opacity remains independently validated coverage; one is fully covered transmission and lower values use alpha compositing, not extra physical absorption. Opted-in volumes render front faces to avoid repeated back-face absorption; ordinary meshes retain double-sided rendering. Admission validates and freezes optical values; appearance updates preserve geometry/material identity and distant instances. Meshes without optics retain their previous visual parameters and no transmission pass. Optional ordered optical capture layers include completed lower layers and ordinary scene contents, exclude equal layers, and include higher enclosing back faces using native background sampling rather than unfinished custom targets, outermost first without depth writes; native materials without a capture layer keep their original path. Preset owns linear resize-aware targets, one capture per camera-visible recipient layer per flush (native frustum, camera layers, material visibility and explicit culling opt-out), retained allocations for scene-present layers even offscreen, native physical shader bindings, error-state restoration and resource disposal. Within one synchronous flush after geometry, light, transform and instance-detail updates, identical visible shadow casters and their material visibility/sides share completed shadow maps across capture and main passes. Changed caster configurations or explicit dirty requests recompute; manual scheduling remains native. Shadow reuse ends with the flush and renderer flags are restored on failure. Enclosing back-face material variants retain stable shader programs, synchronize source optical values and uniforms, invalidate on source program version changes, and release on removal or teardown. Ordinary native transmission must not add an engine-owned opaque color/depth replay stage. Multiple admitted ordered layers may share one full-resolution linear HDR color/depth prepass within the same flush when non-opaque objects do not cast shadows; native paths remain authoritative otherwise. Preserve MSAA, depth occlusion, original source materials and tone mapping. Restore material visibility, shadow scheduling and targets on failure; remove replay before bloom and overlays. No pixel output survives the flush. No app-specific optical shader or extra animation loop is allowed.'
        ],
        bypasses: [
          'Preview needs only preview-scene; full Office needs spatial-scene.'
        ],
        allowedContributors: ['@asyra/preset'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: ['flush lifetime', 'scene and camera identity', 'visible caster identities and material visibility/side/shadowSide', 'explicit shadow dirty request', 'enclosing material source identity and shader version'],
        implementationBoundary: [
          'packages/preset/src/spatial/',
          'packages/render-engine/src/spatial.ts'
        ],
        specRefs: ['docs/ai/apps/asyra-office/implementation.md#foundation'],
        failureOwnerStepId: 'render-spatial'
      }
    ],
    routes: [
      {
        id: 'construct-asset-to-preview-asset',
        from: 'construct-asset',
        to: 'preview-asset',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:asset']
      },
      {
        id: 'construct-asset-to-compose-office',
        from: 'construct-asset',
        to: 'compose-office',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:asset']
      },
      {
        id: 'preview-asset-to-render-spatial',
        from: 'preview-asset',
        to: 'render-spatial',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:preview-scene']
      },
      {
        id: 'admit-source-to-project-agent',
        from: 'admit-source',
        to: 'project-agent',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:activity']
      },
      {
        id: 'admit-source-to-reward',
        from: 'admit-source',
        to: 'reward',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:activity']
      },
      {
        id: 'project-agent-to-life',
        from: 'project-agent',
        to: 'life',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:work']
      },
      {
        id: 'project-agent-to-compose-office',
        from: 'project-agent',
        to: 'compose-office',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:work']
      },
      {
        id: 'membership-to-life',
        from: 'membership',
        to: 'life',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:members']
      },
      {
        id: 'membership-to-reward',
        from: 'membership',
        to: 'reward',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:members']
      },
      {
        id: 'membership-to-compose-office',
        from: 'membership',
        to: 'compose-office',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:members']
      },
      {
        id: 'life-to-reward',
        from: 'life',
        to: 'reward',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:pose']
      },
      {
        id: 'life-to-compose-office',
        from: 'life',
        to: 'compose-office',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:pose']
      },
      {
        id: 'validate-layout-to-commit-layout',
        from: 'validate-layout',
        to: 'commit-layout',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:layout-intent']
      },
      {
        id: 'commit-layout-to-life',
        from: 'commit-layout',
        to: 'life',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:layout']
      },
      {
        id: 'commit-layout-to-retain-layout',
        from: 'commit-layout',
        to: 'retain-layout',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:layout']
      },
      {
        id: 'commit-layout-to-compose-office',
        from: 'commit-layout',
        to: 'compose-office',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:layout']
      },
      {
        id: 'reward-to-compose-office',
        from: 'reward',
        to: 'compose-office',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:awards']
      },
      {
        id: 'compose-office-to-render-spatial',
        from: 'compose-office',
        to: 'render-spatial',
        kind: 'required',
        predicate:
          'Consumer receives completed admitted output; preview and full scene are alternative render inputs.',
        producedArtifacts: ['artifact:spatial-scene']
      }
    ],
    artifacts: [
      {
        id: 'artifact:asset',
        ownerStepId: 'construct-asset',
        channel: 'projection',
        consumerStepIds: ['preview-asset', 'compose-office']
      },
      {
        id: 'artifact:preview-scene',
        ownerStepId: 'preview-asset',
        channel: 'projection',
        consumerStepIds: ['render-spatial']
      },
      {
        id: 'artifact:activity',
        ownerStepId: 'admit-source',
        channel: 'projection',
        consumerStepIds: ['project-agent', 'reward']
      },
      {
        id: 'artifact:work',
        ownerStepId: 'project-agent',
        channel: 'projection',
        consumerStepIds: ['life', 'compose-office']
      },
      {
        id: 'artifact:members',
        ownerStepId: 'membership',
        channel: 'projection',
        consumerStepIds: ['life', 'reward', 'compose-office']
      },
      {
        id: 'artifact:pose',
        ownerStepId: 'life',
        channel: 'projection',
        consumerStepIds: ['reward', 'compose-office']
      },
      {
        id: 'artifact:layout-intent',
        ownerStepId: 'validate-layout',
        channel: 'projection',
        consumerStepIds: ['commit-layout']
      },
      {
        id: 'artifact:layout',
        ownerStepId: 'commit-layout',
        channel: 'projection',
        consumerStepIds: ['life', 'retain-layout', 'compose-office']
      },
      {
        id: 'artifact:saved-layout',
        ownerStepId: 'retain-layout',
        channel: 'projection',
        consumerStepIds: [],
        terminal: true
      },
      {
        id: 'artifact:awards',
        ownerStepId: 'reward',
        channel: 'projection',
        consumerStepIds: ['compose-office']
      },
      {
        id: 'artifact:spatial-scene',
        ownerStepId: 'compose-office',
        channel: 'projection',
        consumerStepIds: ['render-spatial']
      },
      {
        id: 'artifact:visible-office',
        ownerStepId: 'render-spatial',
        channel: 'projection',
        consumerStepIds: [],
        terminal: true
      }
    ],
    invariants: [
      {
        id: 'separate-authority',
        statement:
          'Asset preview, external work, canonical layout and ambient simulation have distinct authority.',
        stepIds: [
          'construct-asset',
          'preview-asset',
          'admit-source',
          'project-agent',
          'membership',
          'life',
          'validate-layout',
          'commit-layout',
          'retain-layout',
          'reward',
          'compose-office',
          'render-spatial'
        ],
        artifactIds: [
          'artifact:asset',
          'artifact:preview-scene',
          'artifact:activity',
          'artifact:work',
          'artifact:members',
          'artifact:pose',
          'artifact:layout-intent',
          'artifact:layout',
          'artifact:saved-layout',
          'artifact:awards',
          'artifact:spatial-scene',
          'artifact:visible-office'
        ],
        specRefs: ['docs/ai/apps/asyra-office/implementation.md']
      }
    ],
    acceptanceContracts: [
      {
        id: 'wall-harness',
        title: 'First wall asset acceptance',
        stepIds: ['construct-asset', 'preview-asset', 'render-spatial'],
        assertions: [
          'Numeric wall joins, winding, scaling, appearance isolation and LoD agree with approved specifications.',
          'Camera changes reuse generated geometry; disposal retires the full session.',
          'User accepts same-object multiviews and enlarged cap joins before the next asset.'
        ],
        specRefs: [
          'docs/ai/apps/asyra-office/implementation.md#stage-1---wall-asset-harness'
        ]
      }
    ]
  }

  if (typeof module !== 'undefined') {module.exports = data}

  if (typeof globalThis !== 'undefined') {globalThis.FLOW_INSPECTOR_DATA = data}
})()
