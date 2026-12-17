import { configDefaults, defineConfig } from 'vitest/config'
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'

const schedule = JSON.parse(
  readFileSync(
    new URL('../../scripts/ci/test-cadence.json', import.meta.url),
    'utf8'
  )
)
const prefix = 'packages/render-engine-pixi/'
export const browserFiles: string[] =
  schedule.workspaces.manual.HIERARCHY_PROBE_BROWSER.filter((file: string) =>
    file.startsWith(prefix)
  ).map((file: string) => file.slice(prefix.length))

if (!browserFiles.length) {
  throw new Error('Missing Pixi browser tests')
}

export default defineConfig({
  test: {
    outputFile: { junit: 'coverage/junit.xml' },
    exclude: [...configDefaults.exclude, 'dist/**', ...browserFiles],
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'node'
  }
})
