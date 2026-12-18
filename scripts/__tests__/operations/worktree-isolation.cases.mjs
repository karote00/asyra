import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { testFolder } from './worker-fixture.mjs'

function fixture(t) {
  const root = testFolder(t)
  const linked = path.join(root, '.worktrees', 'new checkout')
  const env = {
    PATH: process.env.PATH,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CEILING_DIRECTORIES: path.dirname(root)
  }

  const run = (cwd, command, ...args) =>
    spawnSync(command, args, { cwd, env, encoding: 'utf8' })

  function git(cwd, ...args) {
    const result = run(cwd, 'git', ...args)

    assert.equal(result.status, 0, result.stderr)

    return result
  }

  function write(file, content = '') {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }

  const install = (cwd) =>
    run(cwd, process.execPath, path.resolve('scripts/ci/install-hooks.mjs'))

  const commit = (cwd) =>
    run(cwd, 'git', 'commit', '--allow-empty', '-qm', 'probe')

  git(root, 'init', '-q', '--template=')
  git(root, 'config', 'user.name', 'Fixture')
  git(root, 'config', 'user.email', 'fixture@example.invalid')
  write(path.join(root, '.gitignore'), '.yarn/\nnode_modules/\ndist/\n')
  write(path.join(root, 'AGENTS.md'), 'Fixture')
  write(path.join(root, 'scripts/git-hooks/pre-push'), '#!/bin/sh\nexit 0\n')
  fs.chmodSync(path.join(root, 'scripts/git-hooks/pre-push'), 0o755)
  write(
    path.join(root, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      workspaces: ['packages/*'],
      dependencies: { tool: '1.0.0' }
    })
  )
  write(
    path.join(root, 'packages/core/package.json'),
    JSON.stringify({
      name: '@example/core',
      scripts: { build: 'build' }
    })
  )
  git(root, 'add', '.')
  git(root, 'commit', '-qm', 'fixture')

  function modules(cwd) {
    const dir = path.join(cwd, 'node_modules')

    write(path.join(dir, '.yarn-state.yml'))
    write(path.join(dir, 'tool/package.json'), '{"name":"tool"}')
    fs.mkdirSync(path.join(dir, '@example'), { recursive: true })
    fs.symlinkSync('../../packages/core', path.join(dir, '@example/core'))
  }

  function add() {
    const result = install(root)

    assert.equal(result.status, 0, result.stderr)

    return git(root, 'worktree', 'add', '-q', '--detach', linked)
  }

  modules(root)

  return { root, linked, git, commit, write, install, add, modules }
}

test('new worktrees refuse ancestor fallback and borrowed installs without disrupting existing worktrees', (t) => {
  const { root, linked, git, commit, install, add, modules } = fixture(t)
  const existing = path.join(root, '.worktrees', 'in progress')

  git(root, 'worktree', 'add', '-q', '--detach', existing)
  const creation = add()

  assert.match(creation.stderr, /yarn install --immutable/)
  assert.equal(commit(existing).status, 0)
  assert.equal(commit(root).status, 0)
  fs.rmSync(path.join(linked, '.yarn'), { force: true, recursive: true })
  assert.match(commit(linked).stderr, /local install/)
  assert.notEqual(install(linked).status, 0)
  const dir = path.join(linked, 'node_modules')

  fs.symlinkSync(path.join(root, 'node_modules'), dir)
  assert.notEqual(install(linked).status, 0)
  assert.match(commit(linked).stderr, /node_modules/)
  fs.unlinkSync(dir)
  modules(linked)
  assert.equal(install(linked).status, 0)
  assert.equal(commit(linked).status, 0)
  fs.rmSync(path.join(dir, 'tool'), { recursive: true })
  assert.match(commit(linked).stderr, /tool/)
  assert.equal(git(linked, 'status', '--porcelain').stdout, '')
})

test('workspace, nested package, binary and output redirects fail even after a previous success', (t) => {
  const { root, linked, commit, write, add, modules } = fixture(t)

  add()
  modules(linked)
  const local = path.join(linked, 'node_modules/@example/core')

  fs.unlinkSync(local)
  assert.notEqual(commit(linked).status, 0)
  fs.symlinkSync(path.join(root, 'packages/core'), local)
  assert.notEqual(commit(linked).status, 0)
  fs.unlinkSync(local)
  fs.symlinkSync('../../packages/core', local)
  const output = path.join(root, 'packages/core/dist')

  write(path.join(output, 'index.js'))
  for (const relative of [
    'packages/core/dist',
    'packages/core/dist/index.js',
    'packages/core/node_modules',
    'packages/node_modules',
    'node_modules/.bin/tool',
    'node_modules/tool/node_modules/deep',
    'node_modules/tool/lib/index.js',
    'node_modules/tool/dist',
    '.yarn/cache',
    'node_modules/@example/alias',
    '.yarn/install-state.gz'
  ]) {
    const file = path.join(linked, relative)

    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.symlinkSync(output, file)
    const result = commit(linked)

    assert.notEqual(result.status, 0, relative)
    assert.match(result.stderr, /isolation/i)
    fs.unlinkSync(file)
  }

  assert.equal(commit(linked).status, 0)
  assert.ok(fs.existsSync(path.join(output, 'index.js')))
})

test('a custom checkout or commit hook prevents installation without replacing hooks', (t) => {
  for (const name of ['post-checkout', 'pre-commit']) {
    const { root, install, write } = fixture(t)
    const hook = path.join(root, '.git/hooks', name)

    write(hook, 'custom')
    assert.notEqual(install(root).status, 0)
    assert.equal(fs.readFileSync(hook, 'utf8'), 'custom')
    assert.equal(fs.existsSync(path.join(root, '.git/hooks/pre-push')), false)
  }
})

test('a later worktree cannot inherit a previous checkout exemption by reusing its path or skipping checkout', (t) => {
  const { root, git, linked, commit, install } = fixture(t)

  git(root, 'worktree', 'add', '-q', '--detach', linked)
  assert.equal(install(root).status, 0)
  assert.equal(commit(linked).status, 0)
  git(root, 'worktree', 'remove', linked)
  git(root, 'worktree', 'add', '-q', '--detach', '--no-checkout', linked)
  git(linked, 'read-tree', '-u', '--reset', 'HEAD')
  assert.equal(install(root).status, 0)
  assert.match(commit(linked).stderr, /local install/)
})

test('the preinstall check tolerates an empty checkout but rejects a redirected install before a write', (t) => {
  const { root, linked, add } = fixture(t)

  add()

  const verify = (...args) =>
    spawnSync(
      process.execPath,
      [path.resolve('scripts/ci/worktree-isolation.mjs'), ...args],
      { cwd: linked, encoding: 'utf8' }
    )

  assert.equal(verify('--before-install').status, 0)
  assert.notEqual(verify().status, 0)
  fs.symlinkSync(
    path.join(root, 'node_modules'),
    path.join(linked, 'node_modules')
  )
  assert.match(verify('--before-install').stderr, /Worktree isolation/)
  assert.ok(fs.existsSync(path.join(root, 'node_modules/tool/package.json')))
})

test('the tracked pre-push hook blocks a foreign dependency before delivery even in an existing checkout', (t) => {
  const { root, linked, git, write, modules } = fixture(t)

  git(root, 'worktree', 'add', '-q', '--detach', linked)
  modules(linked)
  for (const file of [
    'scripts/ci/worktree-isolation.mjs',
    'scripts/workspace-catalog.mjs'
  ]) {
    write(path.join(linked, file), fs.readFileSync(file))
  }

  write(
    path.join(linked, 'scripts/ci/delivery.mjs'),
    "console.log('delivery started')"
  )

  const push = () =>
    spawnSync(
      'sh',
      [path.resolve('scripts/git-hooks/pre-push'), 'origin', 'fixture'],
      { cwd: linked, encoding: 'utf8' }
    )

  assert.equal(push().stdout.trim(), 'delivery started')
  fs.symlinkSync(
    path.join(root, 'node_modules'),
    path.join(linked, 'packages/core/node_modules')
  )
  const result = push()

  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Worktree isolation/)
  assert.equal(result.stdout, '')
})
