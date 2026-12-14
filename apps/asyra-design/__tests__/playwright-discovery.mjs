import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

export const appDirectory = fileURLToPath(new URL('../', import.meta.url))

export const listTests = (config, environment = {}) => {
  const result = spawnSync(
    'yarn',
    ['playwright', 'test', '--list', '--config', config],
    {
      cwd: appDirectory,
      encoding: 'utf8',
      env: { ...process.env, ...environment }
    }
  )

  assert.equal(
    result.status,
    0,
    `Playwright discovery failed for ${config}:\n${result.stderr}`
  )

  return result.stdout
}

export const endpointPerformanceEnvironment = {
  ENDPOINT_ARTIFACT_ATTESTED: 'ws://127.0.0.1:4121/collaboration',
  ENDPOINT_PREVIEW_OUT_DIR:
    '/project/apps/asyra-design/tmp/endpoint-preview/current',
  ENDPOINT_RESPONSE_ARTIFACT_ATTESTED: 'a'.repeat(64),
  ENDPOINT_RESPONSE_MANIFEST_PATH:
    '/project/apps/asyra-design/tmp/endpoint-preview/current/__endpoint-test__/server-responses/manifest.json',
  ENDPOINT_GUARD_TOKEN: 'config-contract-token',
  ENDPOINT_GUARD_URL: 'http://127.0.0.1:4319',
  ENDPOINT_OWNER: 'admit-receiver-publication-frames'
}
