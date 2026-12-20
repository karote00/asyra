import { runCommands, testConcurrency } from './test-scheduling.mjs'
import { audit } from './audit.mjs'
import { supportedNode } from './node-probes.mjs'
import { runVitest } from './vitest.mjs'
import { bundle } from './bundler.mjs'
import { compileTypes } from './compiler.mjs'
import { buildStore } from './build-store.mjs'
import assert from 'node:assert/strict'
import { digest, isDigest, validateCandidate } from '../planning/identity.mjs'
import { snapshotReader } from './materialize.mjs'
import { toolStore } from './installation.mjs'
import { fileBatch } from './file-batch.mjs'
import { isolatedNode, verifyNode } from './node.mjs'
import { acceptReports } from './accept.mjs'
import { blobId } from '../planning/trees.mjs'

function unique(values) {
  const set = new Set(values)

  assert.equal(set.size, values.length, 'Duplicate worker record')

  return set
}

function assets(plan) {
  const all = new Map(plan.resources.map((row) => [row.key, row]))

  assert.equal(all.size, plan.resources.length)
  const [checkout, ...extra] = plan.resources.filter(
    (row) => row.kind === 'checkout'
  )

  assert.equal(extra.length, 0)
  assert.equal(Boolean(checkout), plan.execute.length > 0)
  if (checkout) {
    assert.deepEqual(
      unique(checkout.paths),
      new Set(Object.keys(checkout.entries))
    )
  }

  return { checkout, all }
}

function commands(plan, group) {
  const batches = new Map()
  const commands = []

  for (const id of group.operations) {
    const item = plan.operations[id]
    const { runner } = item.operation

    assert.equal(id, item.operation.id)
    assert.equal(item.status, 'execute')
    if (['dependency', 'naming', 'eslint'].includes(runner)) {
      const index = runner + ' ' + item.tools.join(',')

      if (!batches.has(index)) {
        const command = { runner, items: [] }

        batches.set(index, command)
        commands.push(command)
      }

      batches.get(index).items.push(item)
    } else {
      assert.ok(
        (runner === 'node' &&
          supportedNode(item.operation) &&
          (!item.operation.needs.length || item.operation.mounts?.length)) ||
          ['audit', 'vitest', 'supervised', 'tsc'].includes(runner) ||
          (runner === 'build' &&
            ['tsc', 'vite', 'node', 'next'].includes(item.operation.tool)),
        'Unsupported worker - ' + id
      )
      commands.push({ runner, items: [item] })
    }
  }

  return commands
}

function restoredProducts(plan, group) {
  return new Set(
    group.operations.flatMap((id) => {
      const operation = plan.operations[id].operation

      return (operation.mounts ?? operation.needs).filter(
        (upstream) => plan.operations[upstream].status === 'restore'
      )
    })
  )
}

export async function executeGroup(
  plan,
  id,
  { parent, source: load, objects, cache, installations, builds }
) {
  validateCandidate(plan.identity)
  const group = plan.groups.find((g) => g.id === id)

  assert.ok(group?.operations.length, 'Unknown group')
  const work = commands(plan, group)
  const { all, checkout } = assets(plan)
  const inputs = new Set(
    group.operations.flatMap((key) => plan.operations[key].operation.inputs)
  )
  const demanded = new Set(
    group.operations.flatMap((key) => plan.operations[key].tools)
  )

  for (const key of demanded) {
    for (const file of all.get(key).inputs) {
      inputs.add(file)
    }
  }

  const archive = buildStore(builds)

  for (const id of restoredProducts(plan, group)) {
    const item = plan.operations[id]

    archive.restore(id, all.get(item.key))
  }

  const records = []
  const source = snapshotReader(checkout.entries, (file) => {
    assert.ok(inputs.has(file))
    const { oid } = checkout.entries[file]
    const prior = objects?.get(oid)
    const data = prior ?? load(file)

    assert.equal(
      blobId(data, oid.length),
      oid,
      'Damaged source object - ' + file
    )
    if (prior == null) {
      objects?.put(oid, data)
    }

    records.push({
      file,
      oid,
      bytes: data.length,
      source: prior == null ? 'fetch' : 'reuse'
    })

    return data
  })
  const store = toolStore({
    parent,
    source,
    cache,
    restore: installations?.restore,
    authenticate: installations?.authenticate
  })
  const prepared = new Map()

  for (const key of demanded) {
    const tool = store.prepare(all.get(key))

    prepared.set(key, tool)
    if (store.effects.at(-1).action === 'install') {
      installations?.save(tool)
    }
  }

  const batches = await runCommands(
    work,
    testConcurrency(),
    async ({ runner, items }) => {
      const reports = []
      const [{ operation, key, tools }] = items

      assert.ok(tools.length <= 1)
      const tool = prepared.get(tools[0])

      if (runner === 'audit') {
        reports.push(audit({ item: items[0], source, parent }))
      } else if (runner === 'node') {
        const observed = isolatedNode(operation, source, parent, tool, archive)

        verifyNode(operation, observed, tool)
        reports.push({
          id: operation.id,
          key,
          status: 'passed',
          pid: observed.pid,
          observed
        })
      } else if (runner === 'vitest' || runner === 'supervised') {
        reports.push(
          await runVitest({ item: items[0], source, parent, tool, archive })
        )
      } else if (runner === 'tsc' || runner === 'build') {
        const run = ['node', 'vite', 'next'].includes(operation.tool)
          ? bundle
          : compileTypes

        reports.push(run({ item: items[0], source, parent, tool, archive }))
      } else {
        reports.push(...fileBatch({ items, source, parent, tool }))
      }

      return reports
    }
  )
  const reports = batches.flat()
  const launches = work.map(({ runner, items }, index) => ({
    runner,
    ids: items.map((row) => row.operation.id),
    pid: batches[index][0].pid
  }))

  return {
    id,
    plan: digest(plan),
    identity: plan.identity,
    status: 'success',
    objects: records,
    effects: store.effects,
    restored: archive.effects,
    launches,
    reports
  }
}

function checkWork(result, group, plan, { all, checkout }, consumed) {
  const byId = new Map(result.reports.map((r) => [r.id, r]))

  assert.equal(byId.size, result.reports.length)
  assert.deepEqual(new Set(byId.keys()), unique(group.operations))
  const work = commands(plan, group)

  assert.deepEqual(
    result.launches,
    work.map(({ runner, items }) => ({
      runner,
      ids: items.map((item) => item.operation.id),
      pid: byId.get(items[0].operation.id).pid
    }))
  )
  unique(result.launches.map((r) => r.pid))
  for (const { pid, ids } of result.launches) {
    for (const id of ids) {
      assert.equal(byId.get(id).pid, pid)
    }
  }

  const inputs = new Set(
    group.operations.flatMap((id) => plan.operations[id].operation.inputs)
  )
  const targets = new Set(
    group.operations.flatMap((id) => plan.operations[id].tools)
  )

  assert.deepEqual(unique(result.effects.map((e) => e.key)), targets)
  for (const {
    key,
    action,
    pid,
    digest: hash,
    bytes,
    members
  } of result.effects) {
    assert.ok(
      ['install', 'restore'].includes(action) &&
        !consumed.has(key) &&
        isDigest(hash)
    )
    assert.ok([bytes, members].every((n) => Number.isSafeInteger(n) && n > 0))
    consumed.add(key)
    if (action === 'install') {
      assert.ok(Number.isSafeInteger(pid) && pid > 0)
      for (const file of all.get(key).inputs) {
        inputs.add(file)
      }
    } else {
      assert.equal(pid, undefined)
    }
  }

  assert.deepEqual(
    unique(result.restored.map((r) => r.id)),
    restoredProducts(plan, group)
  )
  for (const { id, key, digest: hash, bytes, members } of result.restored) {
    const resource = all.get(key)

    assert.ok(
      !consumed.has(key) &&
        resource.kind === 'build' &&
        resource.digest === hash
    )
    assert.ok([bytes, members].every((n) => Number.isSafeInteger(n) && n > 0))
    assert.equal(plan.operations[id].key, key)
    consumed.add(key)
  }

  const objects = unique(result.objects.map((o) => o.oid))

  assert.deepEqual(
    objects,
    new Set([...inputs].map((file) => checkout.entries[file].oid)),
    'Checkout coverage'
  )
  for (const { file, oid, source, bytes } of result.objects) {
    assert.ok(inputs.has(file) && ['fetch', 'reuse'].includes(source))
    const entry = checkout.entries[file]

    assert.equal(oid, entry.oid)
    assert.ok(Number.isSafeInteger(bytes) && bytes >= 0)
    if (entry.size !== undefined) {
      assert.equal(bytes, entry.size)
    }
  }
}

export function collectGroups(
  plan,
  results,
  { originals, current, authenticate }
) {
  assert.deepEqual(current, plan.identity, 'Candidate changed')
  const groups = new Map(plan.groups.map((g) => [g.id, g]))

  assert.deepEqual(
    unique(results.map((r) => r.id)),
    unique(plan.groups.map((g) => g.id))
  )
  assert.deepEqual(
    unique(plan.groups.flatMap((g) => g.operations)),
    unique(plan.execute)
  )
  const hash = digest(plan)
  const materials = assets(plan)
  const consumed = new Set()

  for (const result of results) {
    assert.equal(authenticate(result), true, 'Unverified worker')
    assert.deepEqual(result.identity, plan.identity)
    assert.equal(result.plan, hash)
    assert.equal(result.status, 'success')
    checkWork(result, groups.get(result.id), plan, materials, consumed)
  }

  assert.deepEqual(
    consumed,
    unique(
      plan.resources
        .filter((r) => ['tools', 'installation', 'build'].includes(r.kind))
        .map((r) => r.key)
    )
  )

  return acceptReports(
    plan,
    results.flatMap((r) => r.reports),
    originals
  )
}
