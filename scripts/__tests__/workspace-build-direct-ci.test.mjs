import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  repositoryRoot,
  countUtilsBuildExecutions,
  runOwnedBuildCommand
} from './workspace-build-validation-helpers.mjs'

test(
  'CI direct Starter build runs Framework dependencies once and emits valid artifacts',
  { timeout: Infinity },
  async () => {
    const result = await runOwnedBuildCommand(
      'yarn',
      ['workspace', '@asyra/starter-app', 'build'],
      { githubActions: true, timeoutMs: 75_000 }
    )

    assert.equal(result.code, 0, result.output.slice(-4000))
    assert.equal(countUtilsBuildExecutions(result.output), 1)
    await assertStarterBuildArtifacts()
  }
)

async function assertStarterBuildArtifacts() {
  assertStarterArtifact(
    fs.existsSync(
      path.join(repositoryRoot, 'apps/starter-app/dist/frontend/index.html')
    ),
    'Starter frontend output'
  )
  const utils = await import(
    pathToFileURL(path.join(repositoryRoot, 'packages/utils/dist/index.js'))
  )
  const props = await import(
    pathToFileURL(
      path.join(
        repositoryRoot,
        'packages/props-manager/dist/components/base.js'
      )
    )
  )

  assertStarterArtifact(
    typeof utils.Setter === 'function',
    '@asyra/utils Setter'
  )
  assertStarterArtifact(typeof props.default === 'function', 'BaseProperty')
}

function assertStarterArtifact(passed, artifact) {
  if (!passed) {
    throw new Error(`Missing built Starter artifact: ${artifact}`)
  }
}
