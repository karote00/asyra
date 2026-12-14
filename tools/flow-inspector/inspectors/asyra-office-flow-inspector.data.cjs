;(function () {
  'use strict'
  const data = {
    schema: {
      id: 'flow-inspector',
      version: 2
    },
    target: {
      id: 'asyra-office',
      kind: 'app',
      title: 'Asyra Office rebuild',
      subtitle:
        'Wall review, furnished preview and independent local work supervision'
    },
    authority: {
      specPath: 'docs/ai/apps/asyra-office/implementation.md',
      inspectorPath:
        'tools/flow-inspector/inspectors/asyra-office-flow-inspector.data.cjs',
      semanticOwner: 'Asyra Office and Preset owners',
      inspectorOwner: 'Flow Inspector'
    },
    links: [
      {
        label: 'Current Office implementation',
        href: '../../../docs/ai/apps/asyra-office/implementation.md'
      },
      {
        label: 'Proposed handoffs',
        href: '../../../docs/ai/apps/asyra-office/implementation.md#proposed-owner-handoffs'
      }
    ],
    lanes: [
      {
        id: 'product',
        title: 'Product owners',
        order: 1
      },
      {
        id: 'supervision',
        title: 'Local work supervision',
        order: 2
      }
    ],
    steps: [
      {
        id: 'construct-asset',
        order: 1,
        laneId: 'product',
        title: 'Construct approved modular assets',
        ownerPackage: '@asyra/asyra-office',
        purpose: 'Construct approved modular assets',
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
        cacheDimensions: [
          'immutable asset module geometry and recipe lifetime',
          'base and secondary colors',
          'XYZ size'
        ],
        implementationBoundary: [
          'apps/asyra-office/src/assets/',
          'apps/asyra-office/scripts/build-lounge-upholstery.py'
        ],
        specRefs: ['#asset-construction-boundary'],
        failureOwnerStepId: 'construct-asset'
      },
      {
        id: 'preview-asset',
        order: 2,
        laneId: 'product',
        title: 'Review one asset through Core',
        ownerPackage: '@asyra/asyra-office',
        purpose: 'Review one asset through Core',
        inputs: ['artifact:asset', 'review camera intent'],
        outputs: ['artifact:preview-scene'],
        conditions: [
          'The shared spatial host owns Core startup, resize and cleanup. The review retains admitted geometry and appearance variants. Camera changes reuse those meshes.'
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
          'apps/asyra-office/src/spatial/',
          'apps/asyra-office/src/preview/',
          'apps/asyra-office/src/main.tsx'
        ],
        specRefs: [
          '#stage-1-wall-asset-harness',
          '#vegetation-specification-reconciliation-bounded-model-iteration'
        ],
        failureOwnerStepId: 'preview-asset'
      },
      {
        id: 'admit-source',
        order: 3,
        laneId: 'supervision',
        title: 'Read the local work source',
        ownerPackage: '@asyra/asyra-office',
        purpose:
          'Read bounded thread and turn snapshots from the configured local Codex host.',
        inputs: [
          'configured loopback connection or isolated lab',
          'loaded threads and recent turn summaries'
        ],
        outputs: ['artifact:activity'],
        conditions: [
          'Read only the configured source. Keep thread and turn identities, partial coverage and typed errors. Never expose prompts, raw outputs or credentials. A replaceable work snapshot confers no membership or reward.'
        ],
        bypasses: [
          'When disconnected, report an unavailable source. Never substitute preview tasks.'
        ],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/server/plugin.ts',
          'apps/asyra-office/server/sessions.ts',
          'apps/asyra-office/server/source.ts',
          'apps/asyra-office/server/connection.ts',
          'apps/asyra-office/scripts/control-lab.mjs'
        ],
        specRefs: ['#local-codex-delivery'],
        failureOwnerStepId: 'admit-source'
      },
      {
        id: 'project-agent',
        order: 4,
        laneId: 'supervision',
        title: 'Project work and reconcile requests',
        ownerPackage: '@asyra/asyra-office',
        purpose:
          'Serve one shared queue and reconcile an authorized interruption against the exact observed turn.',
        inputs: [
          'artifact:activity',
          'confirmed thread, turn and revision',
          'local permission and durable intent journal'
        ],
        outputs: ['artifact:work'],
        conditions: [
          'Coalesce concurrent reads and compute attention once per snapshot. Match typed failures on the same input and reset continuity on observation gaps. Recheck permission and revision before recording the intent. Settle only from independent source readback, including after reload.'
        ],
        bypasses: [
          'Read-only inspection never dispatches. A stale request cannot retarget a replacement turn. Only the current disposable lab can reset.'
        ],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/server/projection.ts',
          'apps/asyra-office/server/host.ts',
          'apps/asyra-office/server/journal.ts',
          'apps/asyra-office/src/work/'
        ],
        specRefs: ['#local-codex-delivery'],
        failureOwnerStepId: 'project-agent'
      },
      {
        id: 'operator',
        order: 5,
        laneId: 'supervision',
        title: 'Review one turn in Office',
        ownerPackage: '@asyra/asyra-office',
        purpose:
          'Expose one work queue through both launchers, with confirmation, readback and history.',
        inputs: [
          'artifact:work',
          'operator selection and explicit confirmation'
        ],
        outputs: ['artifact:review'],
        conditions: [
          'Both launchers show the same count. Review keeps a fixed target. Dismiss only the top dialog and preserve the camera, filters and scene lifetime.'
        ],
        bypasses: [
          'The queue remains available after a renderer failure. Asset review mounts no queue.'
        ],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'synthetic dispatch targets',
          'renderer-owned work state',
          'unconfirmed interruptions'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/src/main.tsx',
          'apps/asyra-office/src/ui/Operations.tsx',
          'apps/asyra-office/src/ui/ReviewRun.tsx',
          'apps/asyra-office/src/ui/operations.css'
        ],
        specRefs: ['#local-codex-delivery'],
        failureOwnerStepId: 'operator'
      },
      {
        id: 'compose-office',
        order: 11,
        laneId: 'product',
        title: 'Compose the furnished preview',
        ownerPackage: '@asyra/asyra-office',
        purpose:
          'Place approved assets and navigate synthetic places, agents and tasks independently of live work.',
        inputs: [
          'artifact:asset',
          'place, agent or manual camera intent',
          'presentation frame clock (manual camera input only)',
          'explicit synthetic reference scene (preview only)',
          'owner-approved building construction specification'
        ],
        outputs: ['artifact:spatial-scene'],
        conditions: [
          'Reference composition omits rejected assets instead of retaining placeholders; task click only follows its agent. Manual camera movement preserves ground height and does not rebuild assets. Core InputSystem supplies held keys, mouse and wheel events. Touch and pen coordinates enter the same orbit Feature session. SpatialLayer requests rendering through Render. Scene lifetime owns registration/disposal; App camera integration owns velocity and editable-target/modifier admission. Held keys produce elapsed-time movement with smooth start and release; focus loss cancels movement and idle presentation schedules no movement frames. An explicitly synthetic preview supplies frozen layout, actors and work without live membership or rewards. Structural authoring review consumes the owner-approved building construction specification: one shared office floor, individually identified stepped walls, coplanar west dividers, a flush white pantry floor band and the complete fixed-left/operable-right entrance assembly at uniform scale. It omits indoor furnishings, decorations and occupants while preserving exterior geometry. Do not refit approved construction without owner authorization. The owner-authorized four-room expansion moves the rear envelope 1.00 m and intermediate partitions 0.50 m rearward, preserving frontage, widths, heights, thickness and shared elevation. Floors and connected returns extend with the envelope; attachments follow their supports without asset rescaling. The separately authorized rear neighborhood group translates 2.00 m rearward; front and side streets remain fixed. The owner-requested lower-room revision may deepen work and lounge inward from the fixed frontage, preserving wall heights, thickness, stepped topology, common floor, shell outline, complete entrance, camera and exterior. Shared rear partitions and their contiguous returns/floor band follow the revised depth. After owner approval, the tables-and-chairs stage admits the writing desk, round tea table and round coffee table with uniform source-width scaling inside the current owner-directed room bounds; the source-mismatched green work chair is omitted; rejected wraparound tea chairs remain absent; the owner-authorized lounge completion admits background-Blender sofa, armchair and pillows after geometry and app review; structural-only review remains selectable. The owner-authorized room-furnishings stage adds regular code-generated furnishings in work, discussion, pantry and lounge order, using original-reference-relative placement and catalog geometry. Preserve structural-only and tables-and-chairs review stages. Floor/table/wall attachments must be physically grounded; source-mismatched work/discussion chairs and occupants remain omitted pending Blender review. Lounge upholstery consumes named background-Blender mesh parts; pillows have independent scale and lean with seat contact, and chair placement preserves coffee-table clearance; preserve body and seam regions in both exported tiers and prepared surface identity through placement and batching; differently sized wall photographs use cloth suspension and sharp reconstructed prints. Lounge left-wall composition omits the owner-removed display cabinet, plant stool and all attached contents; separate floor flowers remain grounded at their existing position. Scene-owned rug surface preparation creates a dark concentric disc from zero to half the full radius and a finely woven outer annulus, never a crescent or baked lighting. The lounge coffee-table instance uses explicit diameter and height while preserving a circular top and its three supports. The owner-authorized entrance recovery preserves door dimensions, offsets its right edge one facade thickness left of the divider left face and restores the short pier projection into the lounge; the remaining frontage stays open. All other approved structural geometry and exterior remain unchanged. Simulation and work stay separate; hidden presentation does not stop canonical work.'
        ],
        bypasses: [
          'Structural review omits furnishings. The furnished preview requires no work source, live membership, editable layout or rewards.'
        ],
        allowedContributors: ['@asyra/asyra-office'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [],
        implementationBoundary: [
          'apps/asyra-office/src/spatial/',
          'apps/asyra-office/src/scene/',
          'apps/asyra-office/src/ui/OfficeScene.tsx',
          'apps/asyra-office/src/ui/camera-keyboard.ts',
          'apps/asyra-office/src/main.tsx',
          'apps/asyra-office/server/scene-plugin.ts',
          'apps/asyra-office/server/prepare-scene.ts'
        ],
        specRefs: [
          '#complete-scene-current-execution-contract',
          '#current-interior-composition'
        ],
        failureOwnerStepId: 'compose-office'
      },
      {
        id: 'render-spatial',
        order: 12,
        laneId: 'product',
        title: 'Render through the official 3D provider',
        ownerPackage: '@asyra/preset',
        purpose: 'Render through the official 3D provider',
        inputs: ['artifact:preview-scene', 'artifact:spatial-scene'],
        outputs: ['artifact:visible-office'],
        conditions: [
          'Accept preview OR office scene through Core. Optional triangle vertex normals are finite unit vectors, detached and frozen at admission, included in shape equality, and uploaded unchanged; absent normals are computed from geometry. Shared descriptor admission, projected-error LoD and resource lifecycle remain authoritative. Optional neutral emissive color/intensity produce self-lit materials with zero defaults; appearance updates reuse geometry and material, including distant instances. Emission alone does not imply bloom or illumination of other surfaces. Optional neutral spatial bloom settings enable an emission-only mask and separable screen-space glow before overlays, preserving opaque occlusion and transparent attenuation. Preset owns resize-aware targets and source-material masks, updates masks from source values, releases them with their sources, restores renderer/scene state on failure and disposes all resources at engine teardown. No added animation loop or app-specific rendering branch is allowed. Per-mesh environmentIntensity defaults to zero; opted-in materials share a lazy engine-owned studio reflection map. Environment construction runs once per engine lifetime, preserves renderer state, and releases its target at teardown; it never assigns the global scene environment or changes non-opted-in materials. Optional neutral optics descriptors provide transmission, refractive index, physical thickness and attenuation color/distance through the physical material path. Opacity remains independently validated coverage; one is fully covered transmission and lower values use alpha compositing, not extra physical absorption. Opted-in volumes render front faces to avoid repeated back-face absorption; ordinary meshes retain double-sided rendering. Admission validates and freezes optical values; appearance updates preserve geometry/material identity and distant instances. Meshes without optics retain their previous visual parameters and no transmission pass. Optional ordered optical capture layers include completed lower layers and ordinary scene contents, exclude equal layers, and include higher enclosing back faces using native background sampling rather than unfinished custom targets, outermost first without depth writes; native materials without a capture layer keep their original path. Preset owns linear resize-aware targets, one capture per camera-visible recipient layer per flush (native frustum, camera layers, material visibility and explicit culling opt-out), retained allocations for scene-present layers even offscreen, native physical shader bindings, error-state restoration and resource disposal. Within one synchronous flush after geometry, light, transform and instance-detail updates, identical visible shadow casters and their material visibility/sides share completed shadow maps across capture and main passes. Changed caster configurations or explicit dirty requests recompute; manual scheduling remains native. Shadow reuse ends with the flush and renderer flags are restored on failure. Enclosing back-face material variants retain stable shader programs, synchronize source optical values and uniforms, invalidate on source program version changes, and release on removal or teardown. Ordinary native transmission must not add an engine-owned opaque color/depth replay stage. Multiple admitted ordered layers may share one full-resolution linear HDR color/depth prepass within the same flush when non-opaque objects do not cast shadows; native paths remain authoritative otherwise. Preserve MSAA, depth occlusion, original source materials and tone mapping. Restore material visibility, shadow scheduling and targets on failure; remove replay before bloom and overlays. No pixel output survives the flush. No app-specific optical shader or extra animation loop is allowed.'
        ],
        bypasses: [
          'Preview needs only preview-scene; full Office needs spatial-scene.'
        ],
        allowedContributors: ['@asyra/preset', '@asyra/render-engine'],
        forbiddenContributors: [
          'renderer-owned canonical writes',
          'raw provider tokens in geometry',
          'independent React document copies'
        ],
        cacheDimensions: [
          'flush lifetime',
          'scene and camera identity',
          'visible caster identities and material visibility/side/shadowSide',
          'explicit shadow dirty request',
          'enclosing material source identity and shader version'
        ],
        implementationBoundary: [
          'packages/preset/src/spatial/',
          'packages/render-engine/src/spatial.ts'
        ],
        specRefs: ['#foundation'],
        failureOwnerStepId: 'render-spatial'
      }
    ],
    routes: [
      {
        id: 'construct-asset-to-preview-asset',
        from: 'construct-asset',
        to: 'preview-asset',
        kind: 'required',
        predicate: 'The asset review loads one requested model.',
        producedArtifacts: ['artifact:asset']
      },
      {
        id: 'construct-asset-to-compose-office',
        from: 'construct-asset',
        to: 'compose-office',
        kind: 'required',
        predicate: 'The default preview places constructed assets.',
        producedArtifacts: ['artifact:asset']
      },
      {
        id: 'preview-asset-to-render-spatial',
        from: 'preview-asset',
        to: 'render-spatial',
        kind: 'required',
        predicate: 'The asset harness supplies its preview frame.',
        producedArtifacts: ['artifact:preview-scene']
      },
      {
        id: 'admit-source-to-project-agent',
        from: 'admit-source',
        to: 'project-agent',
        kind: 'required',
        predicate: 'The source reports a bounded snapshot or unavailability.',
        producedArtifacts: ['artifact:activity']
      },
      {
        id: 'compose-office-to-render-spatial',
        from: 'compose-office',
        to: 'render-spatial',
        kind: 'required',
        predicate: 'The mounted office supplies its spatial frame.',
        producedArtifacts: ['artifact:spatial-scene']
      },
      {
        id: 'project-agent-to-operator',
        from: 'project-agent',
        to: 'operator',
        kind: 'required',
        predicate:
          'Both queue launchers subscribe to the same work projection.',
        producedArtifacts: ['artifact:work']
      },
      {
        id: 'review-result',
        from: 'operator',
        kind: 'terminal',
        predicate: 'Present the selected turn, request state and history.',
        producedArtifacts: ['artifact:review']
      },
      {
        id: 'present-scene',
        from: 'render-spatial',
        kind: 'terminal',
        predicate: 'Present the selected frame through the official provider.',
        producedArtifacts: ['artifact:visible-office']
      }
    ],
    artifacts: [
      {
        id: 'artifact:asset',
        ownerStepId: 'construct-asset',
        channel: 'projection',
        consumerStepIds: ['preview-asset', 'compose-office'],
        terminal: false
      },
      {
        id: 'artifact:preview-scene',
        ownerStepId: 'preview-asset',
        channel: 'projection',
        consumerStepIds: ['render-spatial'],
        terminal: false
      },
      {
        id: 'artifact:activity',
        ownerStepId: 'admit-source',
        channel: 'projection',
        consumerStepIds: ['project-agent'],
        terminal: false
      },
      {
        id: 'artifact:work',
        ownerStepId: 'project-agent',
        channel: 'projection',
        consumerStepIds: ['operator'],
        terminal: false
      },
      {
        id: 'artifact:spatial-scene',
        ownerStepId: 'compose-office',
        channel: 'projection',
        consumerStepIds: ['render-spatial'],
        terminal: false
      },
      {
        id: 'artifact:visible-office',
        ownerStepId: 'render-spatial',
        channel: 'projection',
        consumerStepIds: [],
        terminal: true
      },
      {
        id: 'artifact:review',
        ownerStepId: 'operator',
        channel: 'projection',
        consumerStepIds: [],
        terminal: true
      }
    ],
    invariants: [
      {
        id: 'separate-authority',
        statement:
          'The preview uses synthetic work. Only the local host can dispatch requests and reconcile outcomes. Camera and rendering changes cannot dispatch or replay a command.',
        stepIds: [
          'construct-asset',
          'preview-asset',
          'admit-source',
          'project-agent',
          'operator',
          'compose-office',
          'render-spatial'
        ],
        artifactIds: [
          'artifact:asset',
          'artifact:preview-scene',
          'artifact:activity',
          'artifact:work',
          'artifact:spatial-scene',
          'artifact:visible-office',
          'artifact:review'
        ],
        specRefs: [
          '#local-codex-delivery',
          '#complete-scene-current-execution-contract'
        ]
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
        specRefs: ['#stage-1-wall-asset-harness']
      },
      {
        id: 'scene',
        title: 'Furnished office and camera lifetime',
        stepIds: ['construct-asset', 'compose-office', 'render-spatial'],
        assertions: [
          'Both detail levels preserve approved structural openings and placements. Camera changes reuse geometry and teardown releases the session.',
          'Desktop and mobile navigation keep the scene and synthetic tasks independent of the work source. Visual acceptance belongs to the owner.'
        ],
        specRefs: [
          '#complete-scene-current-execution-contract',
          '#current-interior-composition'
        ]
      },
      {
        id: 'local-control',
        title: 'Isolated local control',
        stepIds: ['admit-source', 'project-agent', 'operator'],
        assertions: [
          'Reject stale or unauthorized targets. Verify exactly one intended interruption by independent readback and preserve its sibling.',
          'Both launchers show the same queue. Dismissal, reload and resetting an isolated lab preserve their respective scopes.'
        ],
        specRefs: ['#local-codex-delivery']
      }
    ]
  }

  const freeze = (value) => {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze)
      Object.freeze(value)
    }

    return value
  }

  globalThis.FLOW_INSPECTOR_DATA = freeze(data)
  if (typeof module !== 'undefined') {
    module.exports = data
  }
})()
