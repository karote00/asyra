import {
  selectMain,
  originalsForMain
} from '../../ci/hosted/main-materials.mjs'
import { makeReceipt } from '../../ci/hosted/receipts.mjs'
import test from 'node:test'
import path from 'node:path'
import assert from 'node:assert/strict'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { buildDeclarations } from '../../ci/operations/builds.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import { resourceIndex } from '../../ci/planning/resources.mjs'
import { identity } from './plan-examples.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { executeGroup, collectGroups } from '../../ci/execution/group.mjs'

for (const [owner, entry] of [
  ['selection', 'index.ts'],
  ['design-system', 'components/Icon/Icon.tsx']
]) {
  test(
    owner +
      ' restores verified declarations once, never rechecks them and rejects a forged or absent restore',
    async (t) => {
      const inventory = workingSource()
      const parent = testFolder(t)
      const upstream = 'build:packages/utils'
      const consumer = 'build:packages/' + owner
      const subject = 'packages/' + owner + '/src/' + entry
      const declarations = buildDeclarations(inventory).filter((row) =>
        [upstream, consumer].includes(row.id)
      )
      const graph = operationGraph({ files: inventory.files, declarations })
      const registry = resourceIndex({
        ...inventory,
        platform: process.platform
      })

      for (const row of declarations) {
        inventory.select(row)
        const [{ material }] = registry.resources(row)

        inventory.select(material)
      }

      const source = inventory.select({ inputs: [] })
      const base = { entries: new Map(Object.entries(source.entries)) }
      const original = new Map()
      const outputs = new Map()
      const tools = new Map()
      const records = []
      const trusted = {
        load: (proof) => original.get(proof.digest),

        authenticate: (proof, report) => original.get(proof.digest) === report
      }
      const history = {
        complete: true,
        records,

        authenticate: (r) => records.includes(r)
      }
      const builds = {
        save: (row) => outputs.set(row.key, row),

        restore: (row) => outputs.get(row.key),

        authenticate: (row) => row === outputs.get(row.key)
      }
      const installations = {
        save: (row) => tools.set(row.key, row),

        restore: (row) => tools.get(row.key),

        authenticate: (row) => row === tools.get(row.key)
      }

      for (const [step, suffix] of ['one', 'two', 'two', 'three'].entries()) {
        const data = Buffer.from(
          inventory.read(subject) + '\n// ' + suffix + '\n'
        )
        const current = {
          entries: new Map(base.entries).set(subject, {
            mode: '100644',
            oid: blobId(data),
            size: data.length
          })
        }
        const plan = planCandidate({
          identity: identity(step + 1),
          history,

          read: (_, file) => inventory.read(file),

          compile: () => graph,

          collect: () => ({ base, current }),

          tools: registry.resources,

          archive: (item) =>
            step === 3
              ? undefined
              : {
                  kind: 'build',
                  key: item.key,
                  proof: item.proof.digest,
                  digest: outputs.get(item.key).digest
                },

          verifyArchive: (row) => outputs.get(row.key)?.digest === row.digest
        })

        assert.deepEqual(plan.required, [consumer])
        assert.deepEqual(
          plan.execute,
          [[upstream, consumer], [consumer], [], [upstream, consumer]][step]
        )
        const results = await Promise.all(
          plan.groups.map(({ id }) =>
            executeGroup(plan, id, {
              parent,

              source: (f) => (f === subject ? data : source.bytes(f)),

              builds,
              installations,
              cache: path.resolve('.yarn/cache')
            })
          )
        )

        const accept = (list, originals = trusted) =>
          collectGroups(plan, list, {
            current: plan.identity,

            authenticate: () => true,

            originals
          })

        const receipt = accept(results)

        if (step === 0 && owner === 'selection') {
          const materials = [...outputs.values()].map(
            ({ key, id, digest: hash, bytes, members }) => ({
              kind: 'build',
              key,
              id,
              digest: hash,
              bytes,
              members,
              checksum: digest(key),
              group: 'g0'
            })
          )

          for (const {
            key,
            digest: hash,
            bytes,
            members,
            identity
          } of tools.values()) {
            materials.push({
              kind: 'installation',
              key,
              identity,
              digest: hash,
              bytes,
              members,
              checksum: digest(key),
              group: 'g0'
            })
          }

          const doc = makeReceipt(plan, receipt, results, materials)
          const rows = originalsForMain(plan, doc)
          const next = { ...plan, identity: { ...identity(8), request: 43 } }
          const shared = selectMain(next, rows, {}, history)
          const key = plan.operations[upstream].key

          assert.ok(shared[key] && !shared[plan.operations[consumer].key])
          const failed = {
            ...history,
            records: [{ conclusion: 'failure', outcomes: [{ key }] }]
          }

          assert.equal(selectMain(next, rows, {}, failed)[key], undefined)
          assert.equal(
            selectMain(
              next,
              rows.map((row) => ({ ...row, key: digest('stale') })),
              {},
              history
            )[key],
            undefined
          )
          for (const tool of tools.keys()) {
            assert.equal(shared[tool].kind, 'installation')
          }

          const verify = (results, claims = shared) =>
            collectGroups(next, results, {
              shared: claims,
              current: next.identity,

              authenticate: () => true
            })

          for (const hit of [true, false]) {
            const group = await executeGroup(next, next.groups[0].id, {
              parent,
              shared,
              installations,
              builds: hit
                ? builds
                : {
                    ...builds,

                    restore: () => null
                  },

              source: (f) => (f === subject ? data : source.bytes(f))
            })
            const record = verify([group])

            makeReceipt(next, record, [group], [])
            assert.deepEqual(
              group.reports.map((r) => r.id),
              hit ? [consumer] : [upstream, consumer]
            )
            assert.equal(
              group.timing.products[0].action,
              hit ? 'restore' : 'miss'
            )
            assert.ok(group.effects.every((r) => r.action === 'restore'))
            assert.equal(
              record.outcomes.find((o) => o.id === upstream).original,
              !hit
            )
            assert.deepEqual(
              group.reports.at(-1).observed.output,
              results[0].reports.at(-1).observed.output
            )
            if (hit) {
              assert.throws(() => verify([group], {}))
              assert.throws(() =>
                verify([group], {
                  ...shared,
                  [key]: { ...shared[key], proof: digest('substitute') }
                })
              )
              assert.throws(() => verify([{ ...group, restored: [] }]))
              assert.throws(() =>
                verify([{ ...group, reports: results[0].reports }])
              )
            }
          }
        }

        if (step === 1) {
          assert.equal(results[0].restored.length, 1)
          assert.equal(results[0].restored[0].id, upstream)
          const bad = structuredClone(results)

          bad[0].restored[0].digest = digest('swapped')
          assert.throws(() => accept(bad))
          bad[0].restored = []
          assert.throws(() => accept(bad))
        }

        if (step === 2) {
          assert.deepEqual(plan.resources, [])
          assert.deepEqual(results, [])
          assert.throws(() =>
            accept([], {
              ...trusted,

              load: (proof) => ({ ...trusted.load(proof), status: 'skipped' })
            })
          )
        }

        for (const group of results) {
          for (const report of group.reports) {
            original.set(digest(report), report)
          }
        }

        records.push(receipt)
      }
    }
  )
}
