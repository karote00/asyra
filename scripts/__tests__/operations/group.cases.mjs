import fs from 'node:fs'
import {
  workerAssets,
  resources,
  verifyMaterials
} from '../../ci/hosted/materials.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { identity } from './plan-examples.mjs'
import { sim } from './expectations.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { fileChecks } from '../../ci/operations/file-checks.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { execFileSync } from 'node:child_process'
import { runWorker } from '../../ci/hosted/jobs.mjs'
import { readGroups } from '../../ci/hosted/transfer.mjs'
import { collectGroups } from '../../ci/execution/group.mjs'
import { compareWork } from './oracle.mjs'

const title =
  'CI stages the immutable worker plan before running the portable supervisor oracles'
const direct = [
  sim,
  '.github/workflows/main.yml',
  'apps/asyra-sim/package.json'
].sort()
const ids = ['dependency', 'eslint', 'naming', 'test'].map(
  (kind) => kind + ':' + sim
)
const nodeId = ids.at(-1)

const checksum = (outcome) => digest(outcome)

test('2224 - cold, changed and proven Sim selections charge actual bytes, tools, processes and cases exactly once', async (t) => {
  const inventory = workingSource()
  const parent = testFolder(t)
  const cache = path.resolve('.yarn/cache')
  const subjects = fileChecks(inventory).filter((row) => ids.includes(row.id))

  assert.equal(subjects.length, 3)
  const registry = resourceIndex({ ...inventory, platform: process.platform })
  const rows = [
    ...subjects,
    {
      id: nodeId,
      runner: 'node',
      owner: 'apps/asyra-sim',
      args: ['--test', sim],
      events: ['pr'],
      inputs: direct,
      cases: [{ file: sim, line: 6, column: 1, count: 1, title }]
    }
  ]
  const inputs = new Set(rows.flatMap((row) => row.inputs))
  const snapshot = inventory.select({ inputs: [...inputs] })

  for (const row of subjects) {
    for (const { material } of registry.resources(row)) {
      inventory.select(material)
    }
  }

  const base = { entries: new Map(Object.entries(snapshot.entries)) }
  const graph = operationGraph({
    files: [...base.entries.keys()],
    declarations: rows
  })
  const documents = []
  const remote = {
    api(route) {
      return documents.find(({ run }) => route === 'actions/runs/' + run.id)
        ?.run
    },

    prime(routes) {
      assert.equal(new Set(routes).size, routes.length)
    },

    stage(assets) {
      assert.ok(assets.every((asset) => asset === true))
    },

    entry: () => true,

    file(run, name, member, dest) {
      const [prefix, bucket] = name.split('-')

      assert.equal(prefix, 'source')
      const file = path.join(parent, String(run.id), bucket, member)

      return dest ? fs.copyFileSync(file, dest) : fs.readFileSync(file)
    }
  }
  const records = []
  const saved = new Map()
  let pass = 0
  const request = identity()
  const auth = {
    authenticate: (row) => records.includes(row),

    complete: true,
    records
  }
  const originals = {
    load(proof) {
      return saved.get(proof.digest)
    },

    authenticate: (proof, report) =>
      proof.run === 2 && saved.get(proof.digest) === report
  }

  for (const suffix of ['a', 'b', 'b']) {
    let decisions = 0
    const bytes = Buffer.from(inventory.read(sim) + '\n// ' + suffix + '\n')
    const current = {
      entries: new Map(base.entries).set(sim, {
        mode: '100644',
        oid: blobId(bytes),
        size: bytes.length
      })
    }
    const plan = planCandidate({
      identity: { ...identity(++pass), platform: process.platform },

      collect() {
        decisions++

        return { base, current }
      },

      history: auth,

      compile: () => graph,

      tools: registry.resources
    })
    const pool = resources(documents, remote)
    const selection = pool.select(plan)
    // Exercise the hosted adapter with a relative output directory. The warm
    // repository contains only the changed blob. All other inputs must restore.
    const dir = path.relative(process.cwd(), path.join(parent, String(pass)))
    const previous = process.env.GIT_OBJECT_DIRECTORY
    const objects = path.resolve(dir, 'git-objects')
    const result = []

    fs.mkdirSync(objects, { recursive: true })
    try {
      process.env.GIT_OBJECT_DIRECTORY = objects
      for (const group of plan.groups) {
        const checkout = plan.resources.find((r) => r.kind === 'checkout')
        const files = pass === 1 ? Object.keys(checkout.entries) : [sim]

        for (const file of files) {
          const input = file === sim ? bytes : snapshot.bytes(file)
          const hash = execFileSync('git', ['hash-object', '-w', '--stdin'], {
            input,
            encoding: 'utf8'
          }).trim()

          assert.equal(hash, checkout.entries[file].oid)
        }

        const assets = workerAssets(dir, group.id, selection, remote)

        result.push(await runWorker(dir, plan, group.id, { ...assets, cache }))
      }
    } finally {
      if (previous === undefined) {
        delete process.env.GIT_OBJECT_DIRECTORY
      } else {
        process.env.GIT_OBJECT_DIRECTORY = previous
      }
    }

    assert.deepEqual(readGroups(dir, plan), result)
    const fetched = result.flatMap((r) =>
      r.objects.filter((o) => o.source === 'fetch').map((o) => o.file)
    )
    const materials = verifyMaterials(result)

    const verify = (list, prior = originals, candidate = plan.identity) =>
      collectGroups(plan, list, {
        originals: prior,
        current: candidate,

        authenticate: (row) => result.includes(row)
      })

    const receipt = verify(result)

    assert.equal(receipt.identity.request, request.request)
    const reports = result.flatMap((group) => group.reports)
    const normalized = receipt.outcomes.map((row) => {
      const rep = reports.find((r) => r.id === row.id) ?? saved.get(row.digest)
      const events = rep.observed.events ?? []

      return {
        ...row,
        cases: events.filter((e) => e.type === 'test:pass').map((e) => e.name),
        files: rep.observed.files ?? [
          ...new Set(
            events
              .filter((e) => e.type === 'access' && direct.includes(e.file))
              .map((e) => e.file)
          )
        ]
      }
    })
    const effects = result.flatMap((r) => r.effects)
    const expected = {
      required: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            key: plan.operations[id].key,
            cases: id === nodeId ? [title] : [],
            files: id === nodeId ? direct : [sim]
          }
        ])
      ),
      dispatch: pass === 3 ? [] : ids,
      resources:
        pass === 3
          ? []
          : plan.resources
              .filter((r) => r.kind === 'installation')
              .map((r) => r.key)
    }

    compareWork(expected, {
      required: plan.required,
      dispatched: plan.groups.flatMap((g) => g.operations),
      executions: normalized.filter((r) => r.original),
      reused: normalized.filter((r) => !r.original),
      accepted: receipt.outcomes.map((row) => row.id),
      resources: effects.map((r) => r.key),
      decisions
    })
    assert.equal(result.length, pass === 3 ? 0 : 1)
    if (pass === 3) {
      assert.deepEqual(fetched, [])
      assert.throws(() =>
        verify([], {
          ...originals,

          authenticate: () => false
        })
      )
      assert.throws(() =>
        verify([], {
          ...originals,

          load: () => reports[0]
        })
      )
    } else {
      assert.equal(new Set(reports.map((r) => r.pid)).size, 4)
      assert.deepEqual(
        effects.map((r) => r.action),
        Array(2).fill(pass === 1 ? 'install' : 'restore')
      )
      if (pass === 2) {
        assert.deepEqual(fetched, [sim])
      }

      const { timing } = result[0]

      assert.ok(timing.slots >= 1 && timing.slots <= 4)
      assert.ok(timing.commands.every((c) => c.startMs >= timing.preparationMs))
      assert.ok(timing.tools.every((tool) => tool.phases.verifyMs >= 0))
      assert.throws(() => verify([]))
      assert.throws(() => verify([...result, ...result]))
      for (const change of [
        (r) => r.reports.pop(),
        (r) => r.reports.push(r.reports[0]),
        (r) => r.identity.attempt++,
        (r) => (r.status = 'cancelled'),
        (r) => r.effects.pop(),
        (r) => r.effects.push(r.effects[0]),
        (r) => r.objects.pop(),
        (r) => r.launches.pop(),
        (r) => r.timing.commands.pop(),
        (r) => (r.timing.commands[0].ms = -1),
        (r) => (r.timing.commands[0].startMs = r.timing.elapsedMs + 1),
        (r) => (r.timing.slots = 0),
        (r) => (r.timing.resources.throttledUs = -1),
        (r) => (r.timing.commands[0].resources.cpuPressureUs = 'unknown'),
        (r) => (r.timing.tools[0].phases.verifyMs = -1),
        (r) => (r.timing.elapsedMs = -1),
        (r) => (r.plan = digest('other'))
      ]) {
        const invalid = structuredClone(result)

        change(invalid[0])
        assert.throws(() =>
          collectGroups(plan, invalid, {
            current: plan.identity,
            originals,

            authenticate: () => true
          })
        )
      }

      assert.throws(() => verify(structuredClone(result)))
    }

    assert.throws(() =>
      verify(result, originals, { ...plan.identity, head: request.base })
    )
    for (const report of reports) {
      saved.set(checksum(report), report)
    }

    records.push(receipt)
    documents.unshift({
      run: {
        id: pass,
        run_attempt: 1,
        head_sha: plan.identity.head,
        conclusion: 'success',
        path: '.github/workflows/main.yml',
        repository: { full_name: plan.identity.repo },
        head_repository: { full_name: plan.identity.repo }
      },
      doc: { record: receipt, materials }
    })
    t.diagnostic(
      JSON.stringify({
        pass,
        files: fetched.length,
        bytes: result
          .flatMap((g) => g.objects)
          .filter((o) => o.source === 'fetch')
          .reduce((n, o) => n + o.bytes, 0),
        processes: reports.length,
        tools: effects.map((e) => e.action)
      })
    )
  }
})
