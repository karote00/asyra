import process from 'node:process'
import { frameworkChecks, inspectFramework } from './framework-cases.mjs'
import { evidenceDirectory, root, fingerprint } from './verification-files.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

if (process.argv.length !== 2) {
  throw new Error('No selectors allowed for the framework group')
}

const output = evidenceDirectory('framework')

const inputs = () => [
  'apps/asyra-bim/scripts/verify-framework.mjs',
  'apps/asyra-bim/scripts/framework-cases.mjs',
  'apps/asyra-bim/scripts/verification-files.mjs',
  ...frameworkChecks.flatMap((check) =>
    ['package.json', 'vitest.config.ts', 'tsconfig.json'].map(
      (file) => check.directory + '/' + file
    )
  ),
  'packages/render/src/render.ts',
  'packages/render/src/types/render-layer.ts',
  'packages/core/src/core.ts',
  ...frameworkChecks.flatMap((check) =>
    check.files.map((file) => check.directory + '/' + file)
  ),
  'packages/render/src/renderer.ts',
  'packages/preset/src/spatial/three-engine.ts',
  'packages/preset/src/spatial/mesh-batches.ts',
  'packages/preset/src/spatial/webgpu-platform.ts',
  'packages/preset/src/spatial/spatial-sampling.ts',
  'packages/preset/src/spatial/raster-edges.ts',
  'packages/preset/src/spatial/triangle-depth.ts',
  'packages/preset/src/spatial/webgpu-depth.ts',
  'packages/preset/src/spatial/sampling-directions.ts',
  'packages/preset/src/spatial/transmission-capture.ts',

  'packages/preset/src/spatial/spatial-layer.ts',
  'packages/preset/src/spatial/graphics.ts'
]

const revision = fingerprint(inputs())
const frameworkResults = frameworkChecks.map((check) => {
  const reportPath = path.join(output, `${check.name}-report.json`)

  fs.rmSync(reportPath, { force: true })
  const run = spawnSync(
    process.execPath,
    [
      path.join(root, 'node_modules/vitest/vitest.mjs'),
      'run',
      ...check.files,
      '--no-file-parallelism',
      '--testTimeout=0',
      '--hookTimeout=0',
      '--reporter=json',
      '--outputFile',
      reportPath
    ],
    {
      cwd: path.join(root, check.directory),
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024
    }
  )

  fs.writeFileSync(
    path.join(output, `${check.name}-runner.log`),
    (run.stdout ?? '') + (run.stderr ?? '')
  )
  let report

  try {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  } catch {
    /* Missing evidence cannot pass. */
  }

  return { ...inspectFramework(check, report, run.status, root), pid: run.pid }
})
const rendererPassed = frameworkResults.every((result) => result.passed)

const passed = rendererPassed && revision === fingerprint(inputs())

fs.writeFileSync(
  path.join(output, 'framework.json'),
  JSON.stringify({ revision, frameworkResults, passed }) + '\n'
)
process.stdout.write(
  JSON.stringify({ output, frameworkResults, passed }) + '\n'
)
process.exitCode = passed ? 0 : 1
