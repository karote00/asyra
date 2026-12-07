import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import process from 'node:process'
import console from 'node:console'

const app = fileURLToPath(new URL('../', import.meta.url))
const root = path.resolve(app, '../..')
const output = path.join(app, 'test-results/creation-verification')

fs.mkdirSync(output, { recursive: true })
const require = createRequire(import.meta.url)
const store = require(
  path.join(root, 'tools/flow-inspector/flow-files/api.cjs')
).openProject(
  path.join(root, 'docs/ai/apps/asyra-bim/plans/building-and-bridge-modeling')
)

const fingerprint = () => {
  const hash = createHash('sha256')

  for (const directory of ['src', 'e2e', 'scripts']) {
    for (const file of fs
      .readdirSync(path.join(app, directory), { recursive: true })
      .filter((f) => /\.(ts|mjs|css)$/.test(f))
      .sort()) {
      hash
        .update(`${directory}/${file}`)
        .update(fs.readFileSync(path.join(app, directory, file)))
    }
  }

  hash.update(fs.readFileSync(path.join(app, 'package.json')))
  hash.update(
    fs.readFileSync(
      path.join(root, 'docs/ai/apps/asyra-bim/specs/semantic-creation.md')
    )
  )
  hash.update(JSON.stringify(store.snapshot().documents[0].definition))

  return hash.digest('hex')
}

const revision = fingerprint()

store.update('modeling', {
  expectedRevision: store.snapshot().documents[0].revision,
  kind: 'source',
  value: { nodeId: 'commands', revision }
})

const run = (name, executable, args, timeout) => {
  const result = spawnSync(process.execPath, [executable, ...args], {
    cwd: app,
    encoding: 'utf8',
    timeout,
    maxBuffer: 8 * 1024 * 1024
  })

  fs.writeFileSync(
    path.join(output, `${name}.log`),
    (result.stdout ?? '') + (result.stderr ?? '')
  )
  console.log(
    `${name}: PID ${result.pid} - exit ${result.status ?? 'interrupted'}`
  )

  return result
}

const units = run(
  'unit',
  path.join(root, 'node_modules/vitest/vitest.mjs'),
  [
    'run',
    '--no-file-parallelism',
    'src/domain/__tests__',
    'src/geometry/__tests__/prepare.test.ts',
    'src/persistence/__tests__/geometry-table.test.ts',
    'src/init/__tests__/schema.test.ts',
    '--reporter=json',
    '--outputFile',
    path.join(output, 'unit.json')
  ],
  60000
)
const browserFiles = [
  'component-creation',
  'drag-creation',
  'creation-lifecycle',
  'creation-visible-resize',
  'creation-volume',
  'resize-reversal',
  'resize-inspector',
  'semantic-creation',
  'default-creation'
]
let browser

if (units.status === 0) {
  browser = run(
    'browser',
    path.join(root, 'node_modules/@playwright/test/cli.js'),
    [
      'test',
      ...browserFiles.map((f) => `${f}.spec.ts`),
      '--reporter=json',
      `--output=${path.join(output, 'browser')}`
    ],
    240000
  )
  fs.writeFileSync(path.join(output, 'browser.json'), browser.stdout ?? '')
}

const read = (name) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(output, name), 'utf8'))
  } catch {
    return null
  }
}

const unitReport = read('unit.json'),
  browserReport = read('browser.json')
const unitCases =
  unitReport?.testResults?.flatMap((f) => f.assertionResults) ?? []
const specs = []

const visit = (s) => {
  specs.push(...(s.specs ?? []))
  ;(s.suites ?? []).forEach(visit)
}

;(browserReport?.suites ?? []).forEach(visit)
const passed =
  units.status === 0 &&
  browser?.status === 0 &&
  revision === fingerprint() &&
  unitReport?.success === true &&
  unitCases.length >= 78 &&
  unitReport.numTotalTests === unitCases.length &&
  unitCases.every((c) => c.status === 'passed') &&
  specs.length >= 54 &&
  browserReport.stats.expected === specs.length &&
  !browserReport.errors?.length &&
  specs.every(
    (s) =>
      s.ok &&
      s.tests.length === 1 &&
      s.tests[0].results.length === 1 &&
      s.tests[0].results[0].status === 'passed'
  )
const snapshot = store.snapshot()
const node = snapshot.evaluation.flows[0].nodes.find((n) => n.id === 'commands')
const summary = `${unitCases.length} domain/integration cases; ${specs.length} browser cases; source ${revision === fingerprint() ? 'current' : 'changed'}`

store.update('modeling', {
  expectedRevision: snapshot.documents[0].revision,
  kind: 'observation',
  value: {
    nodeId: 'commands',
    criterionId: 'creation-catalog',
    kind: 'automated',
    status: passed ? 'passed' : 'failed',
    binding: node.criteria.find((c) => c.id === 'creation-catalog').binding,
    actor: 'creation-verifier',
    executionId: `creation-${process.pid}-${Date.now()}`,
    caseId: 'creation-catalog',
    summary,
    at: new Date().toISOString(),
    details: specs.map((s) => `${s.ok ? 'passed' : 'failed'}: ${s.title}`)
  }
})
console.log(`${passed ? 'PASS' : 'FAIL'}: ${summary}`)
console.log(`Evidence: ${output}`)
process.exitCode = passed ? 0 : 1
