import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { URL, fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const runners = {
  node: null,
  vitest: null,
  playwright: 'playwright.config.ts',
  collaboration: 'playwright.collaboration.config.ts'
}

// A binding describes the executable test. Given/When/Then stay readable
// outside the monorepo, including in a generated standalone App.
export function readScenarios(file, source) {
  const cases = []
  const lines = source.split(/\r?\n/)
  const additional = []

  for (const [index, line] of lines.entries()) {
    const location = file + '#' + (index + 1)
    const text = line.trim()

    if (text.startsWith('# Also:')) {
      additional.push(parseTarget(location, text.slice(7)))
      continue
    }

    if (
      additional.length &&
      !text.startsWith('# Test:') &&
      !text.startsWith('@') &&
      !text.startsWith('Scenario')
    ) {
      throw new Error(location + ' has an orphan additional binding')
    }

    const header = line.match(/^\s*Scenario(?: Outline)?:\s*(.+)$/)

    if (!header) {
      continue
    }

    const previous = lines[index - 1]?.trim()
    const binding = (
      previous?.startsWith('@') ? lines[index - 2]?.trim() : previous
    )?.match(/^# Test: (.+)$/)

    if (!binding) {
      throw new Error(location + ' needs a test binding')
    }

    const primary = parseTarget(location, binding[1])
    const targets = [primary, ...additional]

    if (new Set(targets.map(identity)).size !== targets.length) {
      throw new Error(location + ' has a duplicate binding')
    }

    cases.push({
      file,
      location,
      scenario: header[1],
      ...primary,
      additional: additional.splice(0)
    })
  }

  if (additional.length) {
    throw new Error(file + ' has an orphan additional binding')
  }

  if (!cases.length) {
    throw new Error(file + ' has no scenarios')
  }

  return cases
}

function parseTarget(location, value) {
  const [, runner, path, name] =
    value.trim().match(/^(\S+) (\S+) :: (.+)$/) ?? []

  if (
    !Object.hasOwn(runners, runner) ||
    !/^(apps|packages)\/[\w-]+\/[\w./-]+$/.test(path) ||
    path.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error(location + ' has an invalid test target')
  }

  return { runner, path, name }
}

function identity({ path, name }) {
  return path + ' :: ' + name
}

export function checkScenarios(cases, tests) {
  const available = new Map()
  const assigned = new Set()
  const names = new Set()

  for (const item of tests) {
    const key = identity(item)

    available.set(key, (available.get(key) ?? 0) + 1)
  }

  for (const item of cases) {
    const key = identity(item)
    const name = item.file + '#' + item.scenario

    if (names.has(name) || assigned.has(key)) {
      throw new Error(
        item.location + ' duplicates a scenario or its primary test ' + key
      )
    }

    for (const target of [item, ...item.additional]) {
      const required = identity(target)

      if (available.get(required) !== 1) {
        throw new Error(
          item.location + ' requires one distinct test ' + required
        )
      }
    }

    names.add(name)
    assigned.add(key)
  }
}

function collectPlaywright(suite, parents, path) {
  return [
    ...suite.specs
      .filter((spec) =>
        spec.tests.some((test) => test.expectedStatus === 'passed')
      )
      .map((spec) => ({ path, name: [...parents, spec.title].join(' > ') })),
    ...(suite.suites ?? []).flatMap((child) =>
      collectPlaywright(child, [...parents, child.title], path)
    )
  ]
}

function collect(owner, runner, files, cases) {
  const cwd = join(root, owner)

  if (runner === 'node') {
    return files.flatMap((file) => {
      const path = owner + '/' + file
      const selected = cases
        .filter((item) => item.path === path)
        .map((item) => RegExp.escape(item.name))
      const output = execFileSync(
        process.execPath,
        [
          '--test',
          '--test-reporter=tap',
          '--test-name-pattern=^(?:' + selected.join('|') + ')$',
          file
        ],
        { cwd, encoding: 'utf8' }
      )

      return [...output.matchAll(/^ok \d+ - (.+)$/gm)].map(([, name]) => ({
        path,
        name
      }))
    })
  }

  const command = runner === 'vitest' ? 'vitest' : 'playwright'
  const args =
    command === 'vitest'
      ? ['list', ...files, '--maxWorkers=2', '--json']
      : [
          'test',
          ...files,
          '--config=' + runners[runner],
          '--list',
          '--reporter=json'
        ]
  const result = JSON.parse(
    execFileSync(join(root, 'node_modules/.bin', command), args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        APP_URL: 'http://127.0.0.1:3011',
        // Collect the opt-in suites only. Execution still belongs to the
        // original runners, with their normal resource and admission checks.
        E2E_CRDT_7076: 'true',
        RUN_HIGH_DETAIL_AI_CRDT: '1',
        RUN_HIGH_DETAIL_UNDO_REPRO: '1',
        RUN_AI_DRAWING_PERFORMANCE: '1',
        E2E_REFERENCE_DOCUMENT: '1'
      },
      maxBuffer: 16 * 1024 * 1024
    })
  )

  if (command === 'vitest') {
    return result.map((test) => ({
      path: relative(root, test.file).split(sep).join('/'),
      name: test.name
    }))
  }

  if (result.errors.length) {
    throw new Error(result.errors[0].message)
  }

  return result.suites.flatMap((suite) =>
    collectPlaywright(suite, [], owner + '/e2e/' + suite.file)
  )
}

export function verifyEditorScenarios(directories) {
  const cases = directories.flatMap((dir) =>
    readdirSync(join(root, dir))
      .filter((file) => file.endsWith('.feature'))
      .flatMap((file) => {
        const path = dir + '/' + file

        return readScenarios(path, readFileSync(join(root, path), 'utf8'))
      })
  )
  const runs = new Map()

  const targets = cases.flatMap((item) => [item, ...item.additional])

  for (const { path, runner } of targets) {
    const [area, workspace, ...parts] = path.split('/')
    const owner = area + '/' + workspace
    const key = owner + ' ' + runner
    const run = runs.get(key) ?? { owner, runner, files: new Set() }

    run.files.add(parts.join('/'))
    runs.set(key, run)
  }

  if (!cases.length) {
    throw new Error('No editor scenarios selected')
  }

  const tests = [...runs.values()].flatMap(({ owner, runner, files }) =>
    collect(owner, runner, [...files], targets)
  )

  checkScenarios(cases, tests)

  return cases.length
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const count = verifyEditorScenarios(process.argv.slice(2))

  console.log(count + ' scenarios linked to distinct collected tests')
}
