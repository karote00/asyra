import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { testCadence } from '../../ci-cadence.mjs'
import { workspaceCatalog } from '../../workspace-catalog.mjs'
import { execFileSync } from 'node:child_process'
import { buildOnce, localBuildPlan } from '../local-workspace-builds.mjs'
import { ESLint } from 'eslint'
import { sharedLintConfig } from '../../../eslint.config.js'
import {
  discoverDependencies,
  validateSourceImports
} from '../../deps-validate.js'
import { repositoryTextViolations } from '../naming/text.mjs'
import {
  checkDeadlines,
  checkBrowserDefaults,
  checkHosting
} from './source-audits.mjs'
import {
  assertDebugHandles,
  assertLocalNames
} from '../../../apps/asyra-design/__tests__/source-audits.mjs'
import { browserSource } from '../operations/checkout-boundary.mjs'

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  throw new Error('Browser source checks require an explicit browser run')
}

const root = process.cwd()
const { workspaces, setupError } = await discoverDependencies(root)

if (setupError || !workspaces.length) {
  throw new Error(setupError ?? 'No workspaces')
}

const names = new Set(workspaces.map((w) => w.name))
const owners = new Map(
  workspaces.map((w) => [path.relative(root, w.directory), w])
)
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
)
  .split('\0')
  .filter(
    (file) =>
      browserSource(file) &&
      /\.[cm]?[tj]sx?$/.test(file) &&
      !file.startsWith('create-app/')
  )

if (!files.length) {
  throw new Error('No browser sources')
}

checkDeadlines(files)
checkBrowserDefaults(files)
checkHosting(
  files.filter((file) => /^(?:apps|experiments|packages|scripts)\//.test(file))
)
assertDebugHandles(browserSource)
const invalidHandles = repositoryTextViolations(files, (file) =>
  fs.readFileSync(file, 'utf8')
)

if (invalidHandles.length) {
  throw new Error(
    'Unexpected browser debug handles in ' + invalidHandles.join(', ')
  )
}

assertLocalNames(browserSource)

const lint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: sharedLintConfig,
  globInputPaths: false
})
const fixtures = files.filter((file) => file.startsWith('fixtures/'))
const results = await lint.lintFiles(
  files.filter((file) => !file.startsWith('fixtures/'))
)

if (fixtures.length) {
  const projectLint = new ESLint({ globInputPaths: false })

  results.push(...(await projectLint.lintFiles(fixtures)))
}

const actual = new Set(
  results.map((result) => path.relative(root, result.filePath))
)

if (actual.size !== files.length || files.some((file) => !actual.has(file))) {
  throw new Error('Incomplete browser lint selection')
}

if (results.some((result) => result.errorCount || result.warningCount)) {
  console.log((await lint.loadFormatter('stylish')).format(results))
}

if (results.some((result) => result.errorCount)) {
  throw new Error('Browser lint failed')
}

for (const file of files) {
  const owner = owners.get(file.split('/').slice(0, 2).join('/'))

  if (!owner) {
    continue
  }

  const missing = validateSourceImports({
    ...owner,
    workspaceName: owner.name,
    workspaceNames: names,
    relativeFile: path.relative(owner.directory, file),
    source: fs.readFileSync(file, 'utf8')
  })

  if (missing.length) {
    throw new Error(
      'Missing browser dependencies - ' + file + ' - ' + missing.join(', ')
    )
  }
}

// A clean scheduled checkout needs package declarations before discovery
// and type checking. Do not run application builds or their test commands.
const workspacesByName = new Map(
  workspaceCatalog(root).map((owner) => [
    owner.name,
    { ...owner, directory: owner.dir }
  ])
)
const graph = [...workspacesByName.values()].map((owner) => ({
  ...owner,
  dependencies: [...owner.dependencies].filter((name) =>
    workspacesByName.has(name)
  )
}))
const apps = graph.filter(
  (owner) =>
    ['apps', 'experiments'].includes(owner.group) &&
    files.some((file) => file.startsWith(owner.directory + '/'))
)
const dependencies = [
  ...new Set(apps.flatMap((owner) => owner.dependencies))
].filter((name) => workspacesByName.get(name).buildTask)
const builds = localBuildPlan(graph, dependencies)

if (
  builds.owners.some((owner) => /^(?:apps|experiments)\//.test(owner.directory))
) {
  throw new Error('Unexpected application build in browser type checks')
}

buildOnce(builds, root)

function checkBrowserTypes(directory, sources) {
  const project = ts.getParsedCommandLineOfConfigFile(
    path.resolve(directory, 'tsconfig.json'),
    {},
    ts.sys
  )

  if (!project || project.errors.length || !sources.length) {
    throw new Error('Missing browser TypeScript project - ' + directory)
  }

  const declarations = project.fileNames.filter((file) =>
    file.endsWith('.d.ts')
  )
  const program = ts.createProgram(
    [...declarations, ...sources.map((file) => path.resolve(file))],
    // Browser tooling also includes TypeScript run directly by Node.
    {
      ...project.options,
      incremental: false,
      noEmit: true,
      allowImportingTsExtensions: true
    }
  )
  const diagnostics = ts.getPreEmitDiagnostics(program)

  if (diagnostics.length) {
    throw new Error(
      ts.formatDiagnostics(diagnostics, {
        getCurrentDirectory: () => root,

        getCanonicalFileName: (file) => file,

        getNewLine: () => '\n'
      })
    )
  }

  console.log(
    'Type checked ' + directory + ' - ' + sources.length + ' browser sources'
  )
}

for (const { directory } of apps) {
  checkBrowserTypes(
    directory,
    files.filter(
      (file) => file.startsWith(directory + '/') && /\.[cm]?tsx?$/.test(file)
    )
  )
}

// These native GPU proofs stay opt-in. Compile their registered sources here
// without importing the browser runner or launching a graphics context.
checkBrowserTypes(
  'packages/render-engine-pixi',
  testCadence.workspaces.manual.HIERARCHY_PROBE_BROWSER
)

console.log('Checked ' + files.length + ' browser sources')
