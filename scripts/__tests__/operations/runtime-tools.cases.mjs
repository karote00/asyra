import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { testFolder } from './worker-fixture.mjs'

const hash = (value) => createHash('sha256').update(value).digest('hex')

function example(t) {
  const root = testFolder(t)
  const cache = path.join(root, 'node/24.22.3/x64')
  const marker = path.join(root, 'path')
  const node = '#!/bin/sh\necho 24.22.3\n'
  const tool = '#!/bin/sh\nexit 0\n'
  const rows = [['lib/node_modules', 'dir', 0o111]]

  fs.mkdirSync(cache + '/bin', { recursive: true })
  fs.writeFileSync(cache + '.complete', '')
  fs.writeFileSync(cache + '/bin/node', node, { mode: 0o755 })
  for (const name of ['corepack', 'npm', 'npx']) {
    const dir = 'lib/node_modules/' + name

    fs.mkdirSync(cache + '/' + dir, { recursive: true })
    fs.writeFileSync(cache + '/' + dir + '/tool', tool, { mode: 0o755 })
    fs.symlinkSync('../' + dir + '/tool', cache + '/bin/' + name)
    rows.push(
      [dir, 'dir', 0o111],
      [dir + '/tool', hash(tool), 0o111],
      ['bin/' + name, 'link:../' + dir + '/tool', 0o111]
    )
  }

  const archive = path.join(root, 'release.tar.gz')

  execFileSync('tar', [
    '-czf',
    archive,
    '-C',
    cache,
    './bin',
    './lib/node_modules'
  ])
  const curl =
    '#!/bin/sh\nwhile [ "$1" != "--output" ]; do shift; done\ncp "$ARCHIVE" "$2"\n'

  fs.writeFileSync(root + '/curl', curl, { mode: 0o755 })
  // Pin a small portable fixture in the test process only. Production has
  // no environment switch for any of the three distribution digests.
  const script = fs
    .readFileSync('scripts/ci/hosted/node-runtime.sh', 'utf8')
    .replace(/^node_hash=.*$/m, 'node_hash=' + hash(node))
    .replace(
      /^tools_hash=.*$/m,
      'tools_hash=' + hash(JSON.stringify(rows.sort()))
    )
    .replace(
      /^archive_hash=.*$/m,
      'archive_hash=' + hash(fs.readFileSync(archive))
    )

  function activate(job) {
    execFileSync('bash', ['-c', script], {
      stdio: 'pipe',
      env: {
        RUNNER_OS: 'Linux',
        RUNNER_ARCH: 'X64',
        GITHUB_JOB: job,
        SOURCE_NODE: '24.22.3',
        RUNNER_TEMP: root,
        RUNNER_TOOL_CACHE: root,
        GITHUB_PATH: marker,
        ARCHIVE: archive,
        PATH: root + ':' + process.env.PATH
      }
    })

    return fs.readFileSync(marker, 'utf8').trim().split('\n').at(-1)
  }

  return { cache, activate, marker, archive }
}

test('cached helpers require the reviewed bytes, executable modes and exact link targets', (t) => {
  for (const mutate of [
    (cache) =>
      fs.appendFileSync(cache + '/lib/node_modules/npm/tool', '# changed'),
    (cache) => fs.chmodSync(cache + '/lib/node_modules/corepack/tool', 0o644),
    (cache) => {
      fs.unlinkSync(cache + '/bin/corepack')
      fs.symlinkSync('../lib/node_modules/npm/tool', cache + '/bin/corepack')
    }
  ]) {
    const { cache, activate, marker } = example(t)

    mutate(cache)
    assert.throws(() => activate('worker'))
    assert.equal(fs.existsSync(marker), false)
  }
})

test('cold and cached jobs activate separate verified roots with a node-only validator', (t) => {
  const { cache, activate, archive } = example(t)
  const hot = activate('plan')

  assert.notEqual(hot, cache + '/bin')
  fs.unlinkSync(cache + '.complete')
  const cold = activate('worker')

  assert.notEqual(hot, cold)
  assert.deepEqual(fs.readdirSync(hot).sort(), fs.readdirSync(cold).sort())
  assert.deepEqual(fs.readdirSync(activate('validate')), ['node'])
  fs.appendFileSync(archive, 'changed')
  assert.throws(() => activate('worker'))
})
