export const runners = {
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
