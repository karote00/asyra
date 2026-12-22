import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { collectLocalInputs, readGit } from '../local-validation-inputs.mjs'
import { planSources } from './planning/sources.mjs'
import { gitCandidate } from './planning/trees.mjs'
import { localEvent } from './planning/events.mjs'
import { digest } from './planning/identity.mjs'

const git = (...args) => readGit(process.cwd(), args).trim()

export async function sourceCandidate(
  inputs,
  { full = false, worktree = true } = {}
) {
  const identity = localEvent({
    base: inputs.baseRevision,
    head: inputs.headRevision,
    repo: 'local',
    producer: 'local',
    platform: [process.platform, process.arch, process.version].join('-'),
    policy: 'source-v1',
    run: 1,
    attempt: 1
  })
  const snapshots = gitCandidate({ identity, worktree })()
  const plan = await planSources({
    identity,

    collect: () => snapshots,

    full
  })

  return { plan, source: snapshots.current }
}

export async function checkTarget(inputs, ref = 'refs/remotes/origin/main') {
  const head = inputs.headRevision
  const target = git(
    'rev-parse',
    '--verify',
    '--end-of-options',
    ref + '^{commit}'
  )
  const base = git('merge-base', head, target)

  if (target === base) {
    return
  }

  const paths = readGit(process.cwd(), [
    'diff',
    '--name-only',
    '-z',
    '--no-renames',
    base,
    target,
    '--'
  ])
    .split('\0')
    .filter(Boolean)

  function stop(reason) {
    throw Error(
      'Target changes affect ' +
        reason +
        '. Rebase and revalidate before handoff.'
    )
  }

  const shared = paths.find(
    (file) =>
      inputs.changedPaths.includes(file) && path.basename(file) !== '.gitignore'
  )

  if (shared) {
    stop(shared)
  }

  const planned = async (revision) =>
    (
      await sourceCandidate(
        { headRevision: revision, baseRevision: base },
        { worktree: false }
      )
    ).plan

  const candidate = await planned(head)
  const drift = await planned(target)
  const operations = new Set(candidate.required)
  const common = drift.required.find((id) => operations.has(id))

  if (common) {
    stop(common)
  }

  if (
    git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}') !==
    target
  ) {
    stop(ref)
  }
}

export async function withLocalSourceDirectory(root, execute) {
  // Tools can redact UUIDs in reported paths. Keep receipt IDs out of the
  // execution tree and reserve a fresh directory atomically for each run.
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  const parent = fs.mkdtempSync(path.join(root, 'run-'))

  try {
    return await execute(parent)
  } finally {
    fs.rmSync(parent, { recursive: true, force: true })
  }
}

export async function localSource(options, inputs) {
  const { plan, source } = await sourceCandidate(inputs, options)

  if (options.json) {
    console.log(JSON.stringify(plan))
  } else {
    console.log(
      'Affected source operations - ' +
        plan.required.length +
        ' required, ' +
        plan.groups.length +
        ' groups'
    )
    for (const group of plan.groups) {
      console.log(group.id + ' - ' + group.operations.length + ' operations')
    }
  }

  if (!options.run) {
    return plan
  }

  const { executeGroup, collectGroups } = await import('./execution/group.mjs')
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir')
  const root = path.join(path.dirname(common), 'tmp', 'ci-local-source')

  return withLocalSourceDirectory(root, async (parent) => {
    const groups = []

    for (const group of plan.groups) {
      console.log('Running ' + group.id)
      groups.push(
        await executeGroup(plan, group.id, {
          parent,
          source: source.bytes,
          cache: path.resolve('.yarn/cache')
        })
      )
    }

    const current = collectLocalInputs({ base: inputs.baseRevision })

    assert.equal(current.identity, inputs.identity, 'Local candidate changed')
    const receipt = collectGroups(plan, groups, {
      current: plan.identity,
      originals: [],

      authenticate: (row) => groups.includes(row)
    })
    const folder = path.resolve('tmp/local-validation', randomUUID())

    fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
    for (const [name, record] of Object.entries({ plan, groups, receipt })) {
      fs.writeFileSync(
        path.join(folder, name + '.json'),
        JSON.stringify(record),
        { mode: 0o600, flag: 'wx' }
      )
    }

    console.log('Validated source plan ' + digest(plan) + ' - ' + folder)

    return receipt
  })
}
