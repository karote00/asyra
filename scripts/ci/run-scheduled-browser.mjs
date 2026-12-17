import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { scheduledBrowserArgs } from './browser-policy.cjs'

const root = fileURLToPath(new URL('../../', import.meta.url))

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    throw new Error('Pull requests cannot execute browser checks')
  }

  const cwd = process.cwd()
  const args = scheduledBrowserArgs(
    path.relative(root, cwd),
    process.argv.slice(2),
    process.env.CI_SCOPE_REPOSITORY === 'local',
    process.env.SCHEDULED_BROWSER_CADENCE,
    process.env.PLAYWRIGHT_JSON_OUTPUT_FILE
  )
  const cli = createRequire(path.join(cwd, 'package.json')).resolve(
    '@playwright/test/cli'
  )

  execFileSync(process.execPath, [cli, ...args], { cwd, stdio: 'inherit' })
}
