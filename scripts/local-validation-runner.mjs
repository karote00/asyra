import {
  hash,
  identityKeys,
  inspectBrowserReport
} from './ci/browser-results.cjs'
import { validReceipt } from './ci/check-receipts.cjs'
import { validWorkspaceResult } from './ci/scope-results.cjs'
import { verifyBrowserCases } from './ci/browser-evidence.mjs'
import { beginBrowserAttempt, sealBrowserRun } from './ci/browser-receipts.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'

function processIdentities() {
  const output = execFileSync('ps', ['-Ao', 'pid=,ppid=,pgid=,lstart='], {
    encoding: 'utf8',
    timeout: 2000,
    maxBuffer: 4 * 1024 * 1024
  })

  return output.split('\n').flatMap((line) => {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/)

    return match
      ? [
          {
            pid: Number(match[1]),
            parent: Number(match[2]),
            group: Number(match[3]),
            started: match[4]
          }
        ]
      : []
  })
}

function ownedDescendantGroups(rootPid) {
  const identities = processIdentities()
  const owned = new Set([rootPid])
  let changed = true

  while (changed) {
    changed = false
    for (const identity of identities) {
      if (owned.has(identity.parent) && !owned.has(identity.pid)) {
        owned.add(identity.pid)
        changed = true
      }
    }
  }

  const groups = new Map()

  for (const identity of identities) {
    // A group is owned only when its leader belongs to this command tree.
    if (!owned.has(identity.pid) || !owned.has(identity.group)) {
      continue
    }

    if (!groups.has(identity.group)) {
      groups.set(identity.group, [])
    }

    groups.get(identity.group).push(identity)
  }

  return groups
}

function signalOwnedGroups(groups, signal) {
  const current = new Map(
    processIdentities().map((identity) => [identity.pid, identity])
  )

  for (const [group, members] of groups) {
    const stillOwned = members.some(
      (member) =>
        current.get(member.pid)?.group === group &&
        current.get(member.pid)?.started === member.started
    )

    if (!stillOwned) {
      continue
    }

    try {
      process.kill(-group, signal)
    } catch (error) {
      if (error.code !== 'ESRCH') {
        throw error
      }
    }
  }
}

function checkEvidence({ evidence, env }, logPath) {
  if (evidence.type === 'exit') {
    return
  }

  if (evidence.type === 'tap') {
    const log = fs.readFileSync(logPath, 'utf8')
    const counts = [...log.matchAll(/^# pass (\d+)$/gm)]
    const failures = [...log.matchAll(/^# fail (\d+)$/gm)]

    if (
      Number(counts.at(-1)?.[1] ?? 0) <= 0 ||
      Number(failures.at(-1)?.[1] ?? -1) !== 0
    ) {
      throw new Error('No executed tests in TAP report')
    }

    return
  }

  const report = JSON.parse(fs.readFileSync(evidence.path, 'utf8'))

  if (evidence.type === 'source-check' || evidence.type === 'workspace') {
    const scope = JSON.parse(
      fs.readFileSync(env.CI_SCOPE_EVIDENCE_FILE, 'utf8')
    )
    const map = scope.relationshipMap
    const identity = scope.identity

    if (
      scope.version !== 2 ||
      !identityKeys.every(
        (key) =>
          identity[key] &&
          identity[key] === env['CI_SCOPE_' + key.toUpperCase()]
      ) ||
      scope.relationshipMapDigest !== env.CI_RELATIONSHIP_MAP_DIGEST ||
      hash(JSON.stringify(map)) !== scope.relationshipMapDigest
    ) {
      throw new Error('Local validation scope does not match this execution')
    }

    if (evidence.type === 'source-check') {
      if (!validReceipt(scope, identity, report, evidence.name)) {
        throw new Error('Source check is missing or failed')
      }
    } else {
      const entry = map.workspaceMatrix.find(
        (item) => item.name === evidence.workspace
      )

      if (!entry || !validWorkspaceResult(scope, identity, entry, report)) {
        throw new Error('Workspace checks are missing or failed')
      }
    }

    return
  }

  if (evidence.type !== 'playwright') {
    throw new Error('Unknown result evidence contract')
  }

  if (evidence.files) {
    verifyBrowserCases(
      evidence.directory ?? 'apps/asyra-design',
      evidence.files,
      evidence.cases,
      report
    )
  }

  const { executed, reportValid } = inspectBrowserReport(report)

  if (!reportValid) {
    throw new Error('E2E has zero executed tests or incomplete results')
  }

  return { executed }
}

function executeOwnedCommand(
  command,
  { repositoryRoot, logPath, signal, onStarted }
) {
  return new Promise((resolve) => {
    const descriptor = fs.openSync(logPath, 'wx', 0o600)
    const child = spawn(command.executable, command.args, {
      cwd: repositoryRoot,
      env: { ...process.env, ...command.env },
      detached: process.platform !== 'win32',
      stdio: ['ignore', descriptor, descriptor],
      shell: false
    })

    fs.closeSync(descriptor)
    let escalation
    let failure
    let stopping = false
    let descendantGroups = new Map()

    const terminate = (name) => {
      if (!child.pid) {
        return
      }

      try {
        if (process.platform === 'win32') {
          child.kill(name)
        } else if (descendantGroups.size) {
          signalOwnedGroups(descendantGroups, name)
        } else {
          process.kill(-child.pid, name)
        }
      } catch (error) {
        if (error.code !== 'ESRCH') {
          failure = error.message
        }
      }
    }

    const abort = () => {
      if (stopping) {
        return
      }

      stopping = true
      if (process.platform !== 'win32') {
        try {
          descendantGroups = ownedDescendantGroups(child.pid)
        } catch (error) {
          failure = `Descendant ownership could not be read: ${error.message}`
        }
      }

      terminate('SIGTERM')
      escalation = setTimeout(() => terminate('SIGKILL'), 5000)
      escalation.unref()
    }

    child.once('error', (error) => {
      failure = error.message
    })
    child.once('close', (exitCode, exitSignal) => {
      clearTimeout(escalation)
      signal?.removeEventListener('abort', abort)
      // Also terminate descendants if the wrapper exited before its children.
      if (signal?.aborted) {
        terminate('SIGKILL')
      }

      resolve({
        pid: child.pid ?? null,
        exitCode,
        exitSignal,
        ownedProcessGroups: [...descendantGroups.keys()],
        ...(failure ? { error: failure } : {})
      })
    })
    signal?.addEventListener('abort', abort, { once: true })
    child.once('spawn', () => {
      onStarted?.(child.pid)
      if (signal?.aborted) {
        abort()
      }
    })
  })
}

export async function runLocalChecks({
  repositoryRoot,
  outputDirectory,
  commands,
  emptyIsNotRequired = false,
  discoverBrowserCases,
  reuse,
  signal,
  verifyInputs,
  onStarted,
  onProgress
}) {
  fs.mkdirSync(outputDirectory, { recursive: true, mode: 0o700 })
  const result = { authority: 'local', status: 'running', checks: [] }
  const keys =
    emptyIsNotRequired && commands.length
      ? JSON.parse(
          fs.readFileSync(path.join(outputDirectory, 'plan.json'), 'utf8')
        ).browserKeys
      : null

  const save = () =>
    fs.writeFileSync(
      path.join(outputDirectory, 'result.json'),
      JSON.stringify(result, null, 2) + '\n',
      { mode: 0o600 }
    )

  const fresh = keys
    ? commands.filter(
        (c) => c.evidence.type === 'workspace' && !reuse?.has(c.id)
      )
    : []
  const group = fresh.length > 1 ? fresh.map((c) => c.id) : []

  for (const [index, command] of commands.entries()) {
    if (signal?.aborted) {
      result.status = 'cancelled'
      break
    }

    if (reuse?.has(command.id)) {
      const check = reuse.get(command.id)

      result.checks.push(check)
      onProgress?.('Reusing ' + command.id + ' from ' + check.reusedFrom)
      save()
      continue
    }

    const logPath = path.join(outputDirectory, `${index + 1}.log`)
    const record = {
      id: command.id,
      status: 'running',
      logPath,
      executable: command.executable,
      args: command.args
    }

    if (keys) {
      record.browserKey = keys[index]
      if (!group.includes(command.id)) {
        beginBrowserAttempt(outputDirectory, index, keys[index])
      } else if (group[0] === command.id) {
        for (const target of fresh) {
          const i = commands.indexOf(target)

          beginBrowserAttempt(outputDirectory, i, keys[i])
        }
      }
    }

    result.checks.push(record)
    save()
    onProgress?.(`Running ${command.id}`)
    if (command.evidence?.files) {
      try {
        if (!keys || !discoverBrowserCases) {
          throw new Error(
            'Local browser discovery requires explicit E2E execution'
          )
        }

        command.evidence.cases = discoverBrowserCases(
          command.evidence.directory ?? 'apps/asyra-design',
          command.evidence.files,
          { env: command.env, cases: command.evidence.cases }
        )
      } catch (error) {
        record.error = error.message
        record.status = 'failed'
        result.status = 'failed'
        break
      }
    }

    const worker = group.includes(command.id)
      ? {
          ...command,
          env: { ...command.env, CI_LOCAL_BUILD_OWNERS: JSON.stringify(group) }
        }
      : command
    const outcome = await executeOwnedCommand(worker, {
      repositoryRoot,
      logPath,
      signal,

      onStarted: (pid) => {
        record.pid = pid
        save()
        onStarted?.(pid)
      }
    })

    Object.assign(record, outcome)
    if (signal?.aborted) {
      record.status = 'cancelled'
    } else if (outcome.exitCode !== 0 || outcome.error) {
      record.status = 'failed'
    } else {
      try {
        record.evidenceSummary = checkEvidence(command, logPath)
        record.status = 'passed'
      } catch (error) {
        record.status = 'failed'
        record.error = error.message
      }
    }

    save()
    if (record.status !== 'passed') {
      result.status = record.status
      break
    }
  }

  try {
    result.sourceVerified = await verifyInputs()
  } catch (error) {
    result.sourceVerified = false
    result.sourceError = error.message
  }

  if (result.status === 'running') {
    result.status = result.sourceVerified ? 'passed' : 'unverified'
    if (result.sourceVerified && emptyIsNotRequired && !commands.length) {
      result.status = 'not-required'
    }
  }

  if (
    emptyIsNotRequired &&
    ['passed', 'not-required'].includes(result.status)
  ) {
    result.digest = sealBrowserRun(outputDirectory, result)
  }

  save()

  return result
}
