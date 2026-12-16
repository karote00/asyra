import path from 'node:path'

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
    report.numPassedTests === assertions.length &&
    files.length === check.files.length &&
    assertions.length >= (check.minimum ?? 1) &&
    assertions.every((test) => test.status === 'passed') &&
    check.files.every((file) => {
      const matches = files.filter(
        (suite) => suite.name === path.resolve(root, check.directory, file)
      )

      return (
        matches.length === 1 &&
        matches[0].status === 'passed' &&
        matches[0].assertionResults?.length > 0 &&
        matches[0].assertionResults.every(
          (item) => typeof item.fullName === 'string' && item.fullName.trim()
        ) &&
        new Set(matches[0].assertionResults.map((item) => item.fullName))
          .size === matches[0].assertionResults.length
      )
    }) &&
    (!check.required ||
      check.required.every(
        (title) =>
          assertions.filter((test) => test.title === title).length === 1
      ))

  return { name: check.name, count: assertions.length, passed }
}
