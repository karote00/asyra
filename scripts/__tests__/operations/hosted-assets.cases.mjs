import { verifiedArtifact, pageRows } from '../../ci/hosted/github.mjs'
import {
  workerAssets,
  resources,
  verifyMaterials
} from '../../ci/hosted/materials.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { testFolder } from './worker-fixture.mjs'
import { digest } from '../../ci/planning/identity.mjs'
import { inventoryTree } from '../../ci/execution/artifacts.mjs'
import { packTree, openTree, checksum } from '../../ci/hosted/archives.mjs'

test('archive transfer enumerates and creates each nested directory once', (t) => {
  const tmp = testFolder(t)
  const src = path.join(tmp, 'src')
  const nested = path.join(src, 'a/b/c')

  fs.mkdirSync(nested, { recursive: true })
  fs.writeFileSync(path.join(nested, 'script'), 'run', { mode: 0o755 })
  fs.symlinkSync('a/b', path.join(src, 'alias'))
  const counts = execFileSync('python3', [
    '-IB',
    '-c',
    `import os, sys, runpy, json
from pathlib import Path
api = runpy.run_path('scripts/ci/hosted/archive.py')
root = Path(sys.argv[1])
out = root / "out"
out.mkdir()
counts = {"scans": 0, "mkdir": 0}
def count(event, args):
    if event == "os.scandir":
        counts["scans"] += 1
    if event == "os.mkdir":
        counts["mkdir"] += 1
sys.addaudithook(count)
api["pack"](root / "src", root / "files.zip")
api["unpack"](out, root / "files.zip")
print(json.dumps(counts))`,
    tmp
  ])

  assert.deepEqual(inventoryTree(path.join(tmp, 'out')), inventoryTree(src))
  assert.deepEqual(JSON.parse(counts), { scans: 4, mkdir: 3 })
})

test('archive delivery verifies bytes before materialization and checks executable bits, links and file hashes after restore', (t) => {
  const tmp = testFolder(t)
  const src = path.join(tmp, 'src')

  fs.mkdirSync(path.join(src, 'mod'), { recursive: true })
  fs.mkdirSync(path.join(src, '.bin'))
  fs.writeFileSync(path.join(src, 'mod', 'run'), 'entry', { mode: 0o755 })
  fs.symlinkSync('../mod/run', path.join(src, '.bin', 'run'))
  const dest = path.join(tmp, 'install.zip')
  const tree = inventoryTree(src)
  const sum = packTree(src, dest)
  const out = path.join(tmp, 'dest')

  assert.throws(() => openTree(dest, out, digest(42), tree))
  assert.ok(!fs.existsSync(out))
  openTree(dest, out, sum, tree)
  assert.deepEqual(inventoryTree(out), tree)
  assert.equal(fs.readFileSync(path.join(out, '.bin/run'), 'utf8'), 'entry')
  assert.throws(() => openTree(dest, out, sum, tree))
  assert.throws(() =>
    openTree(dest, path.join(tmp, 'wrong'), sum, { ...tree, digest: digest(1) })
  )
  fs.appendFileSync(dest, 'extra')
  assert.throws(() => openTree(dest, path.join(tmp, 'wrong2'), sum, tree))
})
test('malformed archives cannot escape the destination through a path, link or a duplicate entry', (t) => {
  const tmp = testFolder(t)

  for (const [i, name] of [
    '../escaped',
    'link/child',
    'file',
    '..\\escaped',
    'nested/.git/config'
  ].entries()) {
    const file = path.join(tmp, i + '.zip')

    execFileSync(
      'python3',
      [
        '-B',
        '-c',
        `import zipfile,sys
with zipfile.ZipFile(sys.argv[1],'w') as z:
    link=zipfile.ZipInfo('link')
    link.external_attr=0o120777<<16
    z.writestr('file','valid')
    z.writestr(link, 'file')
    z.writestr(sys.argv[2],'escape')`,
        file,
        name
      ],
      { stdio: 'pipe' }
    )
    const output = path.join(tmp, String(i))

    assert.throws(
      () => openTree(file, output, checksum(file), {}),
      /Invalid archive/
    )
    assert.equal(fs.existsSync(path.join(tmp, 'escaped')), false)
  }
})

test('GitHub artifacts must come from the right run, head and repository with an immutable digest and complete pagination', () => {
  const run = {
    id: 7,
    head_sha: 'abc',
    repository: { id: 1 },
    head_repository: { id: 2 }
  }
  const asset = {
    name: 'proof',
    id: 10,
    size_in_bytes: 2,
    digest: 'sha256:' + digest('zip'),
    expired: false,
    workflow_run: {
      id: 7,
      head_sha: 'abc',
      repository_id: 1,
      head_repository_id: 2
    }
  }

  assert.equal(verifiedArtifact(run, [asset], 'proof'), asset)
  for (const delta of [
    { expired: true },
    { digest: null },
    { name: 'other' },
    { workflow_run: { ...asset.workflow_run, id: 9 } },
    { workflow_run: { ...asset.workflow_run, head_repository_id: 3 } }
  ]) {
    assert.throws(() =>
      verifiedArtifact(run, [{ ...asset, ...delta }], 'proof')
    )
  }

  assert.throws(() => verifiedArtifact(run, [asset, asset], 'proof'))
  const rows = pageRows(
    (p) => ({
      total_count: 101,
      jobs: p.endsWith('page=1')
        ? Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))
        : [{ id: 101 }]
    }),
    'jobs?test=1',
    'jobs'
  )

  assert.equal(rows[100].id, 101)
  assert.throws(() =>
    pageRows(() => ({ total_count: 101, jobs: [] }), 'jobs', 'jobs')
  )
})
test('history pagination rejects moving totals, missing identities and repeated rows across pages', () => {
  const first = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }))

  for (const last of [
    { total_count: 102, jobs: [{ id: 101 }, { id: 102 }] },
    { total_count: 101, jobs: [{ id: 99 }] },
    { total_count: 101, jobs: [{}] }
  ]) {
    assert.throws(() =>
      pageRows(
        (route) =>
          route.endsWith('page=1') ? { total_count: 101, jobs: first } : last,
        'jobs',
        'jobs'
      )
    )
  }
})
test('two workers on consecutive pushes fetch only required objects and authenticated installations and builds', (t) => {
  const first = testFolder(t)
  const second = testFolder(t)
  const folder = path.join(first, 'tool')

  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder, 'bin'), 'tool')
  const tree = inventoryTree(folder)
  const tool = { key: digest('tool'), kind: 'tools' }
  const product = { key: digest('bundle'), id: 'build:app' }
  const proof = digest('report')
  const one = workerAssets(first, 'g2', {}, null)

  one.installations.save({
    identity: digest(tool),
    key: tool.key,
    path: folder,
    ...tree
  })
  one.builds.save({ ...product, path: folder, ...tree })
  const files = ['one', 'two', 'three'].map((s) => Buffer.from(s))
  const oids = files.map((f) => blobId(f))

  files.forEach((f, i) => one.objects.put(oids[i], f))
  const materials = one.finish()
  const result = {
    id: 'g2',
    materials,
    effects: [{ action: 'install', key: tool.key, ...tree }],
    objects: oids.map((oid) => ({ oid, source: 'fetch' })),
    reports: [{ ...product, observed: { output: tree } }]
  }

  assert.deepEqual(verifyMaterials([result]), materials)
  assert.throws(() =>
    verifyMaterials([{ ...result, materials: materials.slice(1) }])
  )
  const run = {
    id: 2,
    head_sha: 'head',
    run_attempt: 1,
    conclusion: 'success',
    path: '.github/workflows/main.yml',
    head_repository: { full_name: 'owner/repo' },
    repository: { full_name: 'owner/repo' }
  }
  const filesRead = []
  let checks = 0
  const remote = {
    api: () => {
      checks++

      return run
    },

    entry: () => true,

    file(r, name, entry, dest) {
      const archive = entry.startsWith(product.key) ? 'products' : 'assets'
      const bucket = entry.endsWith('.gz') ? 'objects' : archive

      assert.equal(name, 'source-' + bucket + '-1-g2')
      filesRead.push(entry)
      const src = path.join(first, bucket, entry)

      if (dest) {
        return fs.copyFileSync(src, dest)
      }

      return fs.readFileSync(src)
    }
  }
  const pool = resources(
    [
      {
        run,
        doc: {
          materials,
          record: { outcomes: [{ ...product, original: true, digest: proof }] }
        }
      }
    ],
    remote
  )
  const bundle = pool.archive({ ...product, proof: { digest: proof } })

  assert.ok(pool.verifyArchive(bundle))
  assert.equal(
    pool.archive({ ...product, proof: { digest: digest('other') } }),
    null
  )
  const select = pool.select({
    resources: [
      tool,
      bundle,
      {
        kind: 'checkout',
        entries: { first: { oid: oids[0] }, second: { oid: oids[1] } }
      }
    ]
  })
  const two = workerAssets(second, 'g1', select, remote)
  const main = { ...select[tool.key], repo: 'owner/repo' }
  const origin = { ...run, event: 'pull_request', status: 'completed' }

  const shared = (row, changes = {}, extra = {}) =>
    workerAssets(
      second,
      'g1',
      { [tool.key]: row },
      {
        ...remote,

        api: () => ({ ...origin, ...changes }),

        ...extra
      }
    )

  for (const patch of [
    { conclusion: 'failure' },
    { run_attempt: 2 },
    { status: 'queued' },
    { event: 'push' }
  ]) {
    assert.equal(shared(main, patch).installations.restore(tool), null)
  }

  for (const file of [
    () => {
      throw Error('expired')
    },
    (_run, _name, _entry, dest) => fs.writeFileSync(dest, 'corrupted')
  ]) {
    assert.equal(shared(main, {}, { file }).installations.restore(tool), null)
    assert.equal(fs.existsSync(path.join(second, tool.key)), false)
    assert.equal(fs.existsSync(path.join(second, tool.key + '.zip')), false)
  }

  assert.equal(two.objects.has(oids[2]), false)
  assert.deepEqual(two.objects.get(oids[0]), files[0])
  assert.deepEqual(two.objects.get(oids[1]), files[1])
  assert.deepEqual(two.objects.get(oids[0]), files[0])
  assert.equal(filesRead.length, 1)
  assert.equal(
    two.installations.restore({ ...tool, key: digest('wrong') }),
    null
  )
  const restored = two.installations.restore(tool)

  assert.ok(two.installations.authenticate(restored))
  assert.ok(!two.installations.authenticate({ ...restored }))
  assert.deepEqual(inventoryTree(restored.path), tree)
  assert.deepEqual(inventoryTree(two.builds.restore(bundle).path), tree)
  assert.equal(filesRead.length, 3)
  assert.equal(checks, 1)
  assert.deepEqual(two.finish(), [])
})

test('large source sets use bounded independent archives and only the requested part is decompressed', (t) => {
  const cold = testFolder(t)
  const warm = testFolder(t)
  const batch = workerAssets(cold, 'g1', {}, null, { objectBytes: 12 })
  const bytes = ['first', 'seven', 'third', 'last'].map((name) =>
    Buffer.from(name)
  )
  const ids = bytes.map((b) => blobId(b))

  bytes.forEach((b, i) => batch.objects.put(ids[i], b))
  const materials = batch.finish()
  const group = {
    id: 'g1',
    effects: [],
    reports: [],
    objects: ids.map((oid) => ({ oid, source: 'fetch' })),
    materials
  }

  assert.equal(materials.length, 2)
  assert.deepEqual(
    materials.map((m) => m.oids),
    [ids.slice(0, 2), ids.slice(2)]
  )
  assert.deepEqual(verifyMaterials([group]), materials)
  for (const invalid of [
    materials.slice(1),
    [materials[0], materials[0]],
    [...materials, { ...materials[0], oids: [] }]
  ]) {
    assert.throws(() => verifyMaterials([{ ...group, materials: invalid }]))
  }

  const run = {
    id: 8,
    head_sha: 'head',
    run_attempt: 1,
    conclusion: 'success',
    path: '.github/workflows/main.yml',
    head_repository: { full_name: 'a/b' },
    repository: { full_name: 'a/b' }
  }
  const files = []
  const remote = {
    api: () => run,

    entry: () => true,

    file(r, name, member) {
      files.push(member)

      return fs.readFileSync(path.join(cold, 'objects', member))
    }
  }
  const prior = resources(
    [{ run, doc: { materials, record: { outcomes: [] } } }],
    remote
  )
  const selection = prior.select({
    resources: [{ kind: 'checkout', entries: { a: { oid: ids[2] } } }]
  })
  const next = workerAssets(warm, 'g1', selection, remote)

  assert.equal(next.objects.has(ids[0]), false)
  assert.equal(next.objects.has(ids[3]), false)
  assert.deepEqual(next.objects.get(ids[2]), bytes[2])
  assert.deepEqual(files, [materials[1].key + '.gz'])
  assert.deepEqual(next.finish(), [])
})

test('a single restored source input never downloads another installation, product or large fixture archive', (t) => {
  const first = testFolder(t)
  const cold = workerAssets(first, 'g1', {}, null)
  const data = [Buffer.from('small'), Buffer.alloc(1024 * 1024, 99)]
  const ids = data.map((b) => blobId(b))

  data.forEach((b, i) => cold.objects.put(ids[i], b))
  const materials = cold.finish()

  assert.equal(materials.length, 2)
  const run = {
    id: 9,
    head_sha: 'head',
    run_attempt: 2,
    conclusion: 'success',
    path: '.github/workflows/main.yml',
    head_repository: { full_name: 'a/b' },
    repository: { full_name: 'a/b' }
  }
  const downloads = []
  const remote = {
    api: () => run,

    entry: () => true,

    file(r, name, member) {
      downloads.push(name)

      return fs.readFileSync(path.join(first, 'objects', member))
    }
  }
  const prior = resources(
    [{ run, doc: { materials, record: { outcomes: [] } } }],
    remote
  )
  const selection = prior.select({
    resources: [{ kind: 'checkout', entries: { a: { oid: ids[0] } } }]
  })
  const next = workerAssets(testFolder(t), 'g2', selection, remote)

  assert.deepEqual(next.objects.get(ids[0]), data[0])
  assert.deepEqual(downloads, ['source-objects-2-g1'])
  const workflow = fs.readFileSync('.github/workflows/main.yml', 'utf8')

  for (const bucket of ['assets', 'builders', 'products', 'objects', 'bulk']) {
    assert.ok(
      workflow.includes(
        'name: source-' + bucket + '-${{ github.run_attempt }}-${{ matrix.id }}'
      )
    )
    assert.ok(workflow.includes('path: tmp/source/' + bucket + '/'))
    assert.ok(
      workflow.includes('if: steps.execute.outputs.' + bucket + " == 'true'")
    )
  }
})

test('members of one immutable download share verification but replaced, altered or redirected files fail', async (t) => {
  const { downloadVerifier } = await import('../../ci/hosted/github.mjs')
  const root = testFolder(t)
  const zip = path.join(root, 'example.zip')
  const link = path.join(root, 'link.zip')

  fs.writeFileSync(zip, 'one')
  const manifest = {
    id: 4,
    digest: 'sha256:' + checksum(zip),
    size_in_bytes: 3
  }
  let reads = 0
  const verify = downloadVerifier((file) => {
    reads++

    return checksum(file)
  })

  verify(zip, manifest)
  verify(zip, manifest)
  assert.equal(reads, 1)
  assert.throws(() =>
    verify(zip, { ...manifest, digest: 'sha256:' + digest(4) })
  )
  fs.symlinkSync(zip, link)
  assert.throws(() => verify(link, manifest))
  fs.writeFileSync(zip, 'two')
  assert.throws(() => verify(zip, manifest))
  fs.unlinkSync(zip)
  fs.writeFileSync(zip, 'one')
  verify(zip, manifest)
  assert.ok(reads >= 2)
})

test('prerequisite-only tools are a separate download and mixed-use profiles remain direct', async (t) => {
  const { prerequisiteTools, payload } =
    await import('../../ci/hosted/materials.mjs')
  const cold = testFolder(t)
  const target = path.join(cold, 'tools')

  fs.mkdirSync(target)
  fs.writeFileSync(path.join(target, 'index'), 'package')
  const shared = digest('shared'),
    only = digest('only'),
    direct = digest('direct')
  const plan = {
    prepare: ['up'],
    resources: [
      { key: only, project: { dependencies: { one: '1', two: '2' } } }
    ],
    operations: {
      up: { tools: [only, shared] },
      test: { tools: [shared, direct] }
    },
    groups: [{ id: 'g0', operations: ['up', 'test'] }]
  }
  const builders = prerequisiteTools(plan, 'g0')

  assert.deepEqual([...builders], [[only, 'builders']])
  const one = workerAssets(cold, 'g0', {}, null, { builders })
  const profiles = [only, shared, direct].map((key) => ({ key, kind: 'tools' }))

  for (const row of profiles) {
    one.installations.save({
      key: row.key,
      identity: digest(row),
      path: target,
      ...inventoryTree(target)
    })
  }

  const records = one.finish()
  const run = {
    id: 7,
    run_attempt: 1,
    head_sha: 'test',
    conclusion: 'success',
    path: '.github/workflows/main.yml',
    head_repository: { full_name: 'owner/repo' },
    repository: { full_name: 'owner/repo' }
  }
  const transfers = []
  const remote = {
    api: () => run,

    file(origin, name, entry, dest) {
      transfers.push(name)
      fs.copyFileSync(path.join(cold, name.split('-')[1], entry), dest)
    }
  }
  const entries = Object.fromEntries(
    records.map((row) => [
      row.key,
      {
        ...row,
        head: run.head_sha,
        attempt: 1,
        run: 7,
        name: payload(1, 'g0', row)
      }
    ])
  )
  const warm = workerAssets(testFolder(t), 'g1', entries, remote)

  assert.ok(warm.installations.restore(profiles[1]))
  assert.deepEqual(transfers, ['source-assets-1-g0'])
  assert.deepEqual(fs.readdirSync(path.join(cold, 'builders')), [only + '.zip'])
  assert.ok(warm.installations.restore(profiles[0]))
  assert.deepEqual(transfers, ['source-assets-1-g0', 'source-builders-1-g0'])
})

test('standalone prerequisite installations do not force transfer of composite workspace environments', async (t) => {
  const { prerequisiteTools, payload, buckets } =
    await import('../../ci/hosted/materials.mjs')
  const a = digest('single'),
    b = digest('composite')
  const plan = {
    prepare: ['one', 'two'],
    groups: [{ id: 'g0', operations: ['one', 'two'] }],
    operations: { one: { tools: [a] }, two: { tools: [b] } },
    resources: [
      {
        key: a,
        kind: 'installation',
        project: { dependencies: { example: '1' } }
      },
      {
        key: b,
        kind: 'installation',
        project: { dependencies: { example: '1', other: '2' } }
      }
    ]
  }
  const root = testFolder(t)
  const input = path.join(root, 'tree')

  fs.mkdirSync(input)
  fs.writeFileSync(path.join(input, 'tool'), 'compiler')
  const builders = prerequisiteTools(plan, 'g0')
  const cold = workerAssets(root, 'g0', {}, null, { builders })

  for (const row of plan.resources) {
    cold.installations.save({
      key: row.key,
      identity: digest(row),
      path: input,
      ...inventoryTree(input)
    })
  }

  const records = cold.finish()

  assert.equal(records.length, 2)
  assert.notEqual(payload(1, 'g0', records[0]), payload(1, 'g0', records[1]))
  assert.ok(buckets.includes('standalone'))
  assert.deepEqual(fs.readdirSync(path.join(root, 'standalone')), [a + '.zip'])
  assert.deepEqual(fs.readdirSync(path.join(root, 'builders')), [b + '.zip'])
})
