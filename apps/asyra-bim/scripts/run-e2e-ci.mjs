import process from 'node:process'
import { spawn } from 'node:child_process'
import { browserInvocations, requireModelResult } from './browser-batches.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'

const app = fileURLToPath(new URL('../', import.meta.url))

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
