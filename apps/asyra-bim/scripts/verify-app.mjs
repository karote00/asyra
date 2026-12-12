import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { fileURLToPath, URL } from 'node:url'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { spawnSync, execFileSync } from 'node:child_process'
const root = fileURLToPath(new URL('../../../', import.meta.url))
const app = path.join(root, 'apps/asyra-bim')
const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
  cwd: root,
  encoding: 'utf8'
}).trim()
const output = path.join(
  path.dirname(path.resolve(root, common)),
  'tmp/bim-implementation'
)

fs.mkdirSync(output, { recursive: true })
const require = createRequire(import.meta.url)
const store = require(
  path.join(root, 'tools/flow-inspector/flow-files/api.cjs')
).openProject(
  path.join(root, 'docs/ai/apps/asyra-bim/plans/building-and-bridge-modeling')
)
const scopes = {
  renderer: [],
  depth: ['separated surfaces', 'millimetre members', 'landmark underside'],
  commands: [
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'zoom-aware creation',
    'zoom-aware member drag',
    'publishes only that semantic field',
    'drag creation',
    'member drag follows',
    'moving multiple members',
    'incomplete drag creation',
    'creation updates retain',
    'moving 211',
    'direct properties',
    'one-shot creation',
    'normal member editing',
    'consecutive public commands',
    'awaited teardown',
    'editor selection bulk'
  ],
  projection: [
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'zoom-aware',
    'filtered scene-tree DOM untouched',
    'non-geometric edits',
    'Inspector position changes',
    'normal partial edits',
    'adding and undoing',
    'creation updates retain',
    'moving 211',
    'member drag follows',
    'view cube',
    'direct properties',
    'one-shot creation',
    'selection updates',
    '1000-member',
    'camera work budget',
    'viewport picking',
    'navigation',
    'editor selection',
    'declared model capacity',
    'detailed document fits'
  ],
  storage: [
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'creation updates retain',
    'moving 211',
    'moving multiple members',
    'direct properties',
    'one-shot creation',
    'normal member editing',
    'invalid files',
    'captured saves',
    'autosave',
    'camera work budget',
    'declared model capacity',
    'detailed document fits'
  ],
  demos: [
    'landmark underside',
    'camera work budget',
    'engineering reconstruction detail review',
    'detailed document fits'
  ],
  visual: [
    'semantic creation',
    'parameter ',
    'beam dialog',
    'component and geometry',
    'default creation',
    'zoom-aware',
    'landmark underside',
    'member drag follows',
    'view cube',
    'direct properties',
    'one-shot creation',
    'camera work budget',
    'render resolution',
    'viewport picking',
    'responsive workspace',
    'responsive property errors',
    'editor selection'
  ]
}

const fingerprint = () => {
  const hash = createHash('sha256')

  for (const dir of ['src', 'e2e', 'scripts']) {
    for (const file of fs
      .readdirSync(path.join(app, dir), { recursive: true })
      .filter((f) => /\.(ts|css|mjs|png)$/.test(f))
      .sort()) {
      hash
        .update(`${dir}/${file}`)
        .update(fs.readFileSync(path.join(app, dir, file)))
    }
  }

  for (const file of [
    'package.json',
    'tsconfig.json',
    'vitest.config.ts',
    'vite.config.ts',
    'playwright.config.ts',
    'app-environment.ts',
    'index.html'
  ]) {
    hash.update(file).update(fs.readFileSync(path.join(app, file)))
  }

  for (const file of [
    'docs/ai/apps/asyra-bim/specs/modeling.md',
    'docs/ai/apps/asyra-bim/specs/semantic-creation.md',
    'packages/render/src/render.ts',
    'packages/render/src/types/render-layer.ts',
    'packages/render/src/__tests__/state-driven-layers.test.ts',
    'packages/core/src/core.ts',
    'packages/core/src/__tests__/app-runtime-facade.test.ts',
    'packages/core/src/__tests__/core-runtime-reset.integration.test.ts',
    'packages/render/src/renderer.ts',
    'packages/render/src/__tests__/render-engine-adapter.test.ts',
    'packages/preset/src/spatial/three-engine.ts',
    'packages/preset/src/spatial/transmission-capture.ts',
    'packages/preset/src/__tests__/spatial-engine.test.ts',
    'packages/preset/src/__tests__/spatial-camera.test.ts',
    'packages/preset/src/__tests__/opaque-frame.test.ts',
    'packages/preset/src/__tests__/shadow-frame.test.ts',
    'packages/preset/src/__tests__/transmission-capture.test.ts',

    'packages/preset/src/__tests__/spatial-query.test.ts',
    'packages/preset/src/spatial/spatial-layer.ts',
    'packages/preset/src/__tests__/spatial-layer.test.ts',
    'packages/preset/src/spatial/graphics.ts',
    'packages/preset/src/__tests__/spatial-graphics.test.ts'
  ]) {
    hash.update(file).update(fs.readFileSync(path.join(root, file)))
  }

  hash.update(JSON.stringify(store.snapshot().documents[0].definition))

  return hash.digest('hex')
}

const revision = fingerprint()

for (const nodeId of Object.keys(scopes)) {
  store.update('modeling', {
    expectedRevision: store.snapshot().documents[0].revision,
    kind: 'source',
    value: { nodeId, revision }
  })
}

const unitPath = path.join(output, 'app-unit-report.json'),
  browserPath = path.join(output, 'app-browser-report.json')

fs.rmSync(unitPath, { force: true })
fs.rmSync(browserPath, { force: true })
const unit = spawnSync(
  process.execPath,
  [
    path.join(root, 'node_modules/vitest/vitest.mjs'),
    'run',
    '--reporter=json',
    '--outputFile',
    unitPath
  ],
  { cwd: app, encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 }
)

fs.writeFileSync(
  path.join(output, 'app-unit-runner.log'),
  (unit.stdout ?? '') + (unit.stderr ?? '')
)
const frameworkChecks = [
  {
    name: 'core',
    directory: 'packages/core',
    files: [
      'src/__tests__/app-runtime-facade.test.ts',
      'src/__tests__/core-runtime-reset.integration.test.ts'
    ],
    minimum: 15
  },
  { name: 'render', directory: 'packages/render', files: [], minimum: 302 },
  {
    name: 'spatial',
    directory: 'packages/preset',
    files: [
      'src/__tests__/spatial-engine.test.ts',
      'src/__tests__/spatial-camera.test.ts',
      'src/__tests__/opaque-frame.test.ts',
      'src/__tests__/shadow-frame.test.ts',
      'src/__tests__/transmission-capture.test.ts',

      'src/__tests__/spatial-query.test.ts',
      'src/__tests__/spatial-graphics.test.ts',
      'src/__tests__/spatial-layer.test.ts',
      'src/__tests__/spatial-entries.test.ts'
    ],
    minimum: 62
  },
  {
    name: 'pixi',
    directory: 'packages/render-engine-pixi',
    // Retained hierarchy and shared-program GPU proofs own separate contracts.
    // This handoff verifies ordinary initialization without changing those owners.
    files: [
      '--exclude',
      'src/__tests__/retained-hierarchy-browser.test.ts',
      '--exclude',
      'src/__tests__/shared-program-browser.test.ts'
    ],
    minimum: 63
  }
]
const frameworkResults = frameworkChecks.map((check) => {
  const reportPath = path.join(output, `${check.name}-report.json`)

  fs.rmSync(reportPath, { force: true })
  const run = spawnSync(
    process.execPath,
    [
      path.join(root, 'node_modules/vitest/vitest.mjs'),
      'run',
      ...check.files,
      '--no-file-parallelism',
      '--reporter=json',
      '--outputFile',
      reportPath
    ],
    {
      cwd: path.join(root, check.directory),
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024
    }
  )

  fs.writeFileSync(
    path.join(output, `${check.name}-runner.log`),
    (run.stdout ?? '') + (run.stderr ?? '')
  )
  let report

  try {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  } catch {
    /* Missing evidence cannot pass. */
  }

  const assertions =
    report?.testResults?.flatMap((file) => file.assertionResults) ?? []

  return {
    name: check.name,
    pid: run.pid,
    count: assertions.length,
    passed:
      run.status === 0 &&
      report?.success === true &&
      assertions.length >= check.minimum &&
      report.numTotalTests === assertions.length &&
      assertions.every((test) => test.status === 'passed')
  }
})
const rendererPassed = frameworkResults.every((result) => result.passed)
const browserRuns = [
  { name: 'modeling', filter: '--grep-invert' },
  { name: 'zoom', filter: '--grep' }
].map(({ name, filter }) => {
  const run = spawnSync(
    process.execPath,
    [
      path.join(root, 'node_modules/@playwright/test/cli.js'),
      'test',
      filter,
      'zoom-aware',
      '--output',
      path.join(app, 'test-results', name),
      '--reporter=json'
    ],
    // Each complementary group retains the 300 s Playwright watchdog.
    { cwd: app, encoding: 'utf8', timeout: 330000, maxBuffer: 16 * 1024 * 1024 }
  )

  fs.writeFileSync(
    path.join(output, `app-browser-${name}.json`),
    run.stdout ?? ''
  )
  fs.writeFileSync(
    path.join(output, `app-browser-${name}.log`),
    run.stderr ?? ''
  )
  let report

  try {
    report = JSON.parse(run.stdout)
  } catch {
    /* Missing evidence cannot pass. */
  }

  return { name, pid: run.pid, status: run.status, report }
})
const browserPassed = browserRuns.every(
  ({ status, report }) =>
    status === 0 &&
    report?.stats?.expected > 0 &&
    report.stats.unexpected === 0 &&
    report.stats.skipped === 0 &&
    (report.errors?.length ?? 0) === 0
)
const browserReport = {
  suites: browserRuns.flatMap(({ report }) => report?.suites ?? [])
}

fs.writeFileSync(browserPath, JSON.stringify(browserReport))
let unitReport

try {
  unitReport = JSON.parse(fs.readFileSync(unitPath, 'utf8'))
} catch {
  /* Missing evidence cannot pass. */
}

const cases =
  unitReport?.testResults?.flatMap((file) => file.assertionResults) ?? []
const unitPassed =
  unit.status === 0 &&
  unitReport?.success === true &&
  cases.length >= 49 &&
  unitReport.numTotalTests === cases.length &&
  cases.every((c) => c.status === 'passed')
const specs = []

const walk = (suite) => {
  specs.push(...(suite.specs ?? []))
  for (const child of suite.suites ?? []) {
    walk(child)
  }
}

for (const suite of browserReport?.suites ?? []) {
  walk(suite)
}

const current = revision === fingerprint()
let all = unitPassed && current && rendererPassed && browserPassed

for (const [nodeId, patterns] of Object.entries(scopes)) {
  const selected = specs.filter((spec) =>
    patterns.some((pattern) => spec.title.includes(pattern))
  )
  const passed =
    nodeId === 'renderer'
      ? rendererPassed && current
      : unitPassed &&
        current &&
        patterns.every((pattern) =>
          specs.some((spec) => spec.title.includes(pattern))
        ) &&
        selected.every(
          (spec) =>
            spec.ok &&
            spec.tests.length > 0 &&
            spec.tests.every(
              (t) =>
                t.status === 'expected' &&
                t.results.length === 1 &&
                t.results[0].status === 'passed'
            )
        )

  all &&= passed
  const snapshot = store.snapshot(),
    node = snapshot.evaluation.flows[0].nodes.find((n) => n.id === nodeId)

  store.update('modeling', {
    expectedRevision: snapshot.documents[0].revision,
    kind: 'observation',
    value: {
      nodeId,
      criterionId: 'verified',
      kind: 'automated',
      status: passed ? 'passed' : 'failed',
      binding: node.criteria[0].binding,
      actor: 'app-verifier',
      executionId: `app-${browserRuns.map(({ pid }) => pid).join('-')}-${Date.now()}`,
      caseId: nodeId,
      summary: `${cases.length} unit cases; ${selected.length} selected browser cases; source ${current ? 'current' : 'changed'}`,
      at: new Date().toISOString(),
      details:
        nodeId === 'renderer'
          ? frameworkResults.map(
              (result) =>
                `${result.name}: ${result.count} cases - ${result.passed ? 'passed' : 'failed'}`
            )
          : selected.map(
              (spec) => `${spec.ok ? 'passed' : 'failed'}: ${spec.title}`
            )
    }
  })
  console.log(`${nodeId}: ${passed ? 'passed' : 'failed'}`)
}

fs.writeFileSync(
  path.join(output, 'app-verification.json'),
  JSON.stringify(
    {
      source: revision,
      frameworkResults,
      unitPID: unit.pid,
      browserPIDs: browserRuns.map(({ pid }) => pid),
      unitCases: cases.length,
      browserCases: specs.length,
      unitExit: unit.status,
      browserExits: browserRuns.map(({ name, status }) => ({ name, status })),
      passed: all,
      manualVisualReview: 'required separately'
    },
    null,
    2
  ) + '\n'
)
console.log(`Reports: ${output}`)
process.exitCode = all ? 0 : 1
