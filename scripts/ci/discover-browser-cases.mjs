import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import {
  caseKeys,
  designArgs,
  validateFiles,
  verifyBrowserFiles,
  verifyDesignDiscovery
} from './browser-evidence.mjs'

export function discoverBrowserCases(directory, files, options = {}) {
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    throw new Error('Browser discovery cannot run on a pull request')
  }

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
