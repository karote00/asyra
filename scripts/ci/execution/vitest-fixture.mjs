import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { syncPrivateFile } from './record-sync.mjs'

const snapshot = [
  ['rev-parse', '--show-toplevel'],
  ['rev-parse', 'HEAD'],
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'src'],
  ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', 'src']
]
const git = [
  ['init', '-q'],
  ['add', '.'],
  [
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '-qm',
    'Fixture'
  ],
  ...snapshot,
  ['rev-parse', 'HEAD'],
  ...snapshot,
  ...snapshot,
  ...snapshot,
  ...snapshot,
  ['add', 'src'],
  ...snapshot,
  ['reset', '-q', 'HEAD', '--', 'src/new.ts'],
  ...snapshot,
  ...snapshot,
  ['add', '-u'],
  ...snapshot,
  ['rev-parse', '--show-toplevel']
]
const storage = {
  'record-storage':
    /^tmp\/(?:execution-record-test|record-restart|record-long|compact-records)-[\w]{6}\/[\w-]+\.jsonl$/,
  'room-storage':
    /^\.local\/test-rooms\/run-\w{6}(?:\/[a-f0-9-]{36}\.(?:pending|events))?$/
}

function privatePath(file, pattern) {
  const name = path.relative(process.cwd(), file)

  assert.match(name, pattern)
  assert.equal(fs.realpathSync(file), file)

  return name
}

export function fixtureOwner(type) {
  const events = []
  let repo

  function perform(request) {
    const { method, args, cwd } = request
    const index = events.length

    if (Object.hasOwn(storage, type)) {
      assert.equal(method, 'sync')
      assert.match(request.file, storage[type])
      const directory =
        type === 'room-storage' &&
        !request.file.endsWith('.pending') &&
        !request.file.endsWith('.events')

      syncPrivateFile(request, process.cwd(), directory)
      events.push({ action: directory ? 'directory' : 'file' })

      return {}
    }

    let result

    if (type === 'source-git') {
      assert.equal(method, 'git')
      assert.deepEqual(args, git[index])
      const missing = index === git.length - 1

      if (missing) {
        assert.equal(cwd, path.resolve('missing-source-root'))
        assert.ok(!fs.existsSync(cwd))
      } else {
        privatePath(cwd, /^tmp\/source-identity-\w{6}$/)
        repo ??= cwd
        assert.equal(cwd, repo)
        if (!index) {
          assert.deepEqual(fs.readdirSync(cwd), [])
        } else {
          assert.ok(fs.lstatSync(path.join(cwd, '.git')).isDirectory())
        }
      }

      result = spawnSync('git', args, {
        cwd,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          HOME: cwd,
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_CONFIG_GLOBAL: '/dev/null',
          GIT_OPTIONAL_LOCKS: '0',
          GIT_CEILING_DIRECTORIES: path.dirname(cwd)
        }
      })
      if (missing) {
        assert.equal(result.error?.code, 'ENOENT')
        events.push({ action: 'missing' })

        return { missing: true }
      }
    } else {
      assert.equal(type, 'sqlite-interruption')
      assert.equal(index, 0)
      assert.equal(method, 'sqlite')
      assert.equal(args.length, 3)
      const [flag, body, file] = args

      assert.equal(flag, '-e')
      assert.equal(
        createHash('sha256').update(body).digest('hex'),
        'ab51c5248f55cc4a77bba91d47531ce527a8f96abf3f5d57fe123dfaa6d2f45a'
      )
      privatePath(file, /^tmp\/tool-store-tests\/case-\w{6}\/library\.sqlite$/)
      const stat = fs.lstatSync(file)

      assert.ok(stat.isFile() && stat.nlink === 1)
      result = spawnSync(
        process.execPath,
        [
          '--permission',
          '--allow-fs-read=' + path.dirname(file),
          '--allow-fs-write=' + path.dirname(file),
          ...args
        ],
        {
          encoding: 'utf8',
          timeout: 10000,
          env: {}
        }
      )
    }

    assert.equal(result.status, 0, result.stderr)
    events.push({ action: method, pid: result.pid, status: 0 })

    return { stdout: result.stdout, stderr: result.stderr, status: 0 }
  }

  return { events, perform }
}

export function verifyFixture(type, proof, parent, child) {
  if (!type) {
    assert.equal(proof, undefined)

    return
  }

  assert.equal(proof.pid, parent)
  assert.equal(proof.child, child)
  assert.ok(Number.isSafeInteger(child) && child > 0 && child !== parent)
  assert.deepEqual(proof.denied, [])
  const { events } = proof

  assert.ok(events.length)
  if (Object.hasOwn(storage, type)) {
    assert.ok(events.some((e) => e.action === 'file'))
    assert.equal(
      events.some((e) => e.action === 'directory'),
      type === 'room-storage'
    )
    for (const event of events) {
      assert.deepEqual(event, {
        action: event.action === 'file' ? 'file' : 'directory'
      })
    }

    return
  }

  const expected = type === 'source-git' ? git.length : 1

  assert.ok(['source-git', 'sqlite-interruption'].includes(type))
  assert.equal(events.length, expected)
  const pids = new Set([parent, child])

  for (const [index, event] of events.entries()) {
    if (index === git.length - 1) {
      assert.deepEqual(event, { action: 'missing' })
      continue
    }

    const { pid } = event

    assert.ok(Number.isSafeInteger(pid) && pid > 0 && !pids.has(pid))
    pids.add(pid)
    assert.deepEqual(event, {
      action: type === 'source-git' ? 'git' : 'sqlite',
      pid,
      status: 0
    })
  }
}
