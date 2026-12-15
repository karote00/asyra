import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { runtime } from './check-reuse.cjs'
import { digestSelection } from './validation-parity.cjs'
import {
  installationKey,
  reusableTools,
  restoreTools
} from './installed-tools.cjs'

const candidateFile = 'tmp/ci-tools/history.json'

export function probe(event, env, inspectHistory) {
  if (
    env.GITHUB_EVENT_NAME !== 'pull_request' ||
    event.action !== 'synchronize' ||
    event.pull_request.draft ||
    env.CI_CADENCE !== 'change' ||
    env.GITHUB_RUN_ATTEMPT !== '1'
  ) {
    return
  }

  const identity = {
    repository: env.GITHUB_REPOSITORY,
    run: env.GITHUB_RUN_ID,
    attempt: env.GITHUB_RUN_ATTEMPT,
    head: event.pull_request.head.sha,
    base: event.pull_request.base.sha,
    integration: env.GITHUB_SHA
  }

  if (
    !/^[a-f0-9]{40}$/.test(identity.head) ||
    identity.integration !==
      execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  ) {
    return
  }

  const history = inspectHistory(identity, event, env)

  if (!history) {
    return
  }

  const candidate = { identity, history }
  const outputs = ['candidate=' + digestSelection(candidate)]
  const tools =
    history.tools &&
    reusableTools(history, identity, installationKey(), runtime(env))

  if (
    tools &&
    (tools.install.mode === 'project' || env.CI_PARSER_INSTALL === 'tools')
  ) {
    outputs.push('run=' + tools.origin.run)
  }

  fs.mkdirSync(path.dirname(candidateFile), { recursive: true })
  fs.writeFileSync(candidateFile, JSON.stringify(candidate), { flag: 'wx' })
  fs.appendFileSync(env.GITHUB_OUTPUT, outputs.join('\n') + '\n')
}

export function candidateHistory(env) {
  const candidate = JSON.parse(fs.readFileSync(candidateFile, 'utf8'))

  assert.equal(digestSelection(candidate), env.CI_HISTORY_PROBE)

  return candidate
}

export function restore(env) {
  const { identity, history } = candidateHistory(env)
  const tools = reusableTools(
    history,
    identity,
    installationKey(),
    runtime(env)
  )
  const archive = 'tmp/ci-tools/archive/tools.tar.zst'

  if (!tools || !fs.existsSync(archive)) {
    return
  }

  const restored = restoreTools(
    tools,
    () =>
      execFileSync('sha256sum', [archive], {
        encoding: 'utf8'
      }).split(' ')[0],
    () => {
      execFileSync('tar', ['--zstd', '--extract', '--file', archive], {
        stdio: 'inherit'
      })
    }
  )

  if (restored) {
    console.log(
      'Reused verified ' +
        tools.install.mode +
        ' installation from run ' +
        tools.origin.run
    )
    fs.appendFileSync(env.GITHUB_OUTPUT, 'restored=' + tools.digest + '\n')
  } else {
    console.log('Archive digest mismatch. Installing fresh dependencies.')
  }
}
