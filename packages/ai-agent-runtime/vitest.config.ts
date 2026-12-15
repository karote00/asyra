import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

const schedule = JSON.parse(
  readFileSync(
    new URL('../../scripts/ci/test-cadence.json', import.meta.url),
    'utf8'
  )
)
const prefix = 'packages/ai-agent-runtime/'
const nativeFiles: string[] =
  schedule.workspaces.manual.NATIVE_DELIVERY_CODEX.filter((file: string) =>
    file.startsWith(prefix)
  ).map((file: string) => file.slice(prefix.length))

if (!nativeFiles.length) {
  throw new Error('Missing native integration tests')
}

export default defineConfig(({ mode }) => ({
  test: {
    ...(mode === 'native'
      ? { include: nativeFiles }
      : { exclude: [...configDefaults.exclude, ...nativeFiles] }),
    testTimeout: 0,
    hookTimeout: 0
  }
}))
