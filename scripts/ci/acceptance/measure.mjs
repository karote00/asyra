import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { URL, fileURLToPath } from 'node:url'
import { gitBytes } from '../planning/trees.mjs'
import { safePath } from '../planning/paths.mjs'

const cases = ['cold', 'cross', 'changed', 'identical']
const roles = ['baseline', 'candidate']

function range(values) {
  assert.ok(values.every((n) => Number.isFinite(n) && n >= 0))
  values.sort((a, b) => a - b)
  const half = values.length >> 1

  return {
    min: values[0],
    median: (values[half] + values[values.length - half - 1]) / 2,
    max: values.at(-1)
  }
}

export function compareSamples(samples, { sameSource = false } = {}) {
  assert.ok(samples.length)
  const first = samples[0]

  const counts = (row) =>
    Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'timings'))

  for (const pair of samples) {
    assert.notEqual(pair.baseline.revision, pair.candidate.revision)
    for (const role of roles) {
      const item = pair[role]

      assert.equal(item.revision, first[role].revision)
      assert.equal(item.implementation, item.revision)
      assert.equal(item.file, first.baseline.file)
      assert.equal(item.lock, first.baseline.lock)
      assert.match(item.source.oid, /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/)
      assert.match(item.source.mode, /^100(?:644|755)$/)
      assert.equal(item.source.mode, first.baseline.source.mode)
      assert.deepEqual(
        item.source,
        first[sameSource ? 'baseline' : role].source
      )
      assert.equal(
        new Set(item.scenarios.slice(0, 3).map((row) => row.patch)).size,
        3
      )
      assert.deepEqual(
        item.scenarios.map((s) => s.name),
        cases
      )
      for (const [i, row] of item.scenarios.entries()) {
        assert.match(row.patch, /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/)
        assert.equal(row.patch, first.baseline.scenarios[Math.min(i, 2)].patch)
        assert.ok(row.required.length)
        const obligations = [...row.required, ...row.preparation]

        assert.equal(new Set(obligations).size, obligations.length)
        assert.equal(row.reports + row.reusedResults, obligations.length)
        assert.equal(row.workerReads.length, row.groups)
        assert.equal(row.commands === 0, row.groups === 0)
        assert.ok(row.commands >= row.groups && row.commands <= row.reports)
        for (const n of [
          row.reports,
          row.commands,
          row.reusedResults,
          ...[row.plannerReads, ...row.workerReads].flatMap((r) => [
            r.calls,
            r.objects,
            r.bytes
          ])
        ]) {
          assert.ok(Number.isSafeInteger(n) && n >= 0)
        }

        assert.deepEqual(row.required, first.baseline.scenarios[i].required)
        assert.deepEqual(
          row.outcomes,
          row.required.map((id) => ({ id, status: 'passed' }))
        )
        assert.deepEqual(counts(row), counts(first[role].scenarios[i]))
      }
    }
  }

  return Object.fromEntries(
    cases.map((name, i) => [
      name,
      Object.fromEntries(
        roles.map((role) => [
          role,
          Object.fromEntries(
            ['planning', 'worker', 'setup', 'tools', 'validation', 'total'].map(
              (field) => [
                field,
                range(samples.map((p) => p[role].scenarios[i].timings[field]))
              ]
            )
          )
        ])
      )
    ])
  )
}

const git = (...args) => gitBytes(args).toString().trim()

const child = fileURLToPath(new URL('./sample.mjs', import.meta.url))

// The installer deliberately forwards only PATH and HOME for Corepack.
// Seed the sample's own offline cache without changing the caller's manager.
export function prepareManager(folder, invoke = execFileSync) {
  const { packageManager } = JSON.parse(
    fs.readFileSync(path.join(folder, 'package.json'), 'utf8')
  )

  assert.match(packageManager, /^yarn@\d+\.\d+\.\d+$/)
  const home = fs.mkdtempSync(path.join(folder, 'home-'))

  fs.writeFileSync(
    path.join(home, 'package.json'),
    JSON.stringify({ private: true, type: 'commonjs' })
  )
  const archive = path.join(folder, 'manager.tgz')
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    TMPDIR: folder,
    COREPACK_ENABLE_NETWORK: '0',
    YARN_ENABLE_TELEMETRY: 'false'
  }
  const local = { cwd: folder, env, encoding: 'utf8' }

  invoke('corepack', ['pack', packageManager, '--output', archive], {
    ...local,
    env: {
      ...env,
      HOME: process.env.HOME,
      COREPACK_HOME: process.env.COREPACK_HOME
    }
  })
  invoke('corepack', ['install', '--global', '--cache-only', archive], local)
  assert.equal(
    'yarn@' + invoke('yarn', ['--version'], local).trim(),
    packageManager,
    'Unexpected manager version'
  )

  return home
}

// Stage only tracked control files from a trusted ancestor. The command
// owner is local. Each fresh process loads its engine from its own snapshot.
function sample(root, revision, file) {
  const folder = fs.mkdtempSync(path.join(root, 'sample-'))

  try {
    const files = ['scripts', 'package.json', 'yarn.lock', '.yarnrc.yml']
    const tree = git('ls-tree', '-r', revision, '--', ...files)

    assert.ok(
      tree.split('\n').every((line) => /^100(?:644|755) blob /.test(line))
    )
    execFileSync('tar', ['-x', '-C', folder], {
      input: gitBytes(['archive', '--format=tar', revision, '--', ...files])
    })
    const home = prepareManager(folder)

    fs.symlinkSync(
      path.resolve('node_modules'),
      path.join(folder, 'node_modules'),
      'dir'
    )
    const args = [child, revision, file, path.resolve('.yarn/cache')]

    return JSON.parse(
      execFileSync(process.execPath, args, {
        cwd: folder,
        env: {
          PATH: process.env.PATH,
          HOME: home,
          TMPDIR: folder,
          GIT_DIR: git('rev-parse', '--absolute-git-dir'),
          GIT_WORK_TREE: folder
        },
        stdio: ['ignore', 'pipe', 'inherit'],
        encoding: 'utf8'
      })
    )
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [baseline, file, count, option] = process.argv.slice(2)
  const sameSource = option === '--same-source'

  assert.equal(
    process.argv.length,
    sameSource ? 6 : 5,
    'Expected baseline SHA, source file, repetition count and optional --same-source'
  )
  assert.match(baseline, /^[0-9a-f]{40}$/)
  assert.ok(safePath(file) && /\.[cm]?[jt]sx?$/.test(file))
  assert.match(count, /^[1-9]$/)
  assert.equal(
    git('status', '--porcelain'),
    '',
    'Commit the candidate before measurement'
  )
  const candidate = git('rev-parse', 'HEAD')

  assert.notEqual(baseline, candidate)
  git('merge-base', '--is-ancestor', baseline, candidate)
  git(
    'diff',
    '--quiet',
    baseline,
    candidate,
    '--',
    'yarn.lock',
    '.yarnrc.yml',
    'package.json'
  )
  const common = git('rev-parse', '--path-format=absolute', '--git-common-dir')
  const root = path.join(path.dirname(common), 'tmp', 'source-ci-measurement')

  fs.mkdirSync(root, { recursive: true })
  const samples = []

  for (let index = 0; index < Number(count); index++) {
    const pair = {}

    for (const role of index % 2 ? [...roles].reverse() : roles) {
      console.error('Pair ' + (index + 1) + ' - ' + role)
      pair[role] = sample(
        root,
        role === 'candidate' ? candidate : baseline,
        file
      )
    }

    samples.push(pair)
  }

  const summary = compareSamples(samples, { sameSource })

  assert.equal(git('rev-parse', 'HEAD'), candidate)
  assert.equal(git('status', '--porcelain'), '')
  console.log(
    JSON.stringify(
      {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        sameSource,
        summary,
        samples
      },
      null,
      2
    )
  )
}
