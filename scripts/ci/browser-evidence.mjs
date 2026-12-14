import { validSelection, relativeFile } from './browser-policy.cjs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const { designExplicitTitles } = createRequire(import.meta.url)(
  '../ci-relationships.json'
).browserCadence

export function validateFiles(files) {
  if (!validSelection('related', files, 'change')) {
    throw new Error('Expected a non-empty, unique browser file selection')
  }
}

function specs(report) {
  if (!Array.isArray(report?.suites) || report.errors?.length) {
    throw new Error('Invalid Playwright report')
  }

  const entries = []

  // A shared factory can own the declaration, while its enclosing file suite
  // identifies the selected entry point and Playwright ID.
  const visit = (suite, owner = suite.file) => {
    for (const spec of suite.specs ?? []) {
      if (!spec.file || !spec.tests?.length) {
        throw new Error('Incomplete browser evidence')
      }

      entries.push({ ...spec, file: owner ?? spec.file })
    }

    for (const child of suite.suites ?? []) {
      visit(child, owner)
    }
  }

  visit(report)

  return entries
}

export function verifyBrowserFiles(
  files,
  report,
  directory = '',
  listed = false
) {
  validateFiles(files)
  const expected = files.map((f) => relativeFile(f, directory)).sort()
  const actual = new Set()
  const executed = new Set()

  for (const spec of specs(report)) {
    const name = relativeFile(spec.file, directory)

    actual.add(name)
    if (
      listed ||
      spec.tests.some((t) => t.results?.some((r) => r.status === 'passed'))
    ) {
      executed.add(name)
    }
  }

  if (
    !isDeepStrictEqual([...actual].sort(), expected) ||
    executed.size !== expected.length
  ) {
    throw new Error(
      'Browser files differ from plan: expected ' +
        expected.join(', ') +
        ' observed ' +
        [...executed].sort().join(', ')
    )
  }

  return [...actual].sort()
}

function caseKeys(report) {
  const keys = specs(report)
    .flatMap((s) =>
      s.tests.map((t) => {
        if (!s.id || !s.title || typeof t.projectName !== 'string') {
          throw new Error('Missing Playwright case identity')
        }

        return JSON.stringify([s.file, s.id, s.title, t.projectName])
      })
    )
    .sort()

  if (!keys.length || new Set(keys).size !== keys.length) {
    throw new Error('Empty or duplicate browser inventory')
  }

  return keys
}

export function discoverBrowserCases(directory, files, options = {}) {
  validateFiles(files)
  const cwd = path.resolve(directory)
  const cli = createRequire(path.join(cwd, 'package.json')).resolve(
    '@playwright/test/cli'
  )
  const manifest = createRequire(path.join(cwd, 'package.json'))(
    './package.json'
  )
  const url = manifest.scripts?.['test:e2e:ci']?.match(/^APP_URL=([^ ]+) /)?.[1]
  const env = {
    ...process.env,
    ...(url ? { APP_URL: url } : {}),
    ...options.env
  }

  delete env.PLAYWRIGHT_JSON_OUTPUT_FILE
  delete env.PLAYWRIGHT_JSON_OUTPUT_NAME
  delete env.PLAYWRIGHT_JSON_OUTPUT_DIR

  const args = [
    'test',
    '--list',
    '--reporter=json',
    '--config',
    options.config ?? 'playwright.config.ts'
  ]

  if (directory === 'apps/asyra-bim') {
    env.BIM_BROWSER_FILES = JSON.stringify(
      files.map((f) => f.replace(/^apps\/asyra-bim\//, ''))
    )
    args[args.length - 1] = 'playwright.ci.config.ts'
  } else {
    args.push(
      ...files.map((f) =>
        f.startsWith(directory + '/') ? f.slice(directory.length + 1) : f
      )
    )
  }

  if (options.cases) {
    args.push(...(options.options ?? designArgs(files, options.cases)))
  }

  const report = JSON.parse(
    execFileSync(process.execPath, [cli, ...args], {
      cwd,
      env,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024
    })
  )

  verifyBrowserFiles(files, report, directory, true)
  verifyDesignDiscovery(options.cases, report)

  return caseKeys(report)
}

export function verifyBrowserCases(directory, files, expected, report) {
  const observed = verifyBrowserFiles(files, report, directory)

  for (const s of specs(report)) {
    for (const t of s.tests) {
      if (
        (t.expectedStatus ?? 'passed') !== 'passed' ||
        t.results?.length !== 1 ||
        t.results[0].status !== 'passed'
      ) {
        throw new Error(
          'Selected browser case did not pass exactly once: ' + s.title
        )
      }
    }
  }

  const actual = caseKeys(report)

  if (!isDeepStrictEqual(expected, actual)) {
    throw new Error('Browser cases differ from discovery')
  }

  return {
    observed,
    caseCount: actual.length,
    caseDigest: createHash('sha256')
      .update(JSON.stringify(actual))
      .digest('hex')
  }
}

// A mixed change can select whole files as well as individual journeys.
// Use the Playwright title path, then compare discovery with the manifest.
export function designArgs(files, cases) {
  if (!Array.isArray(cases)) {
    throw new Error('Missing Design case selection')
  }

  const escape = (value) => value.replace(/[.*+?^${}|[\]\\]/g, '\\$&')

  const ids = new Set()
  const named = new Set()
  const patterns = []

  for (const { file, id, title, project } of cases) {
    if (
      !files.includes(file) ||
      !id ||
      !title ||
      !project ||
      [title, project, id].some(
        (value) => typeof value !== 'string' || /[\r\n]/.test(value)
      ) ||
      ids.has(id)
    ) {
      throw new Error('Invalid Design case selection')
    }

    ids.add(id)
    named.add(file)
    patterns.push(escape([project, path.basename(file), title].join(' ')) + '$')
  }

  for (const file of files) {
    if (!named.has(file)) {
      patterns.push('[^ ]+ ' + escape(path.basename(file)) + ' ')
    }
  }

  const options = cases.length
    ? ['--grep', '^(?:' + patterns.join('|') + ')']
    : []
  const excluded = files.flatMap((file) =>
    named.has(file)
      ? []
      : (designExplicitTitles[file] ?? []).map(
          (title) => escape(path.basename(file) + ' ' + title) + '$'
        )
  )

  if (excluded.length) {
    options.push('--grep-invert', '(?:' + excluded.join('|') + ')')
  }

  return options
}

export function verifyDesignDiscovery(cases, report) {
  if (!cases?.length) {
    return
  }

  const files = new Set(cases.map((c) => c.file))
  const expected = cases
    .map((c) => [c.project, c.file, c.title].join(' '))
    .sort()
  const actual = []

  const visit = (suite, parents) => {
    const titles = suite.title ? [...parents, suite.title] : parents

    for (const s of suite.specs ?? []) {
      const file = 'e2e/' + relativeFile(s.file, 'apps/asyra-design')

      if (!files.has(file)) {
        continue
      }

      for (const t of s.tests) {
        actual.push(
          [t.projectName, file, ...titles.slice(1), s.title].join(' ')
        )
      }
    }

    for (const child of suite.suites ?? []) {
      visit(child, titles)
    }
  }

  visit(report, [])
  if (!isDeepStrictEqual(expected, actual.sort())) {
    throw new Error('Design discovery differs from selected journeys')
  }
}
