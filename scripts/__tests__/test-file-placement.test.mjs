import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const ignoredDirectoryNames = new Set([
  '.git',
  '.turbo',
  '.worktrees',
  'coverage',
  'dist',
  'node_modules',
  'playwright-report',
  'test-results',
  'tmp'
])

const dedicatedE2ERoots = [
  'apps/asyra-design/e2e/',
  'apps/asyra-fieldscope/e2e/',
  'apps/asyra-office/e2e/',
  'apps/asyra-whiteboard/e2e/',
  'apps/starter-app/e2e/',
  'create-app/asyra-design/template/e2e/',
  'create-app/asyra-whiteboard/template/e2e/'
]

const testFilePattern = /\.(?:test|spec)\.(?:[cm]?js|[cm]?ts|jsx|tsx)$/

const collectMisplacedTestFiles = async (directory, relativeDirectory = '') => {
  const entries = await readdir(directory, { withFileTypes: true })
  const violations = []

  for (const entry of entries) {
    if (entry.isDirectory() && ignoredDirectoryNames.has(entry.name)) {
      continue
    }

    const relativePath = path.posix.join(relativeDirectory, entry.name)
    const absolutePath = path.join(directory, entry.name)

    if (entry.isDirectory()) {
      violations.push(
        ...(await collectMisplacedTestFiles(absolutePath, relativePath))
      )
      continue
    }

    if (!entry.isFile() || !testFilePattern.test(entry.name)) {
      continue
    }

    const isInTestDirectory = relativePath.split('/').includes('__tests__')
    const isDedicatedE2ESpec = dedicatedE2ERoots.some((root) =>
      relativePath.startsWith(root)
    )

    if (!isInTestDirectory && !isDedicatedE2ESpec) {
      violations.push(relativePath)
    }
  }

  return violations
}

test('placement checks exclude linked checkouts while retaining maintained source violations', async (context) => {
  const temporaryRoot = path.join(repositoryRoot, 'tmp')

  await mkdir(temporaryRoot, { recursive: true })
  const fixtureRoot = await mkdtemp(path.join(temporaryRoot, 'test-placement-'))

  context.after(() => rm(fixtureRoot, { recursive: true, force: true }))
  for (const file of [
    '.worktrees/feature/apps/example/src/foreign.test.ts',
    'packages/example/src/misplaced.test.ts',
    'packages/example/src/__tests__/valid.test.ts',
    'apps/starter-app/e2e/valid.spec.ts',
    'create-app/asyra-whiteboard/template/e2e/valid.spec.ts',
    'apps/asyra-whiteboard/e2e/valid.spec.ts',
    'apps/asyra-whiteboard/src/misplaced.test.ts',
    'create-app/asyra-design/template/src/misplaced.test.ts'
  ]) {
    const destination = path.join(fixtureRoot, file)

    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination, '')
  }

  assert.deepEqual((await collectMisplacedTestFiles(fixtureRoot)).sort(), [
    'apps/asyra-whiteboard/src/misplaced.test.ts',
    'create-app/asyra-design/template/src/misplaced.test.ts',
    'packages/example/src/misplaced.test.ts'
  ])
})

test('unit, integration, and contract tests live in __tests__ directories', async () => {
  const violations = (await collectMisplacedTestFiles(repositoryRoot)).sort()

  assert.deepEqual(
    violations,
    [],
    [
      'Move each test beside its corresponding source area under __tests__.',
      'Dedicated Playwright e2e suites remain under their e2e directories.',
      ...violations
    ].join('\n')
  )
})

test('Framework active plans do not retain completed-plan redirects', async () => {
  const activePlansRoot = path.join(repositoryRoot, 'docs/ai/framework/plans')
  const completedPlansRoot = path.join(activePlansRoot, 'completed')
  const activePlanNames = (
    await readdir(activePlansRoot, {
      withFileTypes: true
    })
  )
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
  const completedPlanNames = new Set(
    (await readdir(completedPlansRoot, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => entry.name)
  )
  const violations = activePlanNames
    .filter((name) => completedPlanNames.has(name))
    .sort()

  assert.deepEqual(
    violations,
    [],
    [
      'Framework plans/ represents work that is not yet complete.',
      'Remove completed-plan redirects and link directly to plans/completed/.',
      ...violations
    ].join('\n')
  )
})
