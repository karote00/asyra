import path from 'node:path'

export const scopes = {
  renderer: [
    'BIM starts the native 3D driver through official composition',
    'native batch command lifetime follows mesh identity and instance count',
    'native batch uploads only the changed matrix and none during camera motion',
    'requested render resolution reaches the live canvas'
  ],
  depth: [
    'separated surfaces',
    'millimetre members',
    'landmark underside',
    'focusing a millimetre member discards the previous large-scene near distance',
    'the initial camera preserves surface occlusion'
  ],
  commands: [
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'zoom-aware creation',
    'zoom-aware member drag',
    'publishes only that semantic field',
    'drag creation',
    'member drag follows',
    'moving multiple members',
    'interruption preserves current geometry',
    'creation updates retain',
    'moving 211',
    'direct properties',
    'one-shot creation',
    'normal member editing',
    'consecutive public commands',
    'awaited teardown',
    'editor selection bulk'
  ],
  projection: [
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'zoom-aware',
    'filtered scene-tree DOM untouched',
    'non-geometric edits',
    'Inspector position changes',
    'normal partial edits',
    'adding and undoing',
    'creation updates retain',
    'moving 211',
    'member drag follows',
    'view cube',
    'direct properties',
    'one-shot creation',
    'selection updates',
    '1000-member',
    'camera work budget',
    'viewport picking',
    'navigation',
    'editor selection',
    'declared model capacity',
    'detailed document fits'
  ],
  storage: [
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'creation updates retain',
    'moving 211',
    'moving multiple members',
    'direct properties',
    'one-shot creation',
    'normal member editing',
    'invalid files',
    'captured saves',
    'autosave',
    'camera work budget',
    'declared model capacity',
    'detailed document fits'
  ],
  demos: [
    'landmark underside',
    'camera work budget',
    'engineering reconstruction detail review',
    'detailed document fits'
  ],
  visual: [
    'taipei landmark visual precision',
    'bridge landmark visual precision',
    'thin diagonal retains integrated coverage across subpixel phases',
    ...[0, 5, 30, 40, 50, 60, 85, 90, 135, 175, 5.05, 39.95, 174.95].map(
      (angle) =>
        'thin diagonal retains integrated coverage across subpixel phases - ' +
        angle +
        ' degrees'
    ),
    'records actual sampling and thin diagonal coverage through orbit and zoom',
    'planar underside has no interior raster speckles during orbit',
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'zoom-aware',
    'landmark underside',
    'member drag follows',
    'view cube',
    'direct properties',
    'one-shot creation',
    'camera work budget',
    'render resolution',
    'viewport picking',
    'responsive workspace',
    'responsive property errors',
    'editor selection'
  ]
}

// Substring groups cover tool families. Landmark views and individual
// sampling phases each need their own execution, including the unsuffixed case.
function matches(pattern, title) {
  return pattern.includes('landmark visual precision') ||
    pattern.includes('subpixel phases')
    ? title === pattern
    : title.includes(pattern)
}

export function inspectCases(nodeId, specs) {
  const patterns = scopes[nodeId]
  const selected = specs.filter((spec) =>
    patterns.some((pattern) => matches(pattern, spec.title))
  )
  const passed =
    patterns.every((pattern) =>
      specs.some((spec) => matches(pattern, spec.title))
    ) &&
    selected.every(
      (spec) =>
        spec.ok &&
        spec.tests.length > 0 &&
        spec.tests.every(
          (t) =>
            t.status === 'expected' &&
            t.results.length === 1 &&
            t.results[0].status === 'passed'
        )
    )

  return { selected, passed }
}

// Keep the shared adapter and spatial provider contracts explicit. Other
// engines have their own package checks.
export const frameworkChecks = [
  {
    name: 'core',
    directory: 'packages/core',
    files: [
      'src/__tests__/app-runtime-facade.test.ts',
      'src/__tests__/core-runtime-reset.integration.test.ts',
      'src/__tests__/core-runtime-reset.test.ts'
    ],
    minimum: 15
  },
  {
    name: 'render',
    directory: 'packages/render',
    files: [
      'src/__tests__/render-engine-adapter.test.ts',
      'src/__tests__/renderer-facade.test.ts',
      'src/__tests__/scene-render-layer.test.ts'
    ],
    required: [
      ...[undefined, 1, 2, 1.5].map(
        (value) =>
          'forwards ' +
          value +
          ' from the public adapter to the engine without choosing a default'
      ),
      ...[0, -1, NaN, Infinity].map(
        (value) =>
          'rejects invalid resolution ' +
          value +
          ' before touching the provider'
      )
    ]
  },
  {
    name: 'spatial',
    directory: 'packages/preset',
    files: [
      'src/__tests__/spatial-engine.test.ts',
      'src/__tests__/spatial-sampling.test.ts',
      'src/__tests__/spatial-batch-work.test.ts',
      'src/__tests__/spatial-camera.test.ts',
      'src/__tests__/opaque-frame.test.ts',
      'src/__tests__/shadow-frame.test.ts',
      'src/__tests__/transmission-capture.test.ts',

      'src/__tests__/spatial-query.test.ts',
      'src/__tests__/spatial-graphics.test.ts',
      'src/__tests__/spatial-layer.test.ts',
      'src/__tests__/spatial-entries.test.ts'
    ],
    minimum: 62
  }
]

export function inspectFramework(check, report, status, root) {
  const files = report?.testResults ?? []
  const assertions = files.flatMap((file) => file.assertionResults ?? [])
  const passed =
    status === 0 &&
    report?.success === true &&
    report.numTotalTests === assertions.length &&
    assertions.length >= (check.minimum ?? 1) &&
    assertions.every((test) => test.status === 'passed') &&
    check.files.every((file) => {
      const matches = files.filter(
        (suite) => suite.name === path.resolve(root, check.directory, file)
      )

      return (
        matches.length === 1 &&
        matches[0].status === 'passed' &&
        matches[0].assertionResults?.length > 0
      )
    }) &&
    (!check.required ||
      check.required.every(
        (title) =>
          assertions.filter((test) => test.title === title).length === 1
      ))

  return { name: check.name, count: assertions.length, passed }
}
