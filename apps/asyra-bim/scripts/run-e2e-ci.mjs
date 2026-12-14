import process from 'node:process'
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

const app = fileURLToPath(new URL('../', import.meta.url))
const { browserCadence: policy } = JSON.parse(
  readFileSync(
    new URL('../../../scripts/ci-relationships.json', import.meta.url),
    'utf8'
  )
)

// Validate even a spec-only PR without starting the scheduled browser cases.
export function verifyBrowserInventory(cadence) {
  const assigned = [
    ...cadence.bimSmoke,
    ...cadence.bimDaily,
    ...cadence.bimLarge,
    cadence.bimInstance,
    ...cadence.bimHardware,
    ...cadence.bimPreview,
    ...cadence.bimManual
  ]
  const files = readdirSync(path.join(app, 'e2e'), { recursive: true })
    .filter((file) => file.endsWith('.spec.ts'))
    .map((file) => file.slice(0, -'.spec.ts'.length))

  const unassigned = new Set(files)
  const invalid = assigned.filter((name) => !unassigned.delete(name))
  const unknown = [...unassigned]
  const timings = new Set(cadence.bimLarge)

  for (const name of cadence.bimHardwareTimings) {
    if (!timings.delete(name)) {
      invalid.push(name)
    }
  }

  if (unknown.length || invalid.length) {
    throw new Error(
      'Unclassified, missing or duplicate BIM browser specs - ' +
        [...unknown, ...invalid].join(', ')
    )
  }
}

export function browserBatches(inputs) {
  verifyBrowserInventory(policy)
  const files = inputs.length
    ? inputs.map((file) => file.replace(/^apps\/asyra-bim\//, ''))
    : [...policy.bimSmoke, ...policy.bimDaily, ...policy.bimLarge].map(
        (name) => 'e2e/' + name + '.spec.ts'
      )

  if (!files.length || new Set(files).size !== files.length) {
    throw new Error('Empty or duplicate BIM browser selection')
  }

  for (const file of files) {
    if (
      !/^e2e\/[a-z0-9-]+\.spec\.ts$/.test(file) ||
      !existsSync(path.join(app, file))
    ) {
      throw new Error('Invalid BIM browser selection ' + file)
    }
  }

  return files.map((file) => [file])
}

export function browserInvocations(inputs) {
  const file = 'e2e/' + policy.bimInstance + '.spec.ts'

  if (inputs[0] === '--landmark') {
    if (inputs.length !== 2 || !policy.bimLandmarks.includes(inputs[1])) {
      throw new Error('Unknown BIM landmark')
    }

    return [{ files: [file], model: inputs[1] }]
  }

  return browserBatches(inputs).flatMap((files) =>
    files.length === 1 && files[0] === file
      ? policy.bimLandmarks.map((model) => ({ files, model }))
      : [{ files }]
  )
}

export function requireModelResult(model, report) {
  const specs = report.suites.flatMap((suite) => suite.specs)

  if (
    specs.length !== 1 ||
    !specs[0].title.startsWith(model + ' full App keeps instance identity') ||
    specs[0].tests.length !== 1 ||
    specs[0].tests[0].results.length !== 1 ||
    specs[0].tests[0].results[0].status !== 'passed'
  ) {
    throw new Error('Missing or ambiguous instance result - ' + model)
  }
}

async function run() {
  const batches = browserInvocations(process.argv.slice(2))
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
  const target = path.resolve(
    process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ??
      'test-results/browser-report.json'
  )
  const report = { suites: [], errors: [] }

  mkdirSync(path.dirname(target), { recursive: true })
  for (const [index, { files, model }] of batches.entries()) {
    const directory = path.join(app, 'test-results', 'batch-' + index)
    const filter = model
      ? [
          '--grep',
          model + ' full App keeps instance identity',
          '--global-timeout',
          String(30 * 60 * 1000)
        ]
      : []
    const result = path.join(directory, 'report.json')

    process.stdout.write('BIM browser group ' + files.join(', ') + '\n')
    const child = spawn(
      process.execPath,
      [
        cli,
        'test',
        '--config',
        'playwright.ci.config.ts',
        '--output',
        directory,
        ...filter
      ],
      {
        cwd: app,
        stdio: 'inherit',
        env: {
          ...process.env,
          BIM_BROWSER_FILES: JSON.stringify(files),
          PLAYWRIGHT_JSON_OUTPUT_FILE: result
        }
      }
    )

    const stop = () => child.kill('SIGTERM')

    process.once('SIGTERM', stop)
    process.once('SIGINT', stop)
    try {
      const status = await new Promise((resolve, reject) => {
        child.once('error', reject)
        child.once('close', resolve)
      })

      if (status !== 0) {
        throw new Error('BIM browser verification failed - ' + files.join(', '))
      }
    } finally {
      process.off('SIGTERM', stop)
      process.off('SIGINT', stop)
    }

    const current = JSON.parse(readFileSync(result, 'utf8'))

    if (
      !current.suites.length ||
      current.errors?.length ||
      current.stats.unexpected ||
      !current.stats.expected
    ) {
      throw new Error('Incomplete browser report - ' + files.join(', '))
    }

    if (model) {
      requireModelResult(model, current)
    }

    report.suites.push(...current.suites)
  }

  writeFileSync(target, JSON.stringify(report))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await run()
}
