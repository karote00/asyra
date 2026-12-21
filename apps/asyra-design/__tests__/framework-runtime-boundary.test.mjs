import { forbiddenSource } from '../../../scripts/ci/operations/checkout-boundary.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { builtinModules } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { backendDocumentEntries } from './collaboration-modules.mjs'

const testDirectory = path.dirname(fileURLToPath(import.meta.url))
const appDirectory = path.resolve(testDirectory, '..')
const sourceDirectory = path.join(appDirectory, 'src')
const serverDirectory = path.join(appDirectory, 'server')
const packageJson = JSON.parse(
  readFileSync(path.join(appDirectory, 'package.json'), 'utf8')
)

const sourceFiles = []

const visit = (directory, files = sourceFiles) => {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const entry = item.name
    const absolutePath = path.join(directory, entry)

    if (item.isDirectory()) {
      if (entry !== '__tests__') {
        visit(absolutePath, files)
      }

      continue
    }

    if (/\.(?:ts|tsx|mjs)$/.test(entry)) {
      files.push(absolutePath)
    }
  }
}

visit(sourceDirectory)
const backendSourceFiles = []

visit(serverDirectory, backendSourceFiles)
backendSourceFiles.push(path.join(appDirectory, 'collaboration-server.ts'))

const runtimePackagesOwnedByCore = [
  'factory',
  'feature-system',
  'input-system',
  'reactive-events',
  'render'
]

// Both fs and node:fs refer to a built-in module and need no package declaration.
const nodeBuiltins = new Set([
  ...builtinModules,
  ...builtinModules.map((moduleName) => `node:${moduleName}`)
])

const externalPackageName = (specifier) =>
  specifier.startsWith('@')
    ? specifier.split('/').slice(0, 2).join('/')
    : specifier.split('/')[0]

const collectExternalImports = (absolutePath) => {
  const source = readFileSync(absolutePath, 'utf8')
  const imports = new Set()
  const pattern =
    /(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/gu

  for (const match of source.matchAll(pattern)) {
    const specifier = match[1] ?? match[2] ?? match[3]

    if (
      specifier.startsWith('.') ||
      specifier.startsWith('/') ||
      nodeBuiltins.has(specifier)
    ) {
      continue
    }

    imports.add(specifier)
  }

  return imports
}

test('Asyra Design production code uses Core for framework-owned runtime capabilities', () => {
  const failures = []

  for (const absolutePath of sourceFiles) {
    const source = readFileSync(absolutePath, 'utf8')

    if (/\bcore\.deps\b/.test(source)) {
      failures.push(
        `${path.relative(appDirectory, absolutePath)} accesses core.deps`
      )
    }

    for (const packageName of runtimePackagesOwnedByCore) {
      if (
        new RegExp(`['"]@asyra/${packageName.replaceAll('-', '\\-')}['"]`).test(
          source
        )
      ) {
        failures.push(
          `${path.relative(appDirectory, absolutePath)} imports @asyra/${packageName}`
        )
      }
    }
  }

  assert.deepEqual(failures, [])
})

test('Asyra Design declares only independently composed framework packages', () => {
  for (const packageName of runtimePackagesOwnedByCore) {
    assert.equal(
      packageJson.dependencies[`@asyra/${packageName}`],
      undefined,
      `@asyra/${packageName} must be consumed through @asyra/core`
    )
  }

  assert.equal(typeof packageJson.dependencies['@asyra/core'], 'string')
  assert.equal(
    typeof packageJson.dependencies['@asyra/collaboration'],
    'string',
    'Provider and wire adapters remain independently composed'
  )
  assert.equal(packageJson.scripts.start, 'vite dev')
  assert.equal(packageJson.scripts['react:start'], undefined)
})

test('Asyra Design declares every production import as a direct runtime dependency', () => {
  const missingDependencies = new Map()

  for (const absolutePath of [...sourceFiles, ...backendSourceFiles]) {
    for (const specifier of collectExternalImports(absolutePath)) {
      const packageName = externalPackageName(specifier)

      if (packageJson.dependencies[packageName] !== undefined) {
        continue
      }

      const consumers = missingDependencies.get(packageName) ?? []

      consumers.push(path.relative(appDirectory, absolutePath))
      missingDependencies.set(packageName, consumers)
    }
  }

  assert.deepEqual(
    Object.fromEntries(
      [...missingDependencies]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([packageName, consumers]) => [
          packageName,
          [...new Set(consumers)].sort()
        ])
    ),
    {},
    'production imports must not rely on a hoisted or transitive dependency'
  )
})

test('Asyra Design declares the browser-like test environment used by Vitest', () => {
  assert.match(packageJson.scripts['test:dom'], /--environment jsdom/)
  assert.equal(typeof packageJson.devDependencies.jsdom, 'string')
  assert.equal(
    typeof packageJson.devDependencies['@testing-library/dom'],
    'string',
    '@testing-library/user-event must not rely on a transitive DOM test peer'
  )
})

const independentBackendEntries = new Set([
  ...backendDocumentEntries,
  '@asyra/preset/group-bounds',
  '@asyra/ai-agent-runtime',
  '@asyra/ai-agent-runtime/node',
  '@asyra/ai-agent-runtime/schema'
])

test('Asyra Design backend uses App protocols and independent public capabilities', () => {
  const failures = []

  for (const absolutePath of backendSourceFiles) {
    for (const specifier of collectExternalImports(absolutePath)) {
      if (
        specifier.startsWith('@asyra/') &&
        !independentBackendEntries.has(specifier)
      ) {
        failures.push(
          `${path.relative(appDirectory, absolutePath)} imports ${specifier}`
        )
      }
    }
  }

  assert.deepEqual(failures, [])
})

test('removed synthetic verification entry points stay unavailable', () => {
  const removed = [
    'scripts/conversation-verification.mjs',
    'scripts/__tests__/conversation-verification.test.mjs',
    'test-data/knowledge-evaluation/native-delivery.mjs',
    'test-data/knowledge-evaluation/__tests__/native-delivery.test.mjs',
    'test-data/knowledge-evaluation/__tests__/native-discovery.test.mjs'
  ]

  for (const file of removed) {
    assert.equal(existsSync(path.join(appDirectory, file)), false, file)
    for (const command of Object.values(packageJson.scripts)) {
      assert.equal(command.includes(file), false, command)
    }
  }

  assert.equal(
    Object.hasOwn(packageJson.scripts, 'test:native-delivery'),
    false
  )
})

test('formal AI suites do not enable live model inference', () => {
  const directories = [
    path.join(appDirectory, 'server/__tests__'),
    path.resolve(appDirectory, '../../scripts/__tests__')
  ]
  const failures = []

  for (const directory of directories) {
    for (const name of readdirSync(directory)) {
      if (!/\.(test|spec)\.(ts|tsx|mjs)$/.test(name)) {
        continue
      }

      if (
        forbiddenSource(
          path.relative(
            path.resolve(appDirectory, '../..'),
            path.join(directory, name)
          )
        )
      ) {
        continue
      }

      const source = readFileSync(path.join(directory, name), 'utf8')

      if (
        /process\.env\.(E2E_LOCAL_AI|LOCAL_AI_DISCOVERY_PROBE)\b/.test(source)
      ) {
        failures.push(path.relative(appDirectory, path.join(directory, name)))
      }
    }
  }

  assert.deepEqual(
    failures,
    [],
    'Model inference belongs to explicit manual evaluation, not formal tests'
  )
})

test('maintained AI contract regressions participate in the scoped type proof', () => {
  const proof = JSON.parse(
    readFileSync(path.join(appDirectory, 'tsconfig.flow-proof.json'), 'utf8')
  )

  for (const file of proof.include) {
    assert.ok(
      existsSync(path.join(appDirectory, file)),
      `Missing type-proof member: ${file}`
    )
  }

  for (const file of [
    'api-delivery-audit.integration',
    'batch-usage.integration',
    'local-tool-operation-composition',
    'reference-page-images',
    'local-tool-leases',
    'mechanical-closure.integration'
  ]) {
    assert.ok(
      proof.include.includes(`server/__tests__/${file}.test.ts`),
      `Missing contract regression: ${file}`
    )
  }
})
