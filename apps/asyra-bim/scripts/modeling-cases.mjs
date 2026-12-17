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
