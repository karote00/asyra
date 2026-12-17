import { gitFixture, fixtureEnvironment } from './fixture-git.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const setup = {
  'consumer-init': ['init', '-q'],
  'consumer-config': [
    ['config', 'user.name', 'Fixture'],
    ['config', 'user.email', 'fixture@example.test']
  ],
  'consumer-add': ['add', '.'],
  'consumer-commit': ['commit', '-qm', 'Consumer test'],
  'consumer-branch': ['rev-parse', '--abbrev-ref', 'HEAD']
}
const reads = {
  'consumer-read': setup['consumer-branch'],
  'consumer-diff': ['diff', 'HEAD...HEAD', '--name-only'],
  'consumer-log': [
    'log',
    '--pretty=format:òòòòòò %H ò %aI ò %s ò %D ò %b ò %aN ò %aE òò',
    '--max-count=1',
    '--follow',
    '--',
    'package.json'
  ]
}
const stdio = ['pipe', 'pipe', 'pipe']

export function consumerFixture() {
  const git = gitFixture({
    init: 1,
    config: 2,
    add: 1,
    commit: 1,
    'rev-parse': 1
  })
  let repository
  let config = 0

  return function prepare(probe, request) {
    if (Object.hasOwn(setup, probe)) {
      if (probe === 'consumer-init') {
        repository = request.cwd
      }

      const args =
        probe === 'consumer-config' ? setup[probe][config++] : setup[probe]

      assert.deepEqual(request, {
        file: 'git',
        args,
        cwd: repository,
        method: 'execFileSync'
      })
      assert.match(
        path.relative(process.cwd(), repository),
        /^tmp\/consumer-git-[a-zA-Z0-9]{6}$/
      )
      const { event, stdout } = git(request)

      assert.equal(event.status, 0)

      return { event: { pid: event.pid, probe }, stdout }
    }

    const { options } = request

    assert.equal(request.method, 'spawn')
    assert.ok(
      !options.shell &&
        !options.detached &&
        Object.keys(options).every((key) =>
          ['cwd', 'windowsHide', 'env', 'stdio'].includes(key)
        )
    )
    if (probe === 'consumer-quote') {
      assert.match(process.execPath, /^\/[a-zA-Z0-9./_-]+$/)
      const command =
        process.execPath +
        " -e process.stdout.write\\(JSON.stringify\\(process.argv.slice\\(1\\)\\)\\) 'a b' \"single'quote\" \\$literal 'line\nbreak'"

      assert.equal(request.file, '/bin/sh')
      assert.deepEqual(request.args, ['-c', command])
      assert.equal(options.cwd, process.cwd())
      assert.deepEqual(options.stdio, stdio)

      // Replace the shell process with the one literal Node expression after
      // shell parsing. Disallow any candidate-controlled command or environment.
      return {
        file: '/bin/sh',
        args: ['-c', 'exec ' + command],
        options: { stdio, env: { LANG: 'C' } }
      }
    }

    assert.equal(request.file, 'git')
    assert.ok(Object.hasOwn(reads, probe))
    assert.deepEqual(request.args, reads[probe])
    assert.equal(options.cwd, repository)
    assert.equal(fs.realpathSync(repository), repository)
    assert.ok(fs.lstatSync(path.join(repository, '.git')).isDirectory())

    return {
      file: 'git',
      args: reads[probe],
      options: { cwd: repository, env: fixtureEnvironment(repository), stdio }
    }
  }
}
