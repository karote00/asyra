import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { testIndex } from '../operations/test-index.mjs'
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
)
  .split('\0')
  .filter(Boolean)

const read = (file) => fs.readFileSync(file, 'utf8')

const json = (file) => JSON.parse(read(file))

const { browserCadence, isolatedBrowserProofs } = json(
  'scripts/ci-relationships.json'
)
const policy = json('scripts/ci/test-cadence.json')
const metadata = {
  policy,
  discovery: browserCadence.discovery,
  isolated: isolatedBrowserProofs,
  journeys: json('scripts/ci/design-journeys.json')
}
const index = testIndex({ files, read, ...metadata })

import path from 'node:path'
const configs = [...index.providers.values()]
  .map((p) => path.join(path.dirname(p.manifest), 'vitest.config.ts'))
  .filter((file) => files.includes(file))
const groups = new Map(configs.map((file) => [path.dirname(file), []]))

for (const entry of index.owners.values()) {
  if (
    !entry.events.includes('pr') ||
    !['vitest', 'supervised'].includes(entry.runner)
  ) {
    continue
  }

  if (!groups.has(entry.owner)) {
    throw new Error('Missing Vitest workspace - ' + entry.owner)
  }

  groups.get(entry.owner).push(entry)
}

const checks = []

for (const [cwd, tests] of groups) {
  const expected = tests.map((test) => test.file)
  const names = execFileSync(
    process.execPath,
    [
      path.resolve('node_modules/vitest/vitest.mjs'),
      'list',
      '--config',
      'vitest.config.ts',
      '--filesOnly',
      '--json',
      '--passWithNoTests'
    ],
    {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 4 * 1024 * 1024
    }
  )
  const actual = JSON.parse(names).map((item) =>
    path.relative(process.cwd(), path.resolve(cwd, item.file ?? item))
  )
  const missing = expected.filter((file) => !actual.includes(file))
  const extra = actual.filter((file) => !expected.includes(file))
  const repeated = actual.filter(
    (file, index) => actual.indexOf(file) !== index
  )

  if (missing.length || extra.length || repeated.length) {
    console.error({ cwd, missing, extra, repeated })
    process.exitCode = 1
  }

  checks.push({ cwd, actual, expected, missing, extra })
}

console.log(
  'Vitest discovery',
  checks.length,
  'workspaces',
  checks.flatMap((c) => c.actual).length,
  'collected',
  checks.flatMap((c) => c.expected).length,
  'expected'
)
