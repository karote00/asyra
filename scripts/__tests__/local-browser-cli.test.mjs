import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { workspaceFixture } from './local-validation-fixtures.mjs'

const repositoryRoot = path.resolve(import.meta.dirname, '../..')

test('local validation CLI writes evidence only on execution and completes shared checks', (t) => {
  const { root, git, write } = workspaceFixture(t)

  write('.gitignore', '.env\ntmp/\n')
  fs.mkdirSync(path.join(root, 'scripts'))
  write(
    'scripts/run-ci-checks.mjs',
    [
      "import { execFileSync } from 'node:child_process'",
      `execFileSync(process.execPath, [${JSON.stringify(path.join(repositoryRoot, 'scripts/run-ci-checks.mjs'))},...process.argv.slice(2)], { stdio: 'inherit' })`
    ].join('\n')
  )
  git('add', '.')
  git('commit', '-qm', 'local runner fixture')
  const base = git('rev-parse', 'HEAD')

  git('update-ref', 'refs/remotes/origin/main', base)

  write('apps/client/README.md', '# Client documentation')
  const bin = path.join(root, 'tmp/bin')
  const trace = path.join(root, 'tmp/commands.log')

  fs.mkdirSync(bin, { recursive: true })
  fs.writeFileSync(
    path.join(bin, 'yarn'),
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "$CHECK_TRACE"\n',
    { mode: 0o700 }
  )

  const run = (args) =>
    spawnSync(
      process.execPath,
      [
        path.join(repositoryRoot, 'scripts/local-validation.mjs'),
        '--base',
        base,
        ...args
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          PATH: bin + path.delimiter + process.env.PATH,
          CHECK_TRACE: trace
        },
        encoding: 'utf8',
        timeout: 20000
      }
    )

  const preview = run([])

  assert.equal(preview.status, 0, preview.stderr)
  assert.equal(fs.existsSync(path.join(root, 'tmp/local-validation')), false)
  assert.equal(fs.existsSync(trace), false)
  const execution = run(['--run'])

  const [directory] = fs.readdirSync(path.join(root, 'tmp/local-validation'))
  const log = fs.readFileSync(
    path.join(root, 'tmp/local-validation', directory, '1.log'),
    'utf8'
  )

  assert.equal(execution.status, 0, execution.stdout + execution.stderr + log)
  assert.match(execution.stdout, /Local validation passed/)
  const result = JSON.parse(
    fs.readFileSync(
      path.join(root, 'tmp/local-validation', directory, 'result.json'),
      'utf8'
    )
  )

  assert.equal(result.status, 'passed')
  assert.equal(result.sourceVerified, true)
  assert.equal(result.checks.find(({ id }) => id === 'naming').status, 'passed')
  assert.equal(fs.readFileSync(trace, 'utf8'), 'lint:naming\n')
  git('add', 'apps/client/README.md')
  git('commit', '-qm', 'Document the client')
  const owner = run(['--e2e', '--run'])

  assert.equal(owner.status, 0, owner.stderr)
  const id = owner.stdout.match(
    /Local E2E not-required - [a-f0-9]+ - ([a-f0-9-]+)/
  )?.[1]

  assert.ok(id, owner.stdout)
  assert.equal(run(['--verify-e2e', id]).status, 0)
  write('apps/client/README.md', '# Updated documentation')
  const stale = run(['--verify-e2e', id])

  assert.notEqual(stale.status, 0)
  assert.match(stale.stderr, /stale/)
  git('add', 'apps/client/README.md')
  git('commit', '-qm', 'Clarify documentation')
  const reused = run(['--verify-e2e', id])

  assert.equal(reused.status, 0, reused.stderr)
  const bypass = run(['--verify-e2e', id, '--base', 'HEAD'])

  assert.notEqual(bypass.status, 0)
  assert.match(bypass.stderr, /merge base/)
  assert.notEqual(run(['--reuse', id, '--run']).status, 0)
  assert.equal(run(['--e2e', '--run', '--reuse', id]).status, 0)
  const evidence = path.join(root, 'tmp/local-validation', id, 'plan.json')
  const altered = JSON.parse(fs.readFileSync(evidence))

  altered.inputs.identity = 'rewritten'
  fs.writeFileSync(evidence, JSON.stringify(altered))
  assert.notEqual(run(['--verify-e2e', id]).status, 0)
  assert.equal(fs.readFileSync(trace, 'utf8'), 'lint:naming\n')
})
