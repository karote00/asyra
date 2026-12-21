import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { sampleInputs } from './sample-inputs.mjs'

const [revision, file, cache] = process.argv.slice(2)

const load = (name) =>
  import(pathToFileURL(path.resolve('scripts/ci/' + name + '.mjs')))

const trees = await load('planning/trees')
const { gitCandidate, gitBytes, blobId } = trees
const { digest } = await load('planning/identity')
const { planSources } = await load('planning/sources')
const { executeGroup, collectGroups } = await load('execution/group')
const { makeReceipt, collectPrior } = await load('hosted/receipts')
const env = {
  repo: 'local/source',
  domain: 'hosted',
  event: 'pr',
  producer: 'local-measurement',
  fork: false,
  attempt: 1,
  platform: [process.platform, process.arch, process.version].join('-'),
  policy: digest(revision),
  base: revision,
  tree: revision,
  head: revision,
  run: 1,
  request: 1
}
const { current: initial } = gitCandidate({ identity: env })()

for (const name of [
  'planning/sources',
  'planning/trees',
  'planning/plan',
  'operations/test-index',
  'execution/group',
  'hosted/receipts'
]) {
  const f = 'scripts/ci/' + name + '.mjs'

  assert.equal(blobId(fs.readFileSync(f)), initial.entries.get(f).oid)
}

const implementation = gitBytes(['rev-parse', revision + '^{commit}'])
  .toString()
  .trim()
const snapshots = sampleInputs(trees, initial.entries, file)
const runs = []
const docs = new Map()
const scenarios = []
let previous
let acceptedBase = revision

for (const [i, name] of ['cold', 'cross', 'changed', 'identical'].entries()) {
  const run = i + 1
  const request = i === 0 ? 1 : 2
  const edit = Math.min(run, 3)
  const change = snapshots.change(edit)
  const { base, current, counts } = snapshots.scenario(i === 0 ? 0 : 1, change)
  const head = digest([revision, file, edit]).slice(0, 40)
  const identity = {
    ...env,
    run,
    request,
    base: acceptedBase,
    head,
    tree: head,
    integration: head
  }
  const start = performance.now()
  const prior = collectPrior(identity, runs, (r) => docs.get(r.id))
  let index,
    parsed = 0,
    reused = 0
  const plan = await planSources({
    identity,
    history: prior.history,

    collect: () => ({ base, current }),

    observeSyntax: (row) => (row.reused ? reused++ : parsed++),

    priorIndex: previous && {
      ...previous,
      ...(name === 'cross' ? { sourceRequest: 1 } : {}),

      authenticate: (content) => content === previous.content
    },

    saveIndex: (value) => {
      index = value
    }
  })
  const ready = performance.now()
  const groups = []
  const workerReads = []

  for (const group of plan.groups) {
    const reader = snapshots.worker(
      plan.resources.find((row) => row.kind === 'checkout').entries,
      change
    )

    workerReads.push(reader.counts)
    const parent = fs.mkdtempSync(path.resolve('group-'))

    try {
      groups.push(
        await executeGroup(plan, group.id, {
          parent,
          source: reader.source,
          prefetch: reader.prefetch,
          cache
        })
      )
    } finally {
      fs.rmSync(parent, { recursive: true, force: true })
    }
  }

  const executed = performance.now()
  const result = collectGroups(plan, groups, {
    current: identity,
    originals: prior.originals,

    authenticate: (g) => groups.includes(g)
  })
  const doc = makeReceipt(plan, result, groups, [])
  const end = performance.now()
  const objects = groups.flatMap((g) => g.objects)
  const required = [...plan.required].sort()
  const outcomes = result.outcomes
    .filter((row) => required.includes(row.id))
    .map(({ id, status }) => ({ id, status }))
    .sort((a, b) => (a.id < b.id ? -1 : 1))

  assert.equal(result.conclusion, 'success')
  assert.equal(result.outcomes.length, required.length + plan.prepare.length)
  assert.ok(result.outcomes.every((row) => row.status === 'passed'))

  const ms = (n) => Math.round(n * 1000) / 1000

  scenarios.push({
    name,
    patch: change.patch,
    plannerReads: counts,
    workerReads,
    required,
    outcomes,
    parsed,
    reused,
    commands: groups.flatMap((g) => g.launches).length,
    reports: doc.reports.length,
    preparation: [...plan.prepare].sort(),
    groups: groups.length,
    reusedResults: plan.reused.length,
    builds: doc.reports.filter((r) => r.id.startsWith('build:')).length,
    installations: groups.flatMap((g) => g.effects).length,
    objects: objects.length,
    transferredBytes: objects.reduce((n, o) => n + o.bytes, 0),
    indexBytes: gzipSync(JSON.stringify(index)).length,
    audits: doc.reports.flatMap((r) =>
      r.observed.checked ? [r.observed.checked.length] : []
    ),
    timings: {
      setup: groups.reduce((sum, g) => sum + g.timing.preparationMs, 0),
      tools: groups
        .flatMap((g) => g.timing.tools)
        .reduce((sum, row) => sum + row.ms, 0),
      planning: ms(ready - start),
      worker: ms(executed - ready),
      validation: ms(end - executed),
      total: ms(end - start)
    }
  })
  if (name === 'cold') {
    acceptedBase = head
  } else {
    docs.set(run, doc)
    const repo = { full_name: identity.repo }

    runs.push({
      id: run,
      run_started_at: new Date(Date.UTC(2026, 0, 1, 0, run)).toISOString(),
      updated_at: new Date(Date.UTC(2026, 0, 1, 0, run, 30)).toISOString(),
      run_attempt: 1,
      head_sha: head,
      event: 'pull_request',
      path: '.github/workflows/main.yml',
      status: 'completed',
      conclusion: 'success',
      repository: repo,
      head_repository: repo,
      pull_requests: [{ number: request }]
    })
  }

  previous = index
  console.error(
    name +
      ' - ' +
      required.length +
      ' obligations, ' +
      groups.length +
      ' groups'
  )
}

console.log(
  JSON.stringify({
    revision,
    implementation,
    file,
    source: snapshots.source,
    lock: initial.entries.get('yarn.lock').oid,
    scenarios
  })
)
