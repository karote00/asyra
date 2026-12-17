import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { workspaceFixture } from './local-validation-fixtures.mjs'

test('an ignore-only change has no local workers, implicit discovery or installation and an empty browser proof stays explicit', (t) => {
  const { root, git, write } = workspaceFixture(t)

  write('.gitignore', '.env\ntmp/\n')
  git('add', '.gitignore')
  git('commit', '-qm', 'fixture')
  const base = git('rev-parse', 'HEAD')

  git('update-ref', 'refs/remotes/origin/main', base)
  write('.gitignore', '.env\ntmp/\nlocal-cache/\n')
  git('add', '.gitignore')
  git('commit', '-qm', 'Ignore local caches')

  const run = (args, env = {}) =>
    spawnSync(
      process.execPath,
      [path.resolve(import.meta.dirname, '../local-validation.mjs'), ...args],
      {
        cwd: root,
        env: { ...process.env, GITHUB_EVENT_NAME: '', ...env },
        encoding: 'utf8'
      }
    )

  const preview = run(['--json'])

  assert.equal(preview.status, 0, preview.stderr)
  const plan = JSON.parse(preview.stdout)

  for (const key of ['required', 'execute', 'groups', 'resources']) {
    assert.deepEqual(plan[key], [])
  }

  assert.equal(fs.existsSync(path.join(root, 'tmp/local-validation')), false)
  const result = run(['--run'])

  assert.equal(result.status, 0, result.stderr)
  const dir = path.join(root, 'tmp/local-validation')
  const [receipt] = fs.readdirSync(dir)

  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(dir, receipt, 'groups.json'), 'utf8')),
    []
  )
  const explicit = run(['--e2e', '--run'])

  assert.equal(explicit.status, 0, explicit.stderr)
  assert.match(explicit.stdout, /not-required/)
  const id = fs.readdirSync(dir).find((name) => name !== receipt)

  assert.match(id, /^[a-f0-9-]{36}$/)
  const verification = run(['--verify-e2e', id])

  assert.equal(verification.status, 0, verification.stderr)
  for (const args of [
    ['--full', '--e2e'],
    ['--verify-e2e', id, '--run'],
    ['--reuse', id]
  ]) {
    assert.notEqual(run(args).status, 0)
  }

  const hosted = run(['--e2e', '--run'], { GITHUB_EVENT_NAME: 'pull_request' })

  assert.notEqual(hosted.status, 0)
  assert.equal(fs.readdirSync(dir).length, 2)
})
