import { posix as path } from 'node:path'

export const commandFixtures = Object.freeze([
  'scripts/__tests__/app-update-fixtures.test.mjs',
  ...['direct', 'turbo'].flatMap((producer) =>
    ['ci', 'local'].map(
      (mode) =>
        'scripts/__tests__/workspace-build-' +
        producer +
        '-' +
        mode +
        '.test.mjs'
    )
  )
])

const ordinary = ['local', 'pr', 'main']
const testName =
  /(?:\.(?:test|spec|type-test)\.[cm]?[jt]sx?$|\/e2e\/.*\.performance\.ts$|^(?:fixtures|assets)\/.*\/test[-_][^/]+\.py$|^scripts\/__tests__\/operations\/.*\.cases\.mjs$)/
const browserName = /(?:\/e2e\/|\.browser\.spec\.)/
const scheduled = ['daily', 'weekly', 'hardware', 'manual']

const packageName = (file) => file.split('/').slice(0, 2).join('/')

function entry(file, owner, runner, cadence, events = [], reason = runner) {
  const all = new Set(events)

  if (cadence) {
    all.add(cadence)
  }

  if (cadence === 'daily') {
    all.add('weekly')
  }

  return { file, owner, runner, events: [...all].sort(), reason }
}

function dedicated(files, policy, discovery, isolated, journeys) {
  const rows = new Map()

  function add(file, runner, cadence, events = [], reason) {
    if (rows.has(file) || !files.has(file)) {
      throw new Error('Missing or ambiguous test assignment - ' + file)
    }

    rows.set(
      file,
      entry(file, packageName(file), runner, cadence, events, reason)
    )
  }

  function browser(file, cadence) {
    add(
      file,
      'browser',
      cadence,
      cadence === 'hardware' || cadence === 'manual' ? [] : ['local-browser']
    )
  }

  for (const [dir, group] of Object.entries(policy.browser)) {
    for (const cadence of scheduled) {
      for (const name of group[cadence] ?? []) {
        browser(dir + '/' + name, cadence)
      }
    }

    if (group.landmarkFile) {
      browser(dir + '/' + group.landmarkFile, 'daily')
    }

    for (const name of group.preview ?? []) {
      browser(dir + '/' + name, 'hardware')
    }
  }

  for (const [file, cases] of Object.entries(journeys)) {
    if (!cases.length || !browserName.test(file)) {
      throw new Error('Invalid journey - ' + file)
    }

    if (!rows.get(file)?.events.includes('manual')) {
      browser(file, 'daily')
    }
  }

  for (const [dir, contract] of Object.entries(isolated)) {
    for (const group of contract.groups) {
      for (const proof of group.proofPatterns) {
        browser(dir + '/' + proof, 'daily')
      }
    }
  }

  for (const file of Object.keys(discovery)) {
    add(file, 'discovery', 'daily', ['local-browser'])
  }

  for (const file of policy.browserChecks.localTests) {
    browser(file, 'manual')
  }

  for (const [reason, tests] of Object.entries(policy.workspaces.manual)) {
    for (const file of tests) {
      add(file, 'manual', 'manual', [], reason)
    }
  }

  for (const [dir, group] of Object.entries(policy.supervised)) {
    for (const cadence of ['manual', 'daily', 'weekly']) {
      for (const name of group[cadence] ?? []) {
        add(
          dir + '/' + name,
          'supervised',
          cadence,
          cadence === 'manual' ? [] : ordinary
        )
      }
    }
  }

  for (const file of policy.repository.release) {
    add(file, 'release', 'release')
  }

  for (const file of policy.repository.ownerOnly) {
    add(file, 'manual', 'manual')
  }

  return rows
}

function fixture(file, owner) {
  if (
    /^fixtures\/(?:bim|canvas|whiteboard)\/__tests__\/consumer\.test\.mjs$/.test(
      file
    )
  ) {
    return entry(
      file,
      owner,
      'browser',
      'daily',
      ['local-browser'],
      'SDK consumer'
    )
  }

  if (owner.startsWith('fixtures/app-update-text-')) {
    return entry(file, owner, 'fixture', 'weekly')
  }

  if (
    [
      'fixtures/framework-release-consumer',
      'fixtures/adoption-priority-consumer',
      'fixtures/canvas'
    ].includes(owner)
  ) {
    return entry(file, owner, 'fixture', 'manual')
  }

  throw new Error('Unassigned fixture - ' + file)
}

function source(file, owner, policy, workspace, imports) {
  if (
    file.endsWith('.manual.test.ts') ||
    /\/(?:native-[^/]+\.integration\.test\.ts|[^/]+-browser\.test\.ts)$/.test(
      file
    ) ||
    /^packages\/[^/]+\/src\/.+\/native-[^/]+\.test\.mjs$/.test(file)
  ) {
    throw new Error('Unassigned manual contract - ' + file)
  }

  if (browserName.test(file)) {
    throw new Error('Unassigned browser contract - ' + file)
  }

  if (file.endsWith('/e2e-ci-groups.test.mjs')) {
    return entry(file, owner, 'discovery', 'daily', ['local-browser'])
  }

  if (file.endsWith('.profile.test.ts')) {
    const group =
      ['source', 'heavy'].find((key) =>
        file.endsWith('.' + key + '.profile.test.ts')
      ) ?? 'remaining'
    const matches = ['daily', 'weekly'].filter((key) =>
      policy.profiles[key].includes(group)
    )

    if (matches.length !== 1) {
      throw new Error('Unassigned profile - ' + file)
    }

    return entry(file, owner, 'profile', matches[0], ['local-browser'], group)
  }

  if (file.endsWith('.type-test.ts')) {
    return entry(file, owner, 'tsc', 'weekly', ordinary)
  }

  if (commandFixtures.includes(file)) {
    return entry(file, owner, 'fixture', 'weekly')
  }

  if (
    file === 'scripts/__tests__/production-artifacts.browser.test.mjs' ||
    /\/[^/]*production-(?:bundle|exclusion)\.test\.mjs$/.test(file)
  ) {
    return entry(file, owner, 'production', 'daily', ['local-browser', 'main'])
  }

  if (
    !workspace &&
    !/^(?:scripts\/|\.github\/__tests__\/|docs\/ai\/.*\/__tests__\/)/.test(file)
  ) {
    throw new Error('Unassigned test - ' + file)
  }

  const modules = imports(file)
  const runners = ['node:test', 'vitest'].filter((name) => modules.has(name))

  if (runners.length !== 1) {
    throw new Error('Missing or ambiguous test runner - ' + file)
  }

  const runner = runners[0] === 'node:test' ? 'node' : 'vitest'
  const daily = workspace
    ? policy.workspaces.daily.some((pattern) =>
        path.matchesGlob(owner, pattern)
      )
    : true

  return entry(file, owner, runner, daily ? 'daily' : 'weekly', ordinary)
}

// Source discovery must also validate tests that never run on a PR.
export function sourceOperation(row) {
  return row.events.includes('pr') || ['node', 'vitest'].includes(row.runner)
}

function assignSourceTests(rows, schedules = {}) {
  if (!schedules || typeof schedules !== 'object' || Array.isArray(schedules)) {
    throw new Error('Invalid source test schedules')
  }

  const assigned = new Set()

  for (const [cadence, files] of Object.entries(schedules)) {
    if (
      !['change', 'daily', 'weekly'].includes(cadence) ||
      !Array.isArray(files)
    ) {
      throw new Error('Invalid source test cadence - ' + cadence)
    }

    for (const file of files) {
      const row = rows.get(file)

      if (!['node', 'vitest'].includes(row?.runner) || assigned.has(file)) {
        throw new Error('Missing, dedicated or ambiguous source test - ' + file)
      }

      assigned.add(file)
      const change = cadence === 'change'

      rows.set(
        file,
        entry(
          file,
          row.owner,
          row.runner,
          change ? null : cadence,
          change ? ordinary : []
        )
      )
    }
  }
}

// Match dedicated entries before asking the source index for imports.
// Never evaluate test code or read browser sources to assign a runner.
export function testOwners({
  files,
  imports,
  independent = () => false,
  providers,
  policy,
  discovery,
  isolated,
  journeys
}) {
  const names = new Set(files.filter((file) => testName.test(file)))
  const workspaces = new Set(
    [...providers.values()].map((p) => path.dirname(p.manifest))
  )
  const assignments = dedicated(names, policy, discovery, isolated, journeys)
  const results = new Map()

  for (const file of [...names].sort()) {
    const owner = packageName(file)
    const workspace = workspaces.has(owner)
    let row = assignments.get(file)

    if (!row) {
      if (/^create-app\/[^/]+\/template\//.test(file)) {
        row = entry(file, owner, 'archive', null, [], 'Distributed template')
      } else if (
        file.startsWith('scripts/__tests__/operations/') &&
        file.endsWith('.cases.mjs')
      ) {
        row = entry(
          file,
          owner,
          'acceptance',
          'manual',
          [],
          'Independent routing gate'
        )
      } else if (file.startsWith('assets/')) {
        row = entry(file, owner, 'python', 'manual')
      } else if (
        file.startsWith('tools/') &&
        !workspace &&
        independent(owner)
      ) {
        row = entry(file, owner, 'standalone', null, [], 'Independent tool')
      } else if (file.startsWith('fixtures/')) {
        row = fixture(file, owner)
      } else {
        row = source(file, owner, policy, workspace, imports)
      }
    }

    results.set(file, row)
  }

  assignSourceTests(results, policy.sourceTests)

  return results
}
