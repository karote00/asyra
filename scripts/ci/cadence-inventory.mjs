// Inventory reads declarations and file names. It never imports application code
// or launches a product test runner.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ARTIFACT_APPS } from '../production-artifact-targets.mjs'
import { verifySuites } from './workspace-suites.mjs'
import { directRunner } from './direct-tests.cjs'
import selection from './ci-script-selection.cjs'
import {
  manualWorkspaceTests,
  testCadence,
  verifyBrowserInventory
} from '../ci-cadence.mjs'
import {
  classifyChanges,
  matchesPattern,
  projectInput,
  readWorkspaceManifests
} from '../ci-scope.mjs'
import { design, designJourneySelection } from './design-journeys.mjs'

const root = process.cwd()
const policy = JSON.parse(
  fs.readFileSync('scripts/ci-relationships.json', 'utf8')
)
const testPath = /\.(?:test|spec)\.[cm]?[jt]sx?$/

const browserPath = (file) =>
  file.startsWith('apps/') &&
  (file.includes('/e2e/') || file.includes('.browser.spec.'))

export function repositoryFiles() {
  return execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024
    }
  )
    .split('\0')
    .filter((file) => file && fs.existsSync(file))
    .sort()
}

function testFiles(files = repositoryFiles()) {
  return files.filter(
    (file) =>
      testPath.test(file) ||
      (browserPath(file) && /\.performance\.[cm]?[jt]sx?$/.test(file)) ||
      /^(?:assets|fixtures)\/.*\/test[-_][^/]+\.py$/.test(file)
  )
}

function invalid(file, reason) {
  throw new Error('Invalid browser inventory - ' + reason + ' - ' + file)
}

function requireAssignment(owner, valid) {
  if (!valid) {
    throw new Error('Invalid schedule - ' + owner)
  }
}

function partition(owner, values, expected) {
  requireAssignment(
    owner,
    new Set(values).size === values.length &&
      JSON.stringify([...values].sort()) ===
        JSON.stringify([...expected].sort())
  )
}

export function validateSchedule(
  schedule,
  files = testFiles(),
  manifests = readWorkspaceManifests(root)
) {
  const { workspaces, repository, profiles, production, browser } = schedule

  const { consumerWorkspaces } = schedule.browserChecks
  const repositoryTests = Object.keys(policy.browserCadence.discovery)

  partition(
    'browser consumers',
    consumerWorkspaces,
    [...manifests.values()]
      .filter((w) => w.manifest?.scripts?.['test:e2e:consumer'])
      .map((w) => w.directory)
  )
  requireAssignment(
    'browser discovery',
    repositoryTests.length > 0 &&
      repositoryTests.every((file) => {
        const { patterns, owners } = policy.browserCadence.discovery[file]

        return (
          patterns.length &&
          owners.length &&
          owners.every((dir) =>
            [...manifests.values()].some((w) => w.directory === dir)
          )
        )
      })
  )
  partition(
    'production',
    [...production.daily, ...production.weekly],
    ARTIFACT_APPS.map((app) => app.id)
  )
  partition(
    'profiles',
    [...profiles.daily, ...profiles.weekly],
    ['heavy', 'source', 'remaining']
  )
  requireAssignment('profile change policy', profiles.change === 'edited')
  const registered = [
    ...policy.registeredScriptTests,
    ...repositoryTests,
    ...repository.ownerOnly,
    ...repository.release
  ]
  const discovered = new Set(files)

  requireAssignment(
    'repository',
    new Set(registered).size === registered.length &&
      registered.every((file) => discovered.has(file))
  )
  const groups = repository.weeklyGroups

  requireAssignment(
    'weekly groups',
    new Set(groups).size === groups.length &&
      groups.every((id) => policy.repositoryScriptGroups[id]?.tests.length)
  )
  const scheduled = [...manifests.values()].filter(
    (w) => projectInput(w.directory + '/package.json') && w.testTask
  )
  const optedIn = [
    ...Object.values(workspaces.manual).flat(),
    ...schedule.browserChecks.localTests
  ]

  requireAssignment(
    'explicit environment',
    new Set(optedIn).size === optedIn.length &&
      optedIn.every(
        (file) =>
          discovered.has(file) &&
          !browserPath(file) &&
          scheduled.some(
            (w) =>
              file.startsWith(w.directory + '/') &&
              !schedule.supervised[w.directory]
          )
      )
  )
  const patterns = [...workspaces.daily, ...workspaces.weekly]

  requireAssignment(
    'workspace patterns',
    new Set(patterns).size === patterns.length &&
      patterns.every((pattern) =>
        scheduled.some((w) => matchesPattern(w.directory, pattern).matched)
      )
  )
  for (const { directory } of scheduled) {
    requireAssignment(
      directory,
      patterns.some((pattern) => matchesPattern(directory, pattern).matched)
    )
  }

  for (const directory of Object.keys(workspaces.suites)) {
    const owner = scheduled.find((w) => w.directory === directory)

    verifySuites(directory, owner.manifest.scripts)
  }

  for (const [directory, commands] of Object.entries(
    repository.commandGroups
  )) {
    const workspace = scheduled.find((w) => w.directory === directory)
    const scripts = workspace?.manifest.scripts

    for (const [command, group] of Object.entries(commands)) {
      requireAssignment(
        directory + '#' + command,
        scripts?.[command] && policy.repositoryScriptGroups[group]?.tests.length
      )
    }

    const id = commands['test:supervisor']

    if (!id) {
      continue
    }

    const task = policy.supervisedTestOwners[directory]?.task
    const tests = policy.repositoryScriptGroups[id]?.tests

    requireAssignment(
      directory,
      tests?.length &&
        tests.every(
          (file) =>
            file.startsWith(directory + '/') &&
            scripts?.['test:supervisor']
              ?.split(/\s+/)
              .includes(file.slice(directory.length + 1)) &&
            ['test:ci', task].every((command) =>
              /^python3 scripts\/supervise-tests\.py(?: --)?$/.test(
                scripts[command]
              )
            )
        )
    )
  }

  for (const [directory, entry] of Object.entries(schedule.supervised)) {
    const proofs = [...entry.daily, ...entry.weekly, ...entry.manual]

    requireAssignment(
      directory,
      policy.supervisedTestOwners[directory] &&
        entry.change === 'edited' &&
        new Set(proofs).size === proofs.length &&
        proofs.every((file) => discovered.has(directory + '/' + file))
    )
  }

  for (const [directory, entry] of Object.entries(browser)) {
    const dedicated = { 'apps/asyra-bim': 'bim', [design]: 'design' }[directory]
    const keys = ['runner', 'change', 'daily', 'weekly', 'manual', 'hardware']

    if (entry.change === 'scheduled') {
      keys.push('localSmoke')
      requireAssignment(
        directory + ' local smoke',
        entry.daily.includes(entry.localSmoke)
      )
    }

    if (dedicated === 'design') {
      keys.push('manualTitles')
    }

    if (dedicated === 'bim') {
      keys.push('landmarkFile', 'landmarks', 'preview', 'timingOnHardware')
    }

    partition(directory, Object.keys(entry), keys)
    requireAssignment(
      directory,
      entry.runner === (dedicated ?? 'workspace') &&
        ['affected', 'scheduled'].includes(entry.change) &&
        (dedicated !== 'bim' || entry.change === 'scheduled') &&
        (dedicated !== 'design' || entry.change === 'affected') &&
        (dedicated === 'design' ||
          scheduled.some((w) => w.directory === directory && w.e2eTask))
    )
  }
}

export function browserInventory(registry = testCadence, files = testFiles()) {
  const entries = new Map()

  const add = (file, cadence, owner) => {
    if (entries.has(file)) {
      invalid(file, 'duplicate')
    }

    const [family, app, ...parts] = file.split('/')
    const directory = family + '/' + app
    let change = registry.browser[directory].change

    if (
      directory === policy.fieldscopeProfilesWorkspaceDirectory &&
      policy.browserCadence.desktopGpuCompanions[parts.join('/')]
    ) {
      change = 'companion'
    } else if (['manual', 'hardware'].includes(cadence)) {
      change = 'none'
    }

    entries.set(file, {
      file,
      cadence,
      owner,
      pullRequest: 'none',
      local: change === 'scheduled' ? 'edited' : change
    })
  }

  const bim = 'apps/asyra-bim'
  const browser = registry.browser

  verifyBrowserInventory(browser[bim], root)
  for (const [directory, groups] of Object.entries(browser)) {
    const runner = groups.runner

    for (const cadence of ['daily', 'weekly', 'manual', 'hardware']) {
      for (const file of groups[cadence]) {
        add(directory + '/' + file, cadence, runner + ' browser')
      }
    }
  }

  add(bim + '/' + browser[bim].landmarkFile, 'daily', 'BIM landmarks')
  for (const file of browser[bim].preview) {
    add(bim + '/' + file, 'hardware', 'BIM preview')
  }

  const journeys = designJourneySelection(root, invalid, [])

  for (const file of journeys.scheduledFiles(browser[design].manual)) {
    add(design + '/' + file, 'daily', 'Design functional')
  }

  for (const [directory, contract] of Object.entries(
    policy.isolatedBrowserProofs
  )) {
    for (const group of contract.groups) {
      for (const file of group.proofPatterns) {
        add(directory + '/' + file, 'daily', 'Isolated browser')
      }
    }
  }

  const discovered = new Set(files.filter(browserPath))

  for (const file of entries.keys()) {
    if (!discovered.delete(file)) {
      invalid(file, 'registered file missing')
    }
  }

  if (discovered.size) {
    invalid([...discovered].join(', '), 'unassigned')
  }

  return [...entries.values()]
}

function workspaceCadence(workspace, file, daily) {
  const relative = file.slice(workspace.directory.length + 1)
  const scripts = workspace.manifest.scripts

  if (testCadence.browserChecks.localTests.includes(file)) {
    return ['manual', 'Local Chrome', 'none']
  }

  if (manualWorkspaceTests.has(file)) {
    return ['manual', manualWorkspaceTests.get(file), 'none']
  }

  if (workspace.directory === design) {
    if (
      !testCadence.workspaces.suites[workspace.directory].tasks.some((task) =>
        scripts[task].split(/\s+/).includes(relative)
      )
    ) {
      const owner = Object.entries(scripts).find(([, command]) =>
        command.split(/\s+/).includes(relative)
      )

      if (directRunner(workspace.directory, relative)) {
        return ['owner-only', owner?.[0] ?? 'Edited source tests', 'edited']
      }

      throw new Error('Unassigned Design test - ' + file)
    }
  }

  const supervised = testCadence.supervised[workspace.directory]

  if (
    supervised &&
    [...supervised.weekly, ...supervised.daily].includes(relative)
  ) {
    return [
      supervised.weekly.includes(relative) ? 'weekly' : 'daily',
      'Supervised proofs',
      supervised.change
    ]
  }

  if (file.endsWith('.profile.test.ts')) {
    const group =
      ['heavy', 'source'].find((name) =>
        file.endsWith('.' + name + '.profile.test.ts')
      ) ?? 'remaining'

    return [
      testCadence.profiles.daily.includes(group) ? 'daily' : 'weekly',
      'FieldScope profile - ' + group,
      testCadence.profiles.daily.includes(group)
        ? testCadence.profiles.change
        : 'scheduled'
    ]
  }

  if (
    relative.startsWith('scripts/') &&
    workspace.directory !== design &&
    !scripts['test:ci']?.includes(relative)
  ) {
    return [
      'owner-only',
      'App script',
      directRunner(workspace.directory, relative) ? 'edited' : 'none'
    ]
  }

  return [
    daily.has(workspace.directory) ? 'daily' : 'weekly',
    'Workspace test:ci'
  ]
}

// The baseline is the first scheduled owner, not evidence that a file ran.
// PR selection is conditional on actual changed inputs and their consumers.
export function testInventory(paths) {
  const files = testFiles(paths)
  const manifests = readWorkspaceManifests(root)

  validateSchedule(testCadence, files, manifests)
  const browsers = new Map(
    browserInventory(testCadence, files).map((entry) => [entry.file, entry])
  )
  const owners = [...manifests.values()]
  const plan = classifyChanges(
    [],
    manifests,
    manifests,
    new Map(),
    new Map(),
    [],
    [],
    { cadence: 'daily' }
  )
  const daily = new Set(plan.workspaceMatrix.map((w) => w.directory))
  const scripts = new Set(policy.registeredScriptTests)
  const fixtures = owners
    .filter((w) => w.testTask === 'test:e2e:consumer')
    .map((w) => w.testCommand)
    .join(' ')

  return files.map((file) => {
    if (browsers.has(file)) {
      return browsers.get(file)
    }

    const row = (
      cadence,
      owner,
      change = ['daily', 'weekly'].includes(cadence) ? 'affected' : 'none'
    ) => {
      const browserOnly =
        Object.hasOwn(policy.browserCadence.discovery, file) ||
        testCadence.browserChecks.consumerWorkspaces.some((dir) =>
          file.startsWith(dir + '/')
        ) ||
        owner === 'SDK consumer' ||
        owner === 'Production artifacts'

      return {
        file,
        cadence,
        owner,
        pullRequest: browserOnly ? 'none' : change,
        local: change
      }
    }

    if (Object.hasOwn(policy.browserCadence.discovery, file)) {
      return row('daily', 'Browser discovery')
    }

    if (scripts.has(file)) {
      return row(
        selection.weeklyTests.has(file) ? 'weekly' : 'daily',
        'Repository contracts'
      )
    }

    if (!projectInput(file)) {
      return row('excluded', 'Standalone tool')
    }

    if (file.startsWith('create-app/')) {
      return row('archive', 'Template source')
    }

    if (file.startsWith('assets/')) {
      return row('manual', 'Asset review')
    }

    if (file.startsWith('fixtures/')) {
      const group = Object.values(policy.repositoryScriptGroups).find((item) =>
        item.fixtureTests?.some((pattern) => path.matchesGlob(file, pattern))
      )

      if (group) {
        const [via] = group.tests

        requireAssignment(
          file,
          group.tests.length === 1 &&
            scripts.has(via) &&
            group.patterns.some(
              (pattern) => matchesPattern(file, pattern).matched
            )
        )

        return {
          ...row(
            selection.weeklyTests.has(via) ? 'weekly' : 'daily',
            'Consumer fixture'
          ),
          via
        }
      }

      return fixtures.includes(file)
        ? row('daily', 'SDK consumer')
        : row('owner-only', 'Consumer fixture')
    }

    if (file === 'scripts/__tests__/production-artifacts.browser.test.mjs') {
      return row(
        testCadence.production.daily.length ? 'daily' : 'weekly',
        'Production artifacts'
      )
    }

    if (testCadence.repository.release.includes(file)) {
      return row('release', 'Release validation')
    }

    if (testCadence.repository.ownerOnly.includes(file)) {
      return row('owner-only', 'Standalone contract')
    }

    const workspace = owners.find((w) => file.startsWith(w.directory + '/'))

    if (!workspace) {
      throw new Error('Unassigned test - ' + file)
    }

    return row(...workspaceCadence(workspace, file, daily))
  })
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const records = testInventory()
  const counts = {}

  for (const { cadence } of records) {
    counts[cadence] = (counts[cadence] ?? 0) + 1
  }

  console.log(
    JSON.stringify(process.argv.includes('--files') ? records : counts, null, 2)
  )
}
