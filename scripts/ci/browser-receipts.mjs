import { browserRoots } from './browser-freshness.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { hash } from './browser-results.cjs'
import { verifyLocalBrowserResult } from './local-browser.mjs'

function requireProof(condition) {
  if (!condition) {
    throw new Error('Missing or changed local E2E evidence')
  }
}

function fileHash(directory, file) {
  requireProof(
    path.resolve(file).startsWith(path.resolve(directory) + path.sep)
  )

  return hash(fs.readFileSync(file))
}

// A newer attempt supersedes an older pass only for its own exact inputs.
// Publish before starting the producer. Only that run can finish its record.
export function beginBrowserAttempt(directory, index, key) {
  requireProof(/^[a-f0-9]{64}$/.test(key))
  const latest = path.join(path.dirname(directory), 'latest')

  fs.mkdirSync(latest, { recursive: true, mode: 0o700 })
  const file = path.join(directory, 'attempt-' + index)

  fs.writeFileSync(
    file,
    JSON.stringify({ id: path.basename(directory), index }),
    { mode: 0o600 }
  )
  fs.renameSync(file, path.join(latest, key))
}

function currentAttempt(root, key, command, cache) {
  try {
    const { id, index } = JSON.parse(
      fs.readFileSync(path.join(root, 'latest', key), 'utf8')
    )

    if (!/^[a-z0-9-]+$/.test(id) || !Number.isSafeInteger(index) || index < 0) {
      return false
    }

    const { result, plan } = readBrowserRun(
      path.join(root, id),
      new Set(),
      cache
    )

    if (
      plan.browserKeys[index] !== key ||
      plan.commands[index].id !== command.id
    ) {
      return false
    }

    const check = result.checks[index]

    return (
      result.sourceVerified === true &&
      check.id === command.id &&
      check.browserKey === key &&
      check.status === 'passed' &&
      check.exitCode === 0 &&
      !check.error &&
      !check.exitSignal &&
      !check.reusedFrom
    )
  } catch {
    return false
  }
}

export function assertCurrentAttempts(directory, plan, commands) {
  const cache = new Map()

  requireProof(
    commands.every((command, i) =>
      currentAttempt(
        path.dirname(directory),
        plan.browserKeys[i],
        command,
        cache
      )
    )
  )
}

export function sealBrowserRun(directory, result) {
  const bytes = fs.readFileSync(path.join(directory, 'plan.json'))
  const { commands } = JSON.parse(bytes)
  const combined =
    result.checks.filter(
      (check, i) =>
        !check.reusedFrom && commands[i].evidence.type === 'workspace'
    ).length > 1
  const outputs = result.checks.map((check, i) => {
    if (check.reusedFrom) {
      return check.originDigest
    }

    const evidence = commands[i].evidence
    const files = [check.logPath]

    if (['workspace', 'playwright'].includes(evidence.type)) {
      files.push(evidence.path)
    }

    return files.map((file) => fileHash(directory, file))
  })

  return hash(
    JSON.stringify([
      path.basename(directory),
      hash(bytes),
      fileHash(directory, path.join(directory, 'scope-evidence.json')),
      ...(combined
        ? [fileHash(directory, path.join(directory, 'local-builds.json'))]
        : []),
      outputs,
      result.checks,
      result.sourceVerified,
      result.status
    ])
  )
}

// A hit points straight to its original producer. No current-run workspace
// report is synthesized and no local receipt can enter the hosted CI protocol.
export function readBrowserRun(directory, seen = new Set(), cache = new Map()) {
  if (cache.has(directory)) {
    return cache.get(directory)
  }

  requireProof(!seen.has(directory))
  seen.add(directory)
  try {
    const read = (name) =>
      JSON.parse(fs.readFileSync(path.join(directory, name + '.json')))

    const plan = read('plan')
    const result = read('result')

    verifyLocalBrowserResult(plan, plan.commands, plan, result)
    requireProof(result.digest === sealBrowserRun(directory, result))
    for (const [i, check] of result.checks.entries()) {
      if (!check.reusedFrom) {
        continue
      }

      requireProof(/^[a-z0-9-]+$/.test(check.reusedFrom))
      const origin = readBrowserRun(
        path.join(path.dirname(directory), check.reusedFrom),
        seen,
        cache
      )
      const j = origin.result.checks.findIndex((c) => c.id === check.id)

      requireProof(
        j >= 0 &&
          !origin.result.checks[j].reusedFrom &&
          origin.plan.browserKeys[j] === plan.browserKeys[i] &&
          origin.result.digest === check.originDigest &&
          isDeepStrictEqual(check, {
            ...origin.result.checks[j],
            reusedFrom: check.reusedFrom,
            originDigest: check.originDigest
          })
      )
    }

    const run = {
      plan,
      result,
      id: path.basename(directory),
      root: path.dirname(directory)
    }

    cache.set(directory, run)

    return run
  } catch (error) {
    throw new Error(
      'Missing, failed or stale local E2E evidence - ' +
        path.basename(directory),
      { cause: error }
    )
  } finally {
    seen.delete(directory)
  }
}

export function reusableBrowserChecks(plan, commands, previous) {
  const hits = new Map()
  const cache = new Map()

  for (const [i, command] of commands.entries()) {
    const j = previous.plan.commands.findIndex((c) => c.id === command.id)

    if (
      j < 0 ||
      plan.browserKeys[i] !== previous.plan.browserKeys[j] ||
      !currentAttempt(previous.root, plan.browserKeys[i], command, cache)
    ) {
      continue
    }

    const check = previous.result.checks[j]

    hits.set(
      command.id,
      check.reusedFrom
        ? check
        : {
            ...check,
            reusedFrom: previous.id,
            originDigest: previous.result.digest
          }
    )
  }

  // A cached build receipt does not supply build outputs for a fresh run.
  for (const command of commands) {
    if (
      !command.id.startsWith('e2e-') ||
      command.id === 'e2e-discovery' ||
      hits.has(command.id)
    ) {
      continue
    }

    for (const dir of browserRoots(
      command,
      plan.relationshipMap.workspaceGraph
    )) {
      const workspace = plan.workspaceMatrix.find((w) => w.directory === dir)

      requireProof(workspace)
      hits.delete(workspace.name)
    }
  }

  return hits
}
