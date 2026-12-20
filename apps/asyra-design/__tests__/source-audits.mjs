import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repositoryRoot = path.resolve(appRoot, '../..')
const workspaceAppRoot = path.join(repositoryRoot, 'apps/asyra-design')
const runsFromWorkspaceApp = appRoot === workspaceAppRoot
const reportRoot = runsFromWorkspaceApp ? repositoryRoot : appRoot
const sourceRoots = [appRoot]
const sourceExtensions = new Set([
  '.cjs',
  '.js',
  '.json',
  '.mjs',
  '.ts',
  '.tsx'
])
const ignoredDirectories = new Set([
  '.turbo',
  'coverage',
  'dist',
  'node_modules',
  'playwright-report',
  'test-results'
])
const localPackageName = JSON.parse(
  fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8')
)
  .name.split('/')
  .at(-1)
const escapedLocalNameSegments = localPackageName
  .split(/[-_]/u)
  .map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'))
const redundantNamePattern = new RegExp(
  `\\b${escapedLocalNameSegments.join('_?')}[A-Za-z0-9_]*\\b`,
  'giu'
)

const hiddenGlobalPattern = /__[A-Z][A-Za-z0-9_]*__/g
const debugHandleOwners = new Map([
  ['Core', 'src/index.tsx'],
  ['Collaboration', 'src/collaboration/lifecycle.ts'],
  [
    'CanvasPipelineDebugger',
    'src/init/diagnostics/init-canvas-pipeline-debugger.ts'
  ],
  [
    'AiDrawingPerformance',
    'src/init/performance/ai-drawing-performance-profile.ts'
  ]
])

const collectSourceFiles = (directory) =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (
      ignoredDirectories.has(entry.name) ||
      (entry.isDirectory() && entry.name === 'e2e')
    ) {
      return []
    }

    const entryPath = path.join(directory, entry.name)

    if (entry.isDirectory()) {
      return collectSourceFiles(entryPath)
    }

    return sourceExtensions.has(path.extname(entry.name)) ? [entryPath] : []
  })

// The standalone CLI template has no repository policy module.
const workspacePolicy = runsFromWorkspaceApp
  ? await import('../../../scripts/ci/operations/checkout-boundary.mjs')
  : undefined

export function ordinarySource(file) {
  return !workspacePolicy?.forbiddenSource(file)
}

export function assertLocalNames(accept) {
  const violations = collectSourceFiles(appRoot).flatMap((filePath) => {
    if (
      !accept(path.relative(reportRoot, filePath)) ||
      filePath.endsWith('app-local-naming.test.mjs')
    ) {
      return []
    }

    const source = fs.readFileSync(filePath, 'utf8')
    const matches = source.match(redundantNamePattern) ?? []

    return matches.map((identifier) => ({
      file: path.relative(appRoot, filePath),
      identifier
    }))
  })

  assert.deepEqual(violations, [])
}

export function assertDebugHandles(accept) {
  const violations = sourceRoots
    .flatMap(collectSourceFiles)
    .flatMap((filePath) => {
      const relativePath = path.relative(reportRoot, filePath)
      const appRelativePath = path.relative(appRoot, filePath)

      if (
        path.extname(filePath) === '.json' ||
        !accept(relativePath) ||
        relativePath.endsWith('debug-global-boundary.test.mjs')
      ) {
        return []
      }

      const source = fs.readFileSync(filePath, 'utf8')
      const names = source.match(hiddenGlobalPattern) ?? []

      return names
        .filter((name) => {
          const owner = debugHandleOwners.get(name.slice(2, -2))

          return (
            !owner ||
            (appRelativePath !== owner && appRelativePath !== 'src/types.d.ts')
          )
        })
        .map((name) => ({ file: relativePath, name }))
    })

  assert.deepEqual(violations, [])
}
