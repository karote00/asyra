import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fixtureEnvironment } from './fixture-git.mjs'
import { fixtureCli } from './fixture-cli.mjs'

const design = '--prod=asyra-design'
const plans = [
  ['validate', design],
  ['full', design],
  ['framework'],
  ['create-app', design],
  ['validate', '--framework'],
  ['validate', '--framework', '--preserve']
]
const workspace = [
  ['init', '--quiet', '--initial-branch=release-validation'],
  ['add', '--all'],
  [
    '-c',
    'user.name=Asyra Release Validation',
    '-c',
    'user.email=release-validation@local.invalid',
    'commit',
    '--quiet',
    '--no-gpg-sign',
    '--message=Release validation snapshot'
  ],
  ['rev-parse', '--show-toplevel'],
  ['rev-parse', '--verify', 'HEAD'],
  ['status', '--porcelain']
]

const versions = { npm: '11.0.0', pnpm: '9.15.0', yarn: '4.3.1' }

function real(file) {
  assert.equal(fs.realpathSync(file), file)

  return file
}

function nodeCommand(file, args, cwd, grants) {
  assert.equal(file, process.execPath)

  return spawnSync(file, ['--permission', ...grants, ...args], {
    cwd,
    encoding: 'utf8',
    env: { LANG: 'C', TZ: 'UTC' }
  })
}

function invokeManager(name, dir) {
  const script = real(path.join(dir, name))

  assert.equal(
    fs.readFileSync(script, 'utf8'),
    `#!/usr/bin/env node
import fs from 'node:fs'
if (process.argv[2] === '--version') console.log('${versions[name]}')
else if (JSON.parse(fs.readFileSync('package.json')).packageManager !== '${name}@${versions[name]}') process.exit(1)
`
  )
  const install = {
    npm: ['install'],
    pnpm: ['install', '--no-frozen-lockfile'],
    yarn: ['install', '--no-immutable']
  }
  const steps =
    name === 'yarn' ? [install[name]] : [['--version'], install[name]]

  return ({ file, args, method, options }) => {
    assert.equal(method, 'execFileSync')
    assert.equal(name, file)
    assert.deepEqual(args, steps.shift())
    const cwd = real(path.join(dir, 'project-' + name))

    assert.equal(cwd, options.cwd)
    assert.ok(!options.shell && !options.input)
    const result = nodeCommand(process.execPath, [script, ...args], cwd, [
      '--allow-fs-read=' + script,
      '--allow-fs-read=' + path.join(cwd, 'package.json')
    ])

    assert.ok(
      !result.signal && !result.error && result.status === 0,
      result.stderr
    )

    return {
      event: { actions: [{ pid: result.pid, kind: args[0] }] },
      stdout: result.stdout
    }
  }
}

export async function releaseFixture(probe, request, root) {
  const [, name, seq, status] = probe.split(':')
  const i = Number(seq)
  const { args, file, method, options } = request
  const cwd = real(options.cwd)
  const rel = path.relative(process.cwd(), cwd)
  const grants = ['--allow-fs-read=' + process.cwd()]
  let result
  let actions = []

  if (name === 'workspace') {
    assert.equal(file, 'git')
    assert.match(
      rel,
      /^tmp\/release-validation-test-\w{6}\/validation\/release-validation-\w{6}$/
    )
    assert.deepEqual(args, workspace[i])
    assert.equal(method, i < 3 ? 'execFileSync' : 'spawnSync')
    assert.deepEqual(
      options,
      i < 3 ? { cwd, stdio: 'ignore' } : { cwd, encoding: 'utf8' }
    )
    const git = path.join(cwd, '.git')

    if (i > 0) {
      assert.ok(fs.lstatSync(git).isDirectory())
    } else {
      assert.ok(!fs.existsSync(git))
    }

    result = spawnSync(file, args, {
      cwd,
      encoding: 'utf8',
      env: fixtureEnvironment(cwd)
    })
  } else {
    assert.equal(file, process.execPath)
    assert.equal(method, 'spawnSync')
    assert.equal(options.encoding, 'utf8')
    if (name === 'plan') {
      assert.deepEqual(options, { cwd: process.cwd(), encoding: 'utf8' })
      const [step, ...flags] = plans[i]

      assert.deepEqual(args, [
        'scripts/release-' + step + '.js',
        ...flags,
        '--plan'
      ])
      result = nodeCommand(file, args, cwd, grants)
    } else {
      assert.equal(fs.realpathSync('node_modules'), root)
      grants.push('--allow-fs-read=' + root, '--allow-fs-write=' + cwd)
      if (name === 'generator') {
        assert.match(rel, /^tmp\/release-template-generator-fixture-\w{6}$/)
        assert.deepEqual(options, { cwd, encoding: 'utf8' })
        assert.deepEqual(args, [
          path.resolve('scripts/release-template.js'),
          '--prod=fixture-app',
          ...([1, 3, 4].includes(i) ? ['--check'] : [])
        ])
        result = nodeCommand(file, args, cwd, grants)
      } else {
        assert.equal(name, 'editor')
        const editor = path.resolve('create-app/asyra-design/bin/index.js')

        if (i < 2) {
          assert.match(rel, /^tmp\/create-app-target-test-\w{6}\/invocation$/)
          assert.deepEqual(options, { cwd, encoding: 'utf8' })
          assert.deepEqual(
            args,
            i === 0
              ? [editor, 'create-valid-app', '--package-manager=unsupported']
              : [editor, '../escaped', '--package-manager=yarn']
          )
          result = nodeCommand(file, args, cwd, grants)
        } else {
          const manager = Object.keys(versions)[i - 2]

          assert.ok(manager)
          assert.match(rel, /^tmp\/design-managers-\w{6}$/)
          assert.equal(options.env.PATH.split(path.delimiter)[0], cwd)
          assert.deepEqual(args, [
            editor,
            'project-' + manager,
            '--package-manager=' + manager
          ])
          const run = await fixtureCli({
            file,
            cwd,
            args,
            grants,
            preload: 'manager-preload',
            execute: invokeManager(manager, cwd)
          })

          result = run.result
          actions = run.actions
        }
      }
    }
  }

  assert.ok(
    !result.error && !result.signal && Number(status) === result.status,
    'Release process ' + probe + ' ' + result.stderr.slice(-450)
  )

  return {
    event: { probe, pid: result.pid, status: result.status, actions },
    stdout: result.stdout,
    stderr: result.stderr,
    status: result.status,
    pid: result.pid
  }
}
