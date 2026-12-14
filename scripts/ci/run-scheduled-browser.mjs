import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { validSelection, scheduledFiles } from './browser-policy.cjs'

const root = fileURLToPath(new URL('../../', import.meta.url))

// Workspace scripts are callable outside the workflow. Never hand Playwright
// an empty filter or let a CLI option bypass the planned file list.
export function scheduledBrowserArgs(directory, inputs, local = false) {
  if (
    !scheduledFiles(directory, 'weekly') ||
    !inputs.every((file) => file.startsWith(directory + '/')) ||
    !(local ? ['local'] : ['change', 'daily', 'weekly']).some((cadence) =>
      validSelection('related', inputs, cadence, directory)
    )
  ) {
    throw new Error(
      'Expected an exact scheduled browser selection for ' + directory
    )
  }

  const files = inputs.map((file) => file.slice(directory.length + 1))

  return [
    'test',
    '--config',
    'playwright.config.ts',
    '--reporter=line,json',
    ...files
  ]
}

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
    process.env.CI_SCOPE_REPOSITORY === 'local'
  )
  const cli = createRequire(path.join(cwd, 'package.json')).resolve(
    '@playwright/test/cli'
  )

  execFileSync(process.execPath, [cli, ...args], { cwd, stdio: 'inherit' })
}
