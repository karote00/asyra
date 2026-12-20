import { auditDeclaration } from '../../ci/operations/advisories.mjs'
import { workspaceProviders } from '../../ci/operations/providers.mjs'
import { operationGraph } from '../../ci/operations/graph.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { workingSource, testFolder } from './worker-fixture.mjs'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { identity, ref } from './plan-examples.mjs'
import { planCandidate } from '../../ci/planning/plan.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { executeGroup, collectGroups } from '../../ci/execution/group.mjs'
import fs from 'node:fs'
import path from 'node:path'

const id = 'audit:dependencies'

test('the full workspace dependency set has one advisory owner, independent of product commands and test fixtures', () => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const operation = graph.operation(id)

  assert.equal(operation.runner, 'audit')
  assert.deepEqual(operation.needs, [])
  assert.deepEqual(operation.tools, [])
  for (const file of [
    'package.json',
    'apps/asyra-design/package.json',
    'packages/utils/package.json',
    'sdk/simulation/package.json',
    'create-app/starter-app/package.json',
    'yarn.lock',
    '.yarnrc.yml',
    'scripts/security-audit.mjs'
  ]) {
    assert.ok(operation.inputs.includes(file), file)
  }

  assert.ok(
    !operation.inputs.includes(
      'scripts/__tests__/fixtures/security-audit/picomatch.ndjson'
    )
  )
  assert.ok(!operation.inputs.some((f) => f.includes('/src/')))
})

test('advisory evidence is reused only for the same dependency inputs and advisory snapshot, without installing anything', async (t) => {
  const parent = testFolder(t)
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const selected = {
    ...graph,

    ids: () => [id]
  }
  const operation = graph.operation(id)
  const source = inventory.select(operation)
  const base = { entries: new Map(Object.entries(source.entries)) }
  const current = { entries: new Map(base.entries) }
  const lock = 'yarn.lock'

  base.entries.set(lock, { ...base.entries.get(lock), oid: ref('prior lock') })
  const records = []
  const history = {
    complete: true,
    records,

    authenticate: (r) => records.includes(r)
  }

  const plan = (run, advisories, previous = base) =>
    planCandidate({
      identity: { ...identity(run), advisories },
      history,

      collect: () => ({ base: previous, current }),

      compile: () => selected
    })

  const first = plan(1, digest('today'))

  assert.deepEqual(first.required, [id])
  assert.deepEqual(
    first.resources.map((r) => r.kind),
    ['checkout']
  )
  const dir = path.join(parent, 'bin')

  fs.mkdirSync(dir)
  const original = process.env.PATH

  process.env.PATH = dir + path.delimiter + original
  t.after(() => {
    process.env.PATH = original
  })
  const indirect = fs.readFileSync(
    'scripts/__tests__/fixtures/security-audit/picomatch.ndjson',
    'utf8'
  )

  const setScanner = (mode) =>
    fs.writeFileSync(
      path.join(dir, 'yarn'),
      `#!/usr/bin/env node
import fs from 'node:fs'
const root=JSON.parse(fs.readFileSync('package.json'))
if(root.scripts||fs.existsSync('node_modules')||process.env.YARN_ENABLE_SCRIPTS!=='false')process.exit(8)
if(${JSON.stringify(mode)}==='crash')process.exit(2)
if(process.argv.includes('--recursive')||${JSON.stringify(mode)}==='direct'){
 process.stdout.write(${JSON.stringify(indirect)})
 process.exit(1)
}
`,
      { mode: 0o755 }
    )

  setScanner('indirect')

  const execute = (p) =>
    Promise.all(
      p.groups.map((g) =>
        executeGroup(p, g.id, { parent, source: source.bytes })
      )
    )

  const results = await execute(first)
  const report = results[0].reports[0]

  assert.equal(report.observed.scans.length, 2)
  assert.equal(report.observed.scans[0].stdout, indirect)

  const verify = (p, r, original = report) =>
    collectGroups(p, r, {
      current: p.identity,

      authenticate: () => true,

      originals: {
        load: () => original,

        authenticate: () => true
      }
    })

  records.push(verify(first, results))
  const second = plan(2, digest('today'))

  assert.deepEqual(second.reused, [id])
  assert.equal(second.groups.length, 0)
  assert.equal(verify(second, []).conclusion, 'success')
  assert.deepEqual(plan(3, digest('new advisory set')).execute, [id])
  assert.deepEqual(plan(4, undefined).execute, [id])
  assert.throws(() => plan(5, 'unknown'), /Invalid advisory/)
  for (const change of [
    (r) => r.scans.pop(),
    (r) => r.scans.reverse(),
    (r) => (r.scans[1].stdout = indirect),
    (r) => (r.scans[1].exitCode = 2),
    (r) => r.scans[0].args.push('--exclude'),
    (r) => (r.scans[0].pid = r.scans[1].pid)
  ]) {
    const bad = structuredClone(results)

    change(bad[0].reports[0].observed)
    assert.throws(() => verify(first, bad))
    assert.throws(() => verify(second, [], bad[0].reports[0]))
  }

  for (const mode of ['direct', 'crash']) {
    setScanner(mode)
    await assert.rejects(async () => verify(first, await execute(first)))
  }
})

test('dependency selection covers every workspace while independent script changes keep the original audit', () => {
  const inventory = workingSource()
  const providers = workspaceProviders(new Set(inventory.files), inventory.read)
  const rule = auditDeclaration(inventory.files, inventory.read, providers)
  const files = rule.inputs
  const graph = operationGraph({ files, declarations: [rule] })
  const base = {
    entries: new Map(Object.entries(inventory.select(rule).entries))
  }

  for (const file of Object.keys(rule.projects)) {
    const candidate = JSON.parse(inventory.read(file))
    const current = { entries: new Map(base.entries) }

    const check = () => {
      const text = JSON.stringify(candidate)

      current.entries.set(file, { ...base.entries.get(file), oid: ref(text) })
      const changed = auditDeclaration(
        inventory.files,
        (f) => (f === file ? text : inventory.read(f)),
        providers
      )
      const active = operationGraph({ files, declarations: [changed] })

      return planCandidate({
        identity: identity(),

        collect: () => ({ base, current }),

        compile: (s) => (s === base ? graph : active)
      }).required
    }

    candidate.scripts = { ...candidate.scripts, 'docs:local': 'node docs.mjs' }
    assert.deepEqual(check(), [], file)
    candidate.devDependencies = {
      ...candidate.devDependencies,
      another: '1.0.0'
    }
    assert.deepEqual(check(), [id], file)
  }

  for (const settings of [
    'npmAuditIgnoreAdvisories: [42]',
    'npmAuditExcludePackages: [package]',
    'yarnPath: other.cjs'
  ]) {
    assert.throws(() =>
      auditDeclaration(
        files,
        (file) =>
          file === '.yarnrc.yml'
            ? inventory.read(file) + '\n' + settings
            : inventory.read(file),
        providers
      )
    )
  }
})
