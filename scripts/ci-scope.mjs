import {
  buildTaskFor,
  dependencySpecs,
  isWorkspaceShortcut
} from './workspace-catalog.mjs'
import {
  browserConsumers,
  workspaceTestTask,
  browserTests,
  discoveryEntry,
  discoveryRunner,
  requireHostedPlan
} from './ci/pull-request-policy.cjs'
import { requiresSuiteParser, selectSuites } from './ci/workspace-suites.mjs'
import { selectDirectTests } from './ci/direct-tests.mjs'
import { forbiddenBrowserCommands } from './ci/command-inventory.mjs'
import { workspaceResources } from './ci/workspace-resources.cjs'
import {
  isolatedProjectInputs,
  lintSelectors,
  workspaceCommandInputs
} from './ci/workspace-commands.mjs'
import {
  requiresSupervisedFiles,
  supervisedFiles
} from './ci/supervised-policy.cjs'
import scriptSelection from './ci/ci-script-selection.cjs'
import { sharedGuards } from './ci/shared-guards.mjs'
import {
  browserPlanner,
  isTestData,
  selectLocalSmoke
} from './ci/browser-routing.mjs'
import {
  testCadence,
  manualWorkspaceTests,
  partitionLandmarkProofs,
  partitionBimBrowser,
  bimArtifact,
  bimHardwareSelection,
  validationCadence,
  workflowCadence
} from './ci-cadence.mjs'
import { bundleInputPaths } from './developer-agent-bundle.mjs'
import crypto from 'node:crypto'
import { selectTestImpact, requiresTestParser } from './test-impact.mjs'
import { rootInputImpact } from './ci-input-impact.mjs'
import { ARTIFACT_APPS } from './production-artifact-targets.mjs'
import { browserSource } from './ci/source-test-policy.cjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const relationshipPolicy = JSON.parse(
  fs.readFileSync(path.join(scriptDirectory, 'ci-relationships.json'), 'utf8')
)
const workspaceNamePattern = /^(?:@[a-z0-9][a-z0-9-]*\/)?[a-z0-9][a-z0-9-]*$/

function workspaceEntry(group, slug, manifest) {
  if (
    typeof manifest.name !== 'string' ||
    !workspaceNamePattern.test(manifest.name)
  ) {
    throw new Error(
      `Workspace manifest has an invalid name: ${group}/${slug}/package.json`
    )
  }

  const scripts = manifest.scripts ?? {}
  const specs = dependencySpecs(manifest)
  const directory = slug ? `${group}/${slug}` : group
  const testTask = workspaceTestTask(directory)

  return {
    manifest,
    name: manifest.name,
    directory,
    contentOnly: manifest.contentOnly === true,
    group,
    buildTask: buildTaskFor(manifest),
    lintTask: scripts.lint ? 'lint' : 'eslint',
    testTask: scripts[testTask] ? testTask : undefined,
    testCommand: scripts[testTask],
    testRunner: vitestRunnerContract(
      testCadence.workspaces.suites[directory]?.types
        ? scripts['test:unit']
        : scripts['test:ci']
    ),
    e2eTask: scripts['test:e2e:ci'] ? 'test:e2e:ci' : null,
    dependencySpecs: specs,
    dependencies: new Set(Object.keys(specs))
  }
}

function vitestRunnerContract(script) {
  if (typeof script !== 'string') {
    return null
  }

  const match = script.match(
    /^vitest run((?:\s+--(?:environment jsdom|[a-z-]+(?:=[a-z0-9-]+)?))*)$/
  )

  if (!match) {
    return null
  }

  return {
    command: 'vitest',
    args: match[1].trim().split(/\s+/).filter(Boolean)
  }
}

const sourceExtensions = new Set([
  '.cjs',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.mts',
  '.ts',
  '.tsx',
  '.vue'
])
const testFilePattern =
  /(?:^|\/)(__tests__\/|[^/]+\.(?:test|spec)\.[cm]?[jt]sx?)$/

function isTestSupportInput(changedPath) {
  return (
    testFilePattern.test(changedPath) ||
    /(?:^|\/)(?:fixtures?|test-utils|__fixtures__|__mocks__)(?:\/|$)/.test(
      changedPath
    ) ||
    /(?:^|\/)(?:vitest|vite|playwright|jest)\.config\.[^/]+$/.test(
      changedPath
    ) ||
    /(?:^|\/)(?:dist|build|lib|coverage|test-results|\.artifacts)(?:\/|$)/.test(
      changedPath
    ) ||
    changedPath.endsWith('.d.ts') ||
    changedPath.endsWith('/package.json') ||
    changedPath.endsWith('/tsconfig.json')
  )
}

function isVitestRelatedInput(changedPath) {
  return (
    sourceExtensions.has(path.extname(changedPath)) &&
    (!isTestSupportInput(changedPath) || testFilePattern.test(changedPath))
  )
}

function selectUpstreamBrowserProofs(
  directory,
  inputs,
  workspaces,
  root,
  registered,
  contract = relationshipPolicy.isolatedBrowserProofs?.[directory]
) {
  if (!contract || !inputs.length) {
    return null
  }

  const invalid = (message) => {
    throw new Error(message + ' - ' + directory)
  }

  const inventory = contract.inventoryRoots.flatMap((relative) => {
    const base = path.join(root, directory, relative)

    if (!fs.existsSync(base)) {
      return []
    }

    return fs
      .readdirSync(base, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path
          .relative(
            path.join(root, directory),
            path.join(entry.parentPath, entry.name)
          )
          .split(path.sep)
          .join('/')
      )
  })
  const specs = inventory.filter(
    (file) =>
      /\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file) &&
      (file.startsWith('e2e/') || file.endsWith('.browser.spec.ts'))
  )

  if (
    contract.groups.some((group) =>
      group.sourcePatterns.some(
        (pattern) =>
          !inventory.some((file) => matchesPattern(file, pattern).matched)
      )
    )
  ) {
    return invalid('Unresolved browser proof mapping')
  }

  const targets = contract.groups.flatMap((group) => {
    const sources = inventory.filter(
      (file) =>
        /\.[cm]?[jt]sx?$/.test(file) &&
        (!file.includes('/__tests__/') ||
          group.sourcePatterns.includes(file)) &&
        group.sourcePatterns.some(
          (pattern) => matchesPattern(file, pattern).matched
        )
    )

    return specs
      .filter((file) =>
        group.proofPatterns.some(
          (pattern) => matchesPattern(file, pattern).matched
        )
      )
      .map((file) => ({ file, inputs: sources }))
  })

  if (
    !targets.length ||
    targets.some(({ inputs }) => !inputs.length) ||
    new Set(targets.map(({ file }) => file)).size !== targets.length
  ) {
    return invalid('Unresolved browser proof mapping')
  }

  const proofs = targets.map(({ file }) => file)
  const impact = selectTestImpact(root, directory, inputs, false, {
    sourcePaths: new Set(inputs),
    workspaces,
    targets
  })

  if (impact.reason === 'full-owner-input') {
    return invalid('Unresolved browser proof mapping')
  }

  const unknown = specs.filter(
    (file) => !proofs.includes(file) && !registered.has(file)
  )

  if (unknown.length) {
    return invalid('Unregistered browser proof: ' + unknown.join(', '))
  }

  return {
    inputs: impact.ordinary.map((file) => directory + '/' + file).sort(),
    source: inputs.join(', '),
    reason: 'isolated-browser-dependency'
  }
}

function readWorkspaceManifests(root) {
  const manifests = new Map()

  for (const group of relationshipPolicy.workspaceRoots) {
    const directory = path.join(root, group)

    if (!fs.existsSync(directory)) {
      continue
    }

    const directManifest = path.join(directory, 'package.json')

    if (fs.existsSync(directManifest)) {
      const workspace = workspaceEntry(
        group,
        '',
        JSON.parse(fs.readFileSync(directManifest, 'utf8'))
      )

      if (manifests.has(workspace.name)) {
        throw new Error(`Duplicate workspace name: ${workspace.name}`)
      }

      manifests.set(workspace.name, workspace)
      continue
    }

    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue
      }

      const manifestPath = path.join(directory, entry.name, 'package.json')

      if (!fs.existsSync(manifestPath)) {
        continue
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      const workspace = workspaceEntry(group, entry.name, manifest)

      if (manifests.has(workspace.name)) {
        throw new Error(`Duplicate workspace name: ${workspace.name}`)
      }

      manifests.set(workspace.name, workspace)
    }
  }

  return manifests
}

function readWorkspaceManifestsAtCommit(commit, repositoryRoot) {
  if (!/^[a-f0-9]{40}$/.test(commit ?? '')) {
    return new Map()
  }

  const files = execFileSync(
    'git',
    [
      'ls-tree',
      '-r',
      '--name-only',
      '-z',
      commit,
      '--',
      ...relationshipPolicy.workspaceRoots
    ],
    { cwd: repositoryRoot, encoding: 'utf8' }
  )
    .split('\0')
    .filter((file) =>
      relationshipPolicy.workspaceRoots.some((group) =>
        new RegExp(`^${group}/(?:[^/]+/)?package\\.json$`).test(file)
      )
    )
  const manifests = new Map()

  for (const file of files) {
    const [, group, slug] =
      file.match(/^([^/]+)\/(?:(.*?)\/)?package\.json$/) ?? []

    if (!group || relationshipPolicy.excludedRoots[group]) {
      continue
    }

    const manifest = JSON.parse(
      execFileSync('git', ['show', `${commit}:${file}`], {
        cwd: repositoryRoot,
        encoding: 'utf8'
      })
    )
    const workspace = workspaceEntry(group, slug ?? '', manifest)

    if (manifests.has(workspace.name)) {
      throw new Error(`Duplicate baseline workspace name: ${workspace.name}`)
    }

    manifests.set(workspace.name, workspace)
  }

  return manifests
}

function readCreateAppManifests(root) {
  const group = Object.keys(relationshipPolicy.excludedRoots)[0]
  const directory = path.join(root, group)

  if (!fs.existsSync(directory)) {
    return new Map()
  }

  const manifests = new Map()

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue
    }

    const manifestPath = path.join(directory, entry.name, 'package.json')

    if (!fs.existsSync(manifestPath)) {
      continue
    }

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

    if (typeof manifest.name === 'string') {
      manifests.set(manifest.name, {
        name: manifest.name,
        directory: `${group}/${entry.name}`
      })
    }
  }

  return manifests
}

function readCreateAppManifestsAtCommit(commit, repositoryRoot) {
  if (!/^[a-f0-9]{40}$/.test(commit ?? '')) {
    return new Map()
  }

  const group = Object.keys(relationshipPolicy.excludedRoots)[0]
  const files = execFileSync(
    'git',
    ['ls-tree', '-r', '--name-only', '-z', commit, '--', group],
    { cwd: repositoryRoot, encoding: 'utf8' }
  )
    .split('\0')
    .filter((file) => new RegExp(`^${group}/[^/]+/package\\.json$`).test(file))
  const manifests = new Map()

  for (const file of files) {
    const [, slug] =
      file.match(new RegExp(`^${group}/([^/]+)/package\\.json$`)) ?? []
    const manifest = JSON.parse(
      execFileSync('git', ['show', `${commit}:${file}`], {
        cwd: repositoryRoot,
        encoding: 'utf8'
      })
    )

    if (typeof manifest.name === 'string') {
      manifests.set(manifest.name, {
        name: manifest.name,
        directory: `${group}/${slug}`
      })
    }
  }

  return manifests
}

function readDocumentationDirectories(root) {
  const directory = path.join(root, 'docs')

  if (!fs.existsSync(directory)) {
    return []
  }

  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `docs/${entry.name}`)
    .sort()
}

function readDocumentationDirectoriesAtCommit(commit, repositoryRoot) {
  if (!/^[a-f0-9]{40}$/.test(commit ?? '')) {
    return []
  }

  return execFileSync('git', ['ls-tree', '-z', commit, '--', 'docs/'], {
    cwd: repositoryRoot,
    encoding: 'utf8'
  })
    .split('\0')
    .filter(Boolean)
    .filter((entry) => entry.startsWith('040000 tree '))
    .map((entry) => entry.slice(entry.indexOf('\t') + 1))
    .filter((entry) => /^docs\/[^/]+$/.test(entry))
    .sort()
}

function workspaceForPath(changedPath, manifests) {
  return [...manifests.values()]
    .filter(
      (workspace) =>
        changedPath === workspace.directory ||
        changedPath.startsWith(workspace.directory + '/')
    )
    .sort((left, right) => right.directory.length - left.directory.length)[0]
}

function patternExpression(pattern) {
  const expression = pattern
    .split(/(\*\*|\*|\{slug\})/)
    .map((part) => {
      if (part === '**') {
        return '.*'
      }

      if (part === '*') {
        return '[^/]*'
      }

      if (part === '{slug}') {
        return '([a-z0-9]+(?:-[a-z0-9]+)*)'
      }

      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('')

  return new RegExp(`^${expression}$`)
}

export function isWorkspaceLocalInput(file) {
  return (
    relationshipPolicy.workspaceLocalInputPatterns.some(
      (pattern) => matchesPattern(file, pattern).matched
    ) ||
    /^(?:apps|packages|sdk)\/[^/]+\/(?:vitest|jest)(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/.test(
      file
    )
  )
}

export function matchesPattern(changedPath, pattern) {
  const match = changedPath.match(patternExpression(pattern))

  return match ? { matched: true, slug: match[1] } : { matched: false }
}

function manifestGraph(headManifests, baseManifests) {
  const allNames = new Set([...headManifests.keys(), ...baseManifests.keys()])
  const edges = new Map()

  for (const source of ['base', 'head']) {
    const manifests = source === 'base' ? baseManifests : headManifests

    for (const workspace of manifests.values()) {
      for (const dependency of workspace.dependencies) {
        if (!allNames.has(dependency)) {
          continue
        }

        const key = `${dependency}\0${workspace.name}`
        const sources = edges.get(key) ?? new Set()

        sources.add(source)
        edges.set(key, sources)
      }
    }
  }

  return [...edges]
    .map(([key, sources]) => {
      const [dependency, consumer] = key.split('\0')

      return { dependency, consumer, sources: [...sources].sort() }
    })
    .sort((left, right) =>
      `${left.dependency}\0${left.consumer}`.localeCompare(
        `${right.dependency}\0${right.consumer}`
      )
    )
}

function digest(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

const standalonePatterns =
  relationshipPolicy.standaloneInputs.map(patternExpression)

export function projectInput(file) {
  return !standalonePatterns.some((pattern) => pattern.test(file))
}

const projectManifests = (manifests) =>
  new Map(
    [...manifests].filter(([, owner]) =>
      projectInput(owner.directory + '/package.json')
    )
  )

export function artifactImpact(paths, head, base = head, options = {}) {
  return classifyChanges(
    paths,
    head,
    base,
    options.templates,
    options.baseTemplates,
    options.docs,
    options.baseDocs,
    { baseRevision: options.baseRevision, artifactsOnly: true }
  )
}

// Only a Git-proven, byte-identical transfer of the same test to its
// browser owner can retire a removed path without a full source fallback.
export function browserContractMoves(renameRecords) {
  const fields = renameRecords.split('\0')
  const retired = new Set()

  for (let i = 0; i + 2 < fields.length; i += 3) {
    const [status, from, to] = fields.slice(i, i + 3)
    const owner = to.split('/').slice(0, 2).join('/')

    if (
      status === 'R100' &&
      to.startsWith('apps/') &&
      browserTests.has(to) &&
      from.startsWith(owner + '/') &&
      path.basename(from) === path.basename(to)
    ) {
      retired.add(from)
    }
  }

  return retired
}

function movedBrowserTests(files, root, base) {
  const tests = files.filter(
    (file) => file.startsWith('apps/') && /\.test\.[cm]?[jt]sx?$/.test(file)
  )

  if (
    !base ||
    !tests.some((file) => browserTests.has(file)) ||
    !tests.some((file) => !fs.existsSync(path.join(root, file)))
  ) {
    return new Set()
  }

  return browserContractMoves(
    execFileSync(
      'git',
      [
        'diff',
        '--no-ext-diff',
        '--name-status',
        '-z',
        '--find-renames=100%',
        '--diff-filter=R',
        base,
        '--',
        ...tests
      ],
      { cwd: root, encoding: 'utf8' }
    )
  )
}

function classifyChanges(
  changedPaths,
  headManifests,
  baseManifests = headManifests,
  createAppManifests = new Map(),
  baseCreateAppManifests = createAppManifests,
  documentationRoots = readDocumentationDirectories(process.cwd()),
  baseDocumentationRoots = documentationRoots,
  options = {}
) {
  changedPaths = changedPaths.filter(projectInput)
  headManifests = projectManifests(headManifests)
  baseManifests = projectManifests(baseManifests)
  const cadence = validationCadence(options)
  const pullRequest =
    cadence === 'change' && !options.local && !options.artifactsOnly

  const sourceOnly = pullRequest || options.sourceOnly === true

  if (
    options.e2eOnly &&
    (sourceOnly || !options.local || cadence !== 'change')
  ) {
    throw new Error('E2E preflight requires local changes')
  }

  const daily = cadence === 'daily'
  const root = options.repositoryRoot ?? process.cwd()

  const complete = ['weekly', 'release', 'full'].includes(cadence)
  const unknownPaths = []
  const scriptGroups = relationshipPolicy.repositoryScriptGroups
  const { commandInputs, changedTestTasks, declarations } =
    workspaceCommandInputs(changedPaths, baseManifests, headManifests)
  const projectInputs = isolatedProjectInputs(changedPaths, root, options)
  const contractOwners = Object.values(scriptGroups).filter(
    (group) => group.contractOnly
  )
  // Contract inputs still participate in checks on authored files. Remove them
  // before propagation, including when the same PR changes a product owner.
  const moved = movedBrowserTests(changedPaths, root, options.baseRevision)
  const productPaths = changedPaths.filter(
    (file) =>
      !relationshipPolicy.metadataInputPatterns.some(
        (pattern) => matchesPattern(file, pattern).matched
      ) &&
      !commandInputs.has(file) &&
      !moved.has(file) &&
      !browserTests.has(file) &&
      !testCadence.browserChecks.localTests.includes(file) &&
      !contractOwners.some(
        (group) =>
          group.tests.includes(file) ||
          group.patterns.some(
            (pattern) => matchesPattern(file, pattern).matched
          )
      )
  )
  const changedWorkspaceNames = new Set()
  const runtimeNames = new Set()
  const changedCreateAppDirectories = new Set()
  const allManifestViews = [headManifests, baseManifests]
  const createAppViews = [createAppManifests, baseCreateAppManifests]
  const recognizedDocumentationRoots = new Set([
    ...documentationRoots,
    ...baseDocumentationRoots
  ])
  let selectEveryWorkspace = complete
  let rootImpact = {
    workspaces: new Set(),
    rootDependencies: [],
    reasons: [],
    all: false
  }

  try {
    rootImpact = rootInputImpact(
      changedPaths,
      new Map([...baseManifests, ...headManifests]),
      { ...options, declarations }
    )
  } catch (error) {
    unknownPaths.push(error.message)
  }

  selectEveryWorkspace ||= rootImpact.all
  for (const file of changedTestTasks) {
    const owner = workspaceForPath(file, headManifests)

    changedWorkspaceNames.add(owner.name)
  }

  for (const name of rootImpact.workspaces) {
    changedWorkspaceNames.add(name)
    runtimeNames.add(name)
  }

  const isKnowledgeInput = (file) =>
    file.startsWith('domain-knowledge/') ||
    file.startsWith('apps/asyra-design/knowledge/')

  const isRuntime = (file) =>
    !projectInputs.has(file) &&
    !changedTestTasks.has(file) &&
    !rootImpact.declarationInputs?.has(file) &&
    !isTestData(file) &&
    !isWorkspaceLocalInput(file) &&
    (!file.endsWith('.md') || isKnowledgeInput(file)) &&
    !testFilePattern.test(file) &&
    !/(?:^|\/)(?:__tests__|e2e|fixtures?|__fixtures__|__mocks__|test-utils)\//.test(
      file
    ) &&
    !/^(?:apps|packages|sdk)\/[^/]+\/playwright(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/.test(
      file
    )

  for (const changedPath of productPaths) {
    if (
      ['package.json', 'yarn.lock', 'turbo.json', 'turbo.base.json'].includes(
        changedPath
      ) ||
      relationshipPolicy.contractOnlyInputs.includes(changedPath) ||
      changedPath.startsWith('.yarn/patches/')
    ) {
      continue
    }

    if (
      relationshipPolicy.registeredScriptTests.includes(changedPath) &&
      changedPath.startsWith('docs/ai/')
    ) {
      continue
    }

    if (relationshipPolicy.sharedInputPaths.includes(changedPath)) {
      selectEveryWorkspace = true
      continue
    }

    // Plans, source-map metadata and README prose are not runtime dependency changes.
    if (
      changedPath.endsWith('.md') &&
      !isKnowledgeInput(changedPath) &&
      !changedPath.startsWith('docs/public/') &&
      !changedPath.startsWith('apps/asyra-framework-site/') &&
      (allManifestViews.some((view) => workspaceForPath(changedPath, view)) ||
        createAppViews.some((view) => workspaceForPath(changedPath, view)) ||
        changedPath.startsWith('docs/ai/') ||
        changedPath.startsWith('.changeset/') ||
        relationshipPolicy.rootDocumentationPaths.includes(changedPath))
    ) {
      continue
    }

    const workspace = allManifestViews
      .map((view) => workspaceForPath(changedPath, view))
      .find(Boolean)

    if (workspace) {
      changedWorkspaceNames.add(workspace.name)
      if (isRuntime(changedPath)) {
        runtimeNames.add(workspace.name)
      }

      continue
    }

    const createApp = createAppViews
      .map((view) => workspaceForPath(changedPath, view))
      .find(Boolean)

    if (createApp) {
      changedCreateAppDirectories.add(createApp.directory)
      continue
    }

    let matched = false

    for (const rule of relationshipPolicy.workspaceInputRules) {
      const match = matchesPattern(changedPath, rule.pattern)

      if (!match.matched) {
        continue
      }

      const directory = rule.workspaceDirectory.replace('{slug}', match.slug)
      const owner = [...headManifests.values()].find(
        (entry) => entry.directory === directory
      )

      if (!owner) {
        unknownPaths.push(
          `Unresolved CI input consumer: ${changedPath} -> ${directory}`
        )
      } else {
        changedWorkspaceNames.add(owner.name)
        runtimeNames.add(owner.name)
      }

      matched = true
    }

    if (matched) {
      continue
    }

    if (
      Object.values(relationshipPolicy.repositoryScriptGroups).some(
        (group) =>
          group.ownsInputs &&
          group.patterns.some(
            (pattern) => matchesPattern(changedPath, pattern).matched
          )
      ) ||
      relationshipPolicy.internalDocumentationAssetPatterns.some(
        (pattern) => matchesPattern(changedPath, pattern).matched
      ) ||
      relationshipPolicy.rootDocumentationPaths.includes(changedPath) ||
      /^(?:scripts|\.github|\.changeset|agents|\.codex|\.antigravity|release-configs)\//.test(
        changedPath
      ) ||
      /^(?:eslint\.config\.[cm]?js|turbo(?:\.base)?\.json|\.gitattributes|\.gitignore|\.prettierignore|\.env\.example)$/.test(
        changedPath
      )
    ) {
      continue
    }

    if (
      changedPath.startsWith('docs/') &&
      (recognizedDocumentationRoots.has(
        changedPath.split('/').slice(0, 2).join('/')
      ) ||
        /^docs\/[^/]+$/.test(changedPath)) &&
      changedPath.endsWith('.md')
    ) {
      continue
    }

    unknownPaths.push(changedPath)
  }

  const dependencyEdges = manifestGraph(headManifests, baseManifests)
  const propagatedNames = new Set(runtimeNames)
  const affectedNames = new Set(changedWorkspaceNames)

  if (daily) {
    for (const { name, directory } of headManifests.values()) {
      if (
        testCadence.workspaces.daily.some(
          (pattern) => matchesPattern(directory, pattern).matched
        )
      ) {
        affectedNames.add(name)
        propagatedNames.add(name)
      }
    }
  }

  if (selectEveryWorkspace) {
    for (const name of headManifests.keys()) {
      affectedNames.add(name)
      propagatedNames.add(name)
    }
  }

  let changed = true

  while (changed) {
    changed = false
    for (const { dependency, consumer } of dependencyEdges) {
      if (propagatedNames.has(dependency) && !propagatedNames.has(consumer)) {
        propagatedNames.add(consumer)
        affectedNames.add(consumer)
        changed = true
      }
    }
  }

  const affectedWorkspaces = [...headManifests.values()]
    .filter(({ name }) => affectedNames.has(name))
    .sort((left, right) => left.name.localeCompare(right.name))

  // Product evidence follows runtime consumers. The verifier itself has
  // command and registry tests on changes and runs every App on a schedule.
  const productionApps = []
  const postMergeApps = []

  for (const app of ARTIFACT_APPS) {
    const workspace = affectedWorkspaces.find(
      (w) => w.directory === app.root && propagatedNames.has(w.name)
    )
    const direct =
      workspace &&
      (daily ||
        rootImpact.workspaces.has(workspace.name) ||
        productPaths.some(
          (file) =>
            file.startsWith(workspace.directory + '/') && isRuntime(file)
        ))

    if (
      daily
        ? testCadence.production.daily.includes(app.id)
        : selectEveryWorkspace || direct
    ) {
      if (sourceOnly) {
        postMergeApps.push(app.id)
      } else {
        productionApps.push(app.id)
      }
    } else if (cadence === 'change' && workspace) {
      postMergeApps.push(app.id)
    }
  }

  // Stop at the shared dependency graph. Main never plans PR tests or commands.
  if (options.artifactsOnly) {
    if (cadence !== 'change' || unknownPaths.length) {
      throw new Error(
        'Unresolved main artifact selection - ' + unknownPaths.join(', ')
      )
    }

    return { apps: productionApps, postMergeApps }
  }

  for (const workspace of affectedWorkspaces) {
    if (workspace.contentOnly) {
      continue
    }

    if (!workspace.buildTask) {
      unknownPaths.push(
        `Workspace has no canonical build task: ${workspace.name}`
      )
    }

    if (!workspace.testTask) {
      unknownPaths.push(
        `Workspace has no canonical CI test task: ${workspace.name}`
      )
    }
  }

  // Only a path present in the verified base and absent in this checkout
  // can retire. A missing or unregistered new proof is a planning failure.
  const missing = changedPaths.filter(
    (file) => file.includes('/e2e/') && !fs.existsSync(path.join(root, file))
  )
  const deletedPaths = new Set(
    options.deletedPaths ??
      (missing.length && /^[a-f0-9]{40}$/.test(options.baseRevision ?? '')
        ? execFileSync(
            'git',
            [
              'ls-tree',
              '-r',
              '--name-only',
              '-z',
              options.baseRevision,
              '--',
              ...missing
            ],
            { cwd: root, encoding: 'utf8' }
          )
            .split('\0')
            .filter(Boolean)
        : [])
  )
  const browser = browserPlanner({
    root,
    cadence,
    policy: relationshipPolicy,
    matchesPattern,
    unknownPaths,
    head: headManifests,
    base: baseManifests,
    changedPaths: productPaths,
    deletedPaths,
    isRuntime
  })
  const workspaceMatrix = affectedWorkspaces
    .filter((workspace) => workspace.buildTask && workspace.testTask)
    .map(({ name, directory, buildTask, lintTask, testTask, e2eTask }) => {
      const dependencyOwners = new Set([name])
      let expanded = true

      while (expanded) {
        expanded = false
        for (const { dependency, consumer } of dependencyEdges) {
          if (
            dependencyOwners.has(consumer) &&
            !dependencyOwners.has(dependency)
          ) {
            dependencyOwners.add(dependency)
            expanded = true
          }
        }
      }

      const ownerPaths = productPaths.filter((changedPath) => {
        const pathOwner = allManifestViews
          .map((manifests) => workspaceForPath(changedPath, manifests))
          .find(Boolean)

        if (pathOwner) {
          return (
            pathOwner.name === name ||
            (dependencyOwners.has(pathOwner.name) && isRuntime(changedPath))
          )
        }

        return relationshipPolicy.workspaceInputRules.some((rule) => {
          const matched = matchesPattern(changedPath, rule.pattern)

          return (
            matched.matched &&
            rule.workspaceDirectory.replace('{slug}', matched.slug) ===
              directory
          )
        })
      })
      const manifestPath = directory + '/package.json'

      if (changedTestTasks.has(manifestPath)) {
        ownerPaths.push(manifestPath)
      }

      // Partition each input before combining owners. An unrelated browser
      // file must never turn a targeted source edit into a full-suite fallback.
      const sourcePaths = ownerPaths.filter(
        (file) =>
          !browserSource(file) &&
          !file.startsWith(directory + '/e2e/') &&
          !file.startsWith(directory + '/__tests__/e2e/') &&
          !file.startsWith(directory + '/playwright.') &&
          !file.startsWith(directory + '/e2e.') &&
          !file.includes('.browser.spec.')
      )
      const e2eOnlyInputs = ownerPaths.length > 0 && !sourcePaths.length
      const unitPaths = sourcePaths.filter(
        (file) => !manualWorkspaceTests.has(file) && !projectInputs.has(file)
      )
      const relatedInputs = unitPaths.filter(
        (changedPath) =>
          isVitestRelatedInput(changedPath) &&
          fs.existsSync(path.join(process.cwd(), changedPath))
      )
      const relatedInputsAreConsumerOwned = ownerPaths.every((changedPath) => {
        const pathOwner = allManifestViews
          .map((manifests) => workspaceForPath(changedPath, manifests))
          .find(Boolean)

        return pathOwner?.name === name
      })
      const onlyDocumentation =
        sourcePaths.length > 0 &&
        sourcePaths.every((changedPath) => /\.(?:md|mdx)$/.test(changedPath))
      const sharedOwnerInput =
        daily ||
        rootImpact.workspaces.has(name) ||
        selectEveryWorkspace ||
        complete
      const testRunner = headManifests.get(name)?.testRunner
      const lintCommand = headManifests.get(name)?.manifest?.scripts?.lint
      // Keep independent commands. On changes the shared check owns ESLint.
      const sharedLint =
        lintTask === 'eslint' ||
        /^(?:eslint|node [^ ]*eslint\/bin\/eslint\.js|yarn --cwd \.\.\/\.\. eslint)(?: [\w*./-]+)*$/.test(
          lintSelectors(lintCommand)
        )
      let lintSelection = {
        mode: 'full',
        inputs: [],
        reason: sharedOwnerInput ? 'shared-input' : 'affected-workspace-owner'
      }

      if (!sharedOwnerInput && onlyDocumentation) {
        lintSelection = {
          mode: 'not-selected',
          inputs: [],
          reason: 'documentation-only'
        }
      } else if (cadence === 'change' && sharedLint) {
        lintSelection = {
          mode: 'not-selected',
          inputs: [],
          reason: 'shared-file-lint'
        }
      }

      let testSelection

      if (sharedOwnerInput) {
        testSelection = { mode: 'full', inputs: [], reason: 'shared-input' }
      } else if (sourcePaths.length && !unitPaths.length) {
        testSelection = {
          mode: 'not-selected',
          inputs: [],
          reason: sourcePaths.every((file) => projectInputs.has(file))
            ? 'build-only'
            : 'explicit-environment'
        }
      } else if (e2eOnlyInputs) {
        testSelection = {
          mode: 'not-selected',
          inputs: [],
          reason: 'separate-e2e-owner'
        }
      } else if (onlyDocumentation) {
        testSelection = {
          mode: 'not-selected',
          inputs: [],
          reason: 'documentation-only'
        }
      } else if (
        relatedInputs.length > 0 &&
        relatedInputs.length === unitPaths.length &&
        testRunner &&
        relatedInputsAreConsumerOwned
      ) {
        testSelection = {
          mode: 'related',
          inputs: relatedInputs.sort(),
          reason: 'Vitest related-file graph',
          runner: testRunner
        }
      } else {
        testSelection = {
          mode: 'full',
          inputs: [],
          reason: 'owner-input-or-runner-unresolved'
        }
      }

      if (
        cadence === 'change' &&
        !options.e2eOnly &&
        testCadence.workspaces.suites[directory]
      ) {
        try {
          testSelection = selectSuites(
            root,
            headManifests.get(name),
            unitPaths,
            testSelection,
            sharedOwnerInput,
            changedTestTasks.has(manifestPath)
              ? baseManifests.get(name)?.manifest.scripts
              : undefined
          )
        } catch (error) {
          unknownPaths.push(error.message)
        }
      }

      const supervised = relationshipPolicy.supervisedTestOwners?.[directory]
      let profileSelection

      if (supervised) {
        const upstreamSourcePaths = new Set(
          ownerPaths.filter((input) => {
            const owner = workspaceForPath(input, headManifests)

            return (
              owner &&
              owner.name !== name &&
              input.startsWith(`${owner.directory}/src/`) &&
              isVitestRelatedInput(input) &&
              isRuntime(input)
            )
          })
        )
        const impact = selectTestImpact(
          options.repositoryRoot ?? process.cwd(),
          directory,
          !sharedOwnerInput && (e2eOnlyInputs || onlyDocumentation)
            ? []
            : sourcePaths
                .filter((file) => !projectInputs.has(file))
                .filter(
                  (file) =>
                    !['unchanged-manifest', 'additive-exports'].includes(
                      browser.manifestChanges.get(file)
                    ) || file.startsWith(directory + '/')
                ),
          sharedOwnerInput,
          {
            sourcePaths: upstreamSourcePaths,
            workspaces: headManifests
          }
        )

        if (supervised.profileCommand) {
          profileSelection = {
            files:
              cadence === 'change'
                ? impact.profiles.filter((file) =>
                    ownerPaths.includes(directory + '/' + file)
                  )
                : impact.profiles,
            reason: cadence === 'change' ? 'edited-profiles' : impact.reason,
            command: supervised.profileCommand
          }
        }

        const selectedTests = supervisedFiles(
          directory,
          cadence,
          changedPaths,
          supervised.profileCommand
            ? impact.ordinary
            : [...impact.ordinary, ...impact.profiles].sort()
        )

        if (
          impact.reason !== 'full-owner-input' ||
          requiresSupervisedFiles(directory, cadence)
        ) {
          testSelection = {
            mode: selectedTests.length ? 'files' : 'not-selected',
            inputs: selectedTests,
            reason: impact.reason,
            ...(selectedTests.length
              ? {
                  runner: {
                    command: supervised.task,
                    ...(supervised.argumentStyle
                      ? { argumentStyle: supervised.argumentStyle }
                      : {})
                  }
                }
              : {})
          }
        }
      }

      if (
        cadence === 'change' &&
        !options.e2eOnly &&
        testCadence.workspaces.direct[directory]
      ) {
        testSelection = selectDirectTests(
          root,
          headManifests.get(name),
          unitPaths,
          testSelection,
          sharedOwnerInput
        )
      }

      const skipBrowser = {
        mode: 'not-selected',
        inputs: [],
        reason: 'local-before-pr'
      }

      if (sourceOnly && browserConsumers.has(directory)) {
        testSelection = skipBrowser
      }

      if (options.e2eOnly) {
        lintSelection = {
          mode: 'not-selected',
          inputs: [],
          reason: 'local-e2e-only'
        }
        if (!browserConsumers.has(directory)) {
          testSelection = lintSelection
        }
      }

      let isolated

      if (
        !sourceOnly &&
        cadence === 'change' &&
        relationshipPolicy.isolatedBrowserProofs[directory]
      ) {
        const sourceInputs = ownerPaths.filter((input) => {
          const owner = workspaceForPath(input, headManifests)

          return (
            owner &&
            input.startsWith(owner.directory + '/src/') &&
            isRuntime(input) &&
            isVitestRelatedInput(input) &&
            browser.needsIsolatedProofs(input) &&
            fs.existsSync(path.join(root, input))
          )
        })

        try {
          isolated = selectUpstreamBrowserProofs(
            directory,
            sourceInputs,
            headManifests,
            root,
            browser.inventory(directory)
          )
        } catch (error) {
          unknownPaths.push(error.message)
        }
      }

      const e2eSelection = sourceOnly
        ? skipBrowser
        : browser.workspace(
            directory,
            ownerPaths,
            e2eTask,
            sharedOwnerInput,
            isolated
          )

      return {
        name,
        directory,
        inputPaths: [
          ...new Set([
            ...ownerPaths,
            ...(rootImpact.workspaces.has(name)
              ? changedPaths.filter(
                  (file) =>
                    file === 'yarn.lock' ||
                    file === 'package.json' ||
                    file.startsWith('.yarn/patches/') ||
                    file.startsWith('turbo')
                )
              : []),
            ...(selectEveryWorkspace
              ? changedPaths.filter(
                  (file) =>
                    relationshipPolicy.sharedInputPaths.includes(file) ||
                    file === 'package.json' ||
                    file.startsWith('turbo')
                )
              : [])
          ])
        ].sort(),
        buildTask,
        lintTask,
        lintSelection,
        testTask,
        testSelection,
        ...(profileSelection ? { profileSelection } : {}),
        e2eTask,
        e2eSelection,
        artifactId: crypto
          .createHash('sha256')
          .update(name)
          .digest('hex')
          .slice(0, 16)
      }
    })

  if (sourceOnly && workspaceMatrix.length) {
    const rootFile = path.join(root, 'package.json')
    const rootManifest = fs.existsSync(rootFile)
      ? JSON.parse(fs.readFileSync(rootFile, 'utf8'))
      : {}

    unknownPaths.push(
      ...forbiddenBrowserCommands(headManifests, workspaceMatrix, rootManifest)
    )
  }

  const bimLandmarks = sourceOnly
    ? []
    : partitionLandmarkProofs(workspaceMatrix, cadence)
  const bimBrowser = sourceOnly
    ? { files: [], shards: [] }
    : partitionBimBrowser(workspaceMatrix, cadence)

  if (options.e2eOnly) {
    selectLocalSmoke(workspaceMatrix, bimBrowser, bimLandmarks, isRuntime)
  }

  const profileDirectory =
    relationshipPolicy.fieldscopeProfilesWorkspaceDirectory
  const fieldscopeProfileCommand =
    relationshipPolicy.supervisedTestOwners[profileDirectory].profileCommand
  let fieldscopeProfileFiles =
    workspaceMatrix.find((w) => w.directory === profileDirectory)
      ?.profileSelection?.files ?? []
  const fieldscopeProfileGroups = { heavy: [], source: [], remaining: [] }

  if (fieldscopeProfileFiles.length) {
    const inventory = JSON.parse(
      execFileSync(
        fieldscopeProfileCommand[0],
        [...fieldscopeProfileCommand.slice(1), '--list'],
        { cwd: options.repositoryRoot ?? process.cwd(), encoding: 'utf8' }
      )
    )

    if (daily || cadence === 'change') {
      fieldscopeProfileFiles = fieldscopeProfileFiles.filter((file) =>
        testCadence.profiles.daily.some((group) =>
          inventory[group].includes(file)
        )
      )
      const owner = workspaceMatrix.find(
        (entry) => entry.directory === profileDirectory
      )

      owner.profileSelection.files = fieldscopeProfileFiles
      if (daily) {
        owner.profileSelection.reason = 'daily standard profiles'
      }
    }

    for (const group of Object.keys(fieldscopeProfileGroups)) {
      fieldscopeProfileGroups[group] = inventory[group].filter((file) =>
        fieldscopeProfileFiles.includes(file)
      )
    }

    const assigned = Object.values(fieldscopeProfileGroups).flat().sort()

    if (
      JSON.stringify(assigned) !==
      JSON.stringify([...fieldscopeProfileFiles].sort())
    ) {
      throw new Error('Profile selection is not exactly partitioned')
    }
  }

  const changedNames = [...changedWorkspaceNames].sort()
  const affectedNamesInHead = affectedWorkspaces.map(({ name }) => name)
  const frameworkPackages = affectedWorkspaces
    .filter(({ group }) => group === 'packages')
    .map(({ name }) => name)

  const createAppPackages = [...new Set(changedCreateAppDirectories)].sort()

  if (createAppPackages.length === 0) {
    const currentCreateAppPaths = [...createAppManifests.values()].map(
      ({ directory }) => directory
    )
    const baseCreateAppPaths = [...baseCreateAppManifests.values()].map(
      ({ directory }) => directory
    )

    for (const changedPath of changedPaths) {
      for (const directory of [
        ...currentCreateAppPaths,
        ...baseCreateAppPaths
      ]) {
        if (changedPath.startsWith(directory + '/')) {
          changedCreateAppDirectories.add(directory)
        }
      }
    }
  }

  const resolvedCreateAppPackages = [
    ...new Set(changedCreateAppDirectories)
  ].sort()
  const workspaceGraph = [...headManifests.values()]
    .map(
      ({
        name,
        directory,
        group,
        contentOnly,
        buildTask,
        lintTask,
        testTask,
        e2eTask,
        dependencies
      }) => ({
        name,
        directory,
        group,
        ...(contentOnly ? { contentOnly: true } : {}),
        buildTask,
        lintTask,
        testTask,
        e2eTask,
        dependencies: [...dependencies]
          .filter((dependency) => headManifests.has(dependency))
          .sort()
      })
    )
    .sort((left, right) => left.name.localeCompare(right.name))
  const designPlan = sourceOnly
    ? {
        selected: [],
        functionalFiles: [],
        functionalCases: [],
        functionalMode: 'not-selected'
      }
    : browser.designPlan()
  const e2eSuites = designPlan.selected
  const commandGroups = Object.entries(scriptGroups).filter(
    ([, group]) => group.commands
  )
  const directories = new Set(
    [...headManifests.values(), ...baseManifests.values()].map(
      (w) => w.directory
    )
  )
  const rootShortcuts =
    rootImpact.changedScripts?.filter((key) =>
      isWorkspaceShortcut(key, directories)
    ) ?? []

  if (rootShortcuts.length) {
    commandGroups.push(
      ['workspaceGraph', { commands: rootShortcuts }],
      ['validationInventory', { commands: rootShortcuts }]
    )
  }

  const registeredScriptsOnly =
    rootImpact.onlyScripts &&
    rootImpact.changedScripts.every((command) =>
      commandGroups.some(([, group]) => group.commands.includes(command))
    )
  const graphInputs = new Set()
  const selectedGroups = new Set()
  const directTests = new Set()
  const publicSources = new Set(
    JSON.parse(
      fs.readFileSync(
        path.join(scriptDirectory, '../docs/public/content-manifest.json'),
        'utf8'
      )
    ).pages.flatMap((page) => page.sources)
  )
  const skillSources = new Set(
    bundleInputPaths(path.join(scriptDirectory, '..'))
  )

  for (const file of changedPaths) {
    if (publicSources.has(file)) {
      selectedGroups.add('publicSources')
      if (file.startsWith('packages/') && file.endsWith('/package.json')) {
        selectedGroups.add('publicPackageReference')
      }
    }

    if (
      pullRequest &&
      file.startsWith('apps/') &&
      (file.includes('/e2e/') || file.includes('.browser.spec.'))
    ) {
      selectedGroups.add('testInventory')
    }

    if (testCadence.browserChecks.localTests.includes(file)) {
      selectedGroups.add('cadenceInventory')
    }

    for (const group of declarations.get(file)?.groups ?? []) {
      selectedGroups.add(group)
    }

    if (
      manualWorkspaceTests.has(file) ||
      commandInputs.has(file) ||
      declarations.has(file)
    ) {
      selectedGroups.add('validationInventory')
    }

    if (commandInputs.has(file)) {
      const after = workspaceForPath(file, headManifests)
      const before = workspaceForPath(file, baseManifests)

      if (
        JSON.stringify(Object.keys(after.manifest.scripts).sort()) !==
        JSON.stringify(Object.keys(before.manifest.scripts).sort())
      ) {
        selectedGroups.add('workspaceIndex')
      }

      for (const group of commandInputs.get(file)) {
        selectedGroups.add(group)
      }

      continue
    }

    if (file === 'package.json' && registeredScriptsOnly) {
      if (rootShortcuts.length) {
        graphInputs.add(file)
      }

      for (const [id, group] of commandGroups) {
        if (
          rootImpact.changedScripts.some((command) =>
            group.commands.includes(command)
          )
        ) {
          selectedGroups.add(id)
        }
      }

      continue
    }

    if (skillSources.has(file)) {
      selectedGroups.add('developerAgent')
    }

    if (relationshipPolicy.registeredScriptTests.includes(file)) {
      directTests.add(file)
      continue
    }

    for (const [id, group] of Object.entries(scriptGroups)) {
      if (
        !group.patterns.some((pattern) => matchesPattern(file, pattern).matched)
      ) {
        continue
      }

      if (
        id === 'buildExecution' &&
        file === 'turbo.json' &&
        rootImpact.detachedTurboOnly
      ) {
        continue
      }

      if (id === 'publicApiInputs' && testFilePattern.test(file)) {
        continue
      }

      selectedGroups.add(id)
      if (id === 'workspaceGraph') {
        graphInputs.add(file)
      }

      if (
        (file.endsWith('.md') &&
          !relationshipPolicy.contractOnlyInputs.includes(file)) ||
        (group.contractOnly && file.startsWith('docs/public/generated/'))
      ) {
        break
      }
    }
  }

  const uniquePaths = [...new Set(changedPaths)].sort()
  const repositoryScriptsRequired = complete

  for (const [id, group] of Object.entries(scriptGroups)) {
    if (
      group.dependencies?.some((name) =>
        rootImpact.rootDependencies.includes(name)
      )
    ) {
      selectedGroups.add(id)
    }
  }

  if (selectedGroups.has('workspaceGraph')) {
    selectedGroups.add('workspaceIndex')
  }

  const repositoryScriptTests = daily
    ? scriptSelection.dailyTests
    : [
        ...new Set([
          ...directTests,
          ...[...selectedGroups].flatMap((id) => scriptGroups[id].tests)
        ])
      ]
        .filter(
          (file) =>
            !browserTests.has(file) &&
            !relationshipPolicy.namingTests.includes(file)
        )
        .sort()
  let repositoryScriptsMode = 'not-selected'
  let repositoryScriptsReason = 'no-script-owner-inputs'

  if (repositoryScriptTests.length) {
    repositoryScriptsMode = 'files'
    repositoryScriptsReason = daily
      ? 'daily-contracts'
      : 'registered-input-contracts'
  }

  if (repositoryScriptsRequired) {
    repositoryScriptsMode = 'full'
    repositoryScriptsReason = 'scheduled-or-full-validation'
  }

  const frameworkDeclarationsRequired = daily || repositoryScriptsRequired
  const frameworkDeclarationTasks = workspaceGraph
    .filter(
      ({ group }) => frameworkDeclarationsRequired && group === 'packages'
    )
    .map(({ name, buildTask }) => ({ workspace: name, task: buildTask }))
  const guards = sharedGuards({
    productPaths,
    graphInputs,
    uniquePaths,
    complete: daily || complete,
    rootImpact,
    relationshipPolicy,

    afterOwner: (file) =>
      workspaceForPath(file, headManifests) ??
      workspaceForPath(file, createAppManifests),

    beforeOwner: (file) =>
      workspaceForPath(file, baseManifests) ??
      workspaceForPath(file, baseCreateAppManifests),

    isSource: (file) => sourceExtensions.has(path.extname(file))
  })
  const executionPlan = {
    cadence,
    ...(options.local && (cadence === 'change' || options.sourceOnly)
      ? { localOnly: true }
      : {}),
    version: 1,
    mode: complete ? 'full' : 'incremental',
    changedPaths: [...changedPaths].sort(),
    unknownRelations: [...new Set(unknownPaths)].sort(),
    checks: {
      ...guards,
      repositoryScripts: {
        mode: repositoryScriptsMode,
        command: 'test:scripts:ci',
        ...(repositoryScriptsMode === 'files'
          ? { tests: repositoryScriptTests }
          : {}),
        inputs: uniquePaths,
        reason: repositoryScriptsReason
      },
      frameworkDeclarations: {
        mode: frameworkDeclarationsRequired ? 'full' : 'not-selected',
        tasks: frameworkDeclarationTasks,
        reason: frameworkDeclarationsRequired
          ? 'scheduled-framework-build'
          : 'no-declaration-owner-inputs'
      },
      workspaces: workspaceMatrix.map(
        ({
          name,
          directory,
          buildTask,
          lintTask,
          lintSelection,
          testTask,
          testSelection,
          e2eTask,
          e2eSelection
        }) => ({
          workspace: name,
          directory,
          lintTask,
          lint: lintSelection,
          buildTask,
          testTask,
          reason: changedWorkspaceNames.has(name)
            ? 'direct-owner-input'
            : 'shared-or-transitive-consumer',
          tests: testSelection,
          e2eTask: e2eTask ?? null,
          e2e: e2eSelection
        })
      ),
      e2e: {
        selected: e2eSuites,
        discovery: sourceOnly
          ? []
          : Object.entries(relationshipPolicy.browserCadence.discovery)
              .filter(
                ([test, rule]) =>
                  cadence !== 'change' ||
                  changedPaths.some(
                    (file) =>
                      file === test ||
                      file === discoveryEntry ||
                      file === discoveryRunner(test).input ||
                      rule.patterns.some(
                        (pattern) => matchesPattern(file, pattern).matched
                      )
                  )
              )
              .map(([test]) => test)
              .sort(),
        bimLandmarks,
        ...bimHardwareSelection(changedPaths, cadence),
        bimBrowser,
        functionalFiles: designPlan.functionalFiles,
        functionalMode: designPlan.functionalMode,
        functionalCases: designPlan.functionalCases,
        decisions: browser.decisions,
        notSelected: relationshipPolicy.e2eSuites
          .map(({ id }) => id)
          .filter((id) => !e2eSuites.includes(id)),
        workspaces: workspaceMatrix
          .filter(({ e2eSelection }) => e2eSelection.mode !== 'not-selected')
          .map(({ name, directory, e2eTask, e2eSelection }) => ({
            workspace: name,
            directory,
            task: e2eTask,
            selection: e2eSelection
          })),
        reason: e2eSuites.length ? 'declared-suite-inputs' : 'no-suite-inputs'
      }
    }
  }

  executionPlan.checks.productionArtifacts = {
    postMergeApps,
    apps: productionApps,
    bim: bimArtifact(productionApps, cadence),
    inputs: productPaths.filter(
      (file) => !file.endsWith('.md') || file.startsWith('docs/public/')
    )
  }
  const relationshipMap = {
    version: 1,
    workspaceRoots: [...relationshipPolicy.workspaceRoots],
    documentationRoots: [...recognizedDocumentationRoots].sort(),
    excludedRoots: relationshipPolicy.excludedRoots,
    workspaceGraph,
    dependencyEdges,
    rootInputReasons: rootImpact.reasons,
    ...(rootImpact.focusedInstallInputs && {
      focusedInstallInputs: rootImpact.focusedInstallInputs
    }),
    commandOnlyManifests: [
      ...commandInputs.keys(),
      ...(registeredScriptsOnly ? ['package.json'] : [])
    ].sort(),
    productionApps,
    frameworkDeclarationTasks,
    changedWorkspaceNames: changedNames,
    affectedWorkspaceNames: affectedNamesInHead,
    workspaceMatrix,
    executionPlan,
    fieldscopeProfileFiles,
    fieldscopeProfileCommand,
    fieldscopeProfileGroups,
    fieldscopeProfilesRequired: fieldscopeProfileFiles.length > 0,
    sharedValidationRequired: scriptSelection.needsSharedValidation(
      executionPlan,
      resolvedCreateAppPackages
    ),
    createAppPackages: resolvedCreateAppPackages,
    designE2ERequired: e2eSuites.length > 0,
    unknownPaths: [...new Set(unknownPaths)].sort()
  }

  return {
    relationshipMap,
    relationshipMapDigest: digest(relationshipMap),
    affectedWorkspaces: affectedNamesInHead,
    workspaceMatrix,
    executionPlan,
    workspaceGroups: [
      ...new Set(affectedWorkspaces.map(({ group }) => group))
    ].sort(),
    frameworkPackages,
    createAppPackages: resolvedCreateAppPackages,
    designE2ERequired: relationshipMap.designE2ERequired,
    unknownPaths: relationshipMap.unknownPaths
  }
}

function loadChangedPaths(base, head, root = process.cwd()) {
  if (/^0{40}$/.test(base ?? '')) {
    return []
  }

  if (
    !/^[a-f0-9]{40}$/.test(base ?? '') ||
    !/^[a-f0-9]{40}$/.test(head ?? '')
  ) {
    throw new Error('CI scope requires full base and head commit identities')
  }

  return execFileSync(
    'git',
    ['diff', '--no-renames', '--name-only', '-z', base, head, '--'],
    { cwd: root, encoding: 'utf8' }
  )
    .split('\0')
    .filter(Boolean)
}

function workflowScheduling(classification) {
  requireHostedPlan(classification.executionPlan)
  const checks = {}

  for (const name of [
    'securityAudit',
    'dependencyValidation',
    'turboValidation',
    'frameworkDeclarations'
  ]) {
    checks[name] = { mode: classification.executionPlan.checks[name].mode }
  }

  const plan = classification.executionPlan
  const sharedInstall = classification.createAppPackages.length
    ? 'project'
    : scriptSelection.sharedInstall(plan)

  const resources = workspaceResources(classification.relationshipMap)

  return {
    workspaceBuilds: classification.unknownPaths.length ? [] : resources.builds,
    workspaceInstall: resources.install,
    workspaceBuildCheckout: resources.buildCheckout,
    sharedInstall,
    toolWorkspaces:
      sharedInstall === 'tools' ? scriptSelection.toolWorkspaces(plan) : [],
    sourceCheckout:
      plan.cadence === 'change' &&
      !classification.createAppPackages.length &&
      !plan.changedPaths.some((file) => file.startsWith('assets/')),
    workspaceMatrix: classification.unknownPaths.length
      ? []
      : classification.workspaceMatrix
          .filter((w) => !resources.combined || w.name === resources.combined)
          .sort((a, b) => resources.priority(b) - resources.priority(a))
          .map((workspace) => ({
            combined: Boolean(resources.combined),
            name: workspace.name,
            directory: workspace.directory,
            checkout: resources.checkout(workspace.name),
            artifactId: workspace.artifactId,
            e2eSelection: { mode: workspace.e2eSelection.mode }
          })),
    executionPlan: { checks }
  }
}

function sourceReviewInput(file) {
  return (
    projectInput(file) &&
    (/\.(?:[cm]?[jt]sx?|sh|py)$/.test(file) ||
      /(?:^|\/)(?:package\.json|test-cadence\.json|ci-relationships\.json|turbo(?:\.base)?\.json)$/.test(
        file
      ) ||
      file.startsWith('.github/workflows/'))
  )
}

export function parserInstall(paths, cadence, directories, manifest) {
  if (cadence !== 'change') {
    return 'project'
  }

  if (
    !paths.some(sourceReviewInput) &&
    !requiresSuiteParser(paths.filter(projectInput)) &&
    !requiresTestParser(
      paths.filter(projectInput),
      Object.keys(relationshipPolicy.supervisedTestOwners),
      directories
    )
  ) {
    return 'none'
  }

  // Focus can execute workspace lifecycle scripts. Use the immutable skip-build
  // install for changes to resolution inputs or a root lifecycle hook.
  if (
    paths.some(
      (file) =>
        /(^|\/)package\.json$/.test(file) ||
        ['yarn.lock', '.yarnrc.yml'].includes(file) ||
        file.startsWith('.yarn/')
    ) ||
    ['preinstall', 'install', 'postinstall'].some(
      (hook) => manifest.scripts?.[hook]
    )
  ) {
    return 'project'
  }

  return 'tools'
}

async function main() {
  const root = process.cwd()
  const base = process.env.CI_SCOPE_BASE
  const head = process.env.CI_SCOPE_HEAD
  const cadence = workflowCadence(process.env)
  const diffBase = process.env.CI_SCOPE_DIFF_BASE ?? base
  // The candidate SHA identifies the author. Both parser and planner see the
  // exact integrated tree that the jobs build, including merge resolutions.
  const integration = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8'
  }).trim()
  const changedPaths = loadChangedPaths(diffBase, integration)

  if (process.argv.includes('--parser-install')) {
    process.stdout.write(
      parserInstall(
        changedPaths,
        cadence,
        [...readWorkspaceManifests(root).values()].map(
          (owner) => owner.directory
        ),
        JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
      )
    )

    return
  }

  const classification = classifyChanges(
    changedPaths,
    readWorkspaceManifests(root),
    readWorkspaceManifestsAtCommit(diffBase, root),
    readCreateAppManifests(root),
    readCreateAppManifestsAtCommit(diffBase, root),
    readDocumentationDirectories(root),
    readDocumentationDirectoriesAtCommit(diffBase, root),
    {
      cadence,
      baseRevision: diffBase,
      repositoryRoot: root
    }
  )

  // Complete the import and subprocess check before publishing any job matrix.
  if (
    cadence === 'change' &&
    changedPaths.some(sourceReviewInput) &&
    !classification.unknownPaths.length
  ) {
    const { requireSourceBoundary } =
      await import('./ci/source-test-boundary.mjs')

    requireSourceBoundary(classification)
  }

  const evidence = {
    version: 2,
    identity: {
      repository: process.env.GITHUB_REPOSITORY ?? 'local',
      base,
      head,
      integration,
      run: process.env.GITHUB_RUN_ID ?? 'local',
      attempt: process.env.GITHUB_RUN_ATTEMPT ?? 'local'
    },
    ...classification
  }
  const summary = process.env.GITHUB_STEP_SUMMARY

  if (summary) {
    const { cadence, checks } = classification.executionPlan
    const functional =
      checks.e2e.functionalMode === 'related'
        ? checks.e2e.functionalFiles.length
        : checks.e2e.functionalMode

    fs.appendFileSync(
      summary,
      [
        '## Validation scope - ' + cadence,
        '',
        'Candidate - ' + head,
        'Workspaces - ' + classification.workspaceMatrix.length,
        'Browser suites - ' + (checks.e2e.selected.join(', ') || 'none'),
        'Design functional files - ' + functional,
        'Design individually selected journeys - ' +
          checks.e2e.functionalCases.length,
        'Production integration on main - ' +
          (checks.productionArtifacts.postMergeApps.join(', ') || 'none'),
        'Unresolved inputs - ' + classification.unknownPaths.length,
        'BIM instance cases - ' +
          (checks.e2e.bimLandmarks.join(', ') || 'not selected'),
        'BIM changed hardware contracts - ' +
          (checks.e2e.bimHardwareChanges.join(', ') || 'none'),
        'BIM trusted hardware candidates - ' +
          (checks.e2e.bimHardware.join(', ') || 'not scheduled'),
        'BIM production - ' + checks.productionArtifacts.bim,
        'FieldScope profiles - ' +
          classification.relationshipMap.fieldscopeProfileFiles.length,
        '',
        ...checks.e2e.workspaces.map(
          ({ directory, selection }) =>
            '- ' +
            directory +
            ' - ' +
            (selection.mode === 'full'
              ? 'full'
              : selection.inputs.length + ' browser files')
        ),
        ''
      ].join('\n')
    )
  }

  const outputPath = process.env.GITHUB_OUTPUT

  if (outputPath) {
    const scheduling = workflowScheduling(classification)

    fs.writeFileSync(
      path.join(root, 'ci-scope-evidence.json'),
      `${JSON.stringify(evidence)}\n`
    )
    fs.appendFileSync(
      outputPath,
      `source_checkout=${scheduling.sourceCheckout}\ntool_workspaces=${scheduling.toolWorkspaces.join(' ')}\n` +
        `shared_install=${scheduling.sharedInstall}\n` +
        `workspace_build_checkout=${scheduling.workspaceBuildCheckout}\nworkspace_install=${scheduling.workspaceInstall}\nworkspace_builds=${scheduling.workspaceBuilds.join(' ')}\n` +
        `production_apps=${JSON.stringify(classification.relationshipMap.productionApps)}\nworkspace_matrix=${JSON.stringify(scheduling.workspaceMatrix)}\n`
    )
    fs.appendFileSync(
      outputPath,
      `fieldscope_profiles_required=${classification.relationshipMap.fieldscopeProfilesRequired}\n` +
        `fieldscope_profile_groups=${JSON.stringify(classification.relationshipMap.fieldscopeProfileGroups)}\n`
    )
    fs.appendFileSync(
      outputPath,
      `execution_plan=${JSON.stringify(scheduling.executionPlan)}\n`
    )
    fs.appendFileSync(
      outputPath,
      `bim_hardware=${JSON.stringify(classification.executionPlan.checks.e2e.bimHardware)}\n` +
        `bim_landmarks=${JSON.stringify(classification.executionPlan.checks.e2e.bimLandmarks)}\n` +
        `bim_browser_shards=${JSON.stringify(classification.executionPlan.checks.e2e.bimBrowser.shards)}\n` +
        `bim_artifact=${classification.executionPlan.checks.productionArtifacts.bim}\n` +
        `e2e_suites=${JSON.stringify(classification.executionPlan.checks.e2e.selected)}\n`
    )
    fs.appendFileSync(
      outputPath,
      `relationship_map_digest=${classification.relationshipMapDigest}\n`
    )
    fs.appendFileSync(
      outputPath,
      `framework_declaration_tasks=${classification.relationshipMap.frameworkDeclarationTasks
        .map(({ task }) => task)
        .join(' ')}\n`
    )
    fs.appendFileSync(
      outputPath,
      `design_e2e_required=${classification.designE2ERequired}\n`
    )
    fs.appendFileSync(
      outputPath,
      `create_app_packages=${classification.createAppPackages.join(' ')}\n`
    )
    fs.appendFileSync(
      outputPath,
      `unknown=${classification.unknownPaths.length > 0}\n`
    )
  }

  console.log(JSON.stringify(evidence))
  if (classification.unknownPaths.length) {
    process.exitCode = 1
  }
}

export {
  relationshipPolicy,
  loadChangedPaths,
  workflowScheduling,
  selectUpstreamBrowserProofs,
  classifyChanges,
  readWorkspaceManifests,
  readWorkspaceManifestsAtCommit,
  readCreateAppManifests,
  readCreateAppManifestsAtCommit,
  readDocumentationDirectories,
  readDocumentationDirectoriesAtCommit,
  digest
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
