import process from 'node:process'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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

// Each group gets the existing Playwright global hang guard and one owned server.
export function browserBatches(inputs) {
  const files = inputs.length
    ? inputs.map((file) => file.replace(/^apps\/asyra-bim\//, ''))
    : [...policy.bimSmoke, ...policy.bimDaily, ...policy.bimLarge].map(
        (name) => 'e2e/' + name + '.spec.ts'
      )

  if (!files.length || new Set(files).size !== files.length) {
    throw new Error('Empty or duplicate BIM browser selection')
  }

  const groups = new Map()

  for (const file of files) {
    if (
      !/^e2e\/[a-z0-9-]+\.spec\.ts$/.test(file) ||
      !existsSync(path.join(app, file))
    ) {
      throw new Error('Invalid BIM browser selection ' + file)
    }

    const name = path.basename(file, '.spec.ts')
    let key = name

    if (policy.bimSmoke.includes(name)) {
      key = 'smoke'
    } else if (
      policy.bimDaily.includes(name) &&
      ![
        'instance-editing',
        'group-disclosure',
        'landmark-group-hover',
        'tree-pointer'
      ].includes(name)
    ) {
      key = 'editor'
    }

    if (!groups.has(key)) {
      groups.set(key, [])
    }

    groups.get(key).push(file)
  }

  return [...groups.values()]
}

async function run() {
  const batches = browserBatches(process.argv.slice(2))
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
  const target = path.resolve(
    process.env.PLAYWRIGHT_JSON_OUTPUT_FILE ??
      'test-results/browser-report.json'
  )
  const report = { suites: [], errors: [] }

  mkdirSync(path.dirname(target), { recursive: true })
  for (const [index, files] of batches.entries()) {
    const directory = path.join(app, 'test-results', 'batch-' + index)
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
        directory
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

    report.suites.push(...current.suites)
  }

  writeFileSync(target, JSON.stringify(report))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await run()
}
