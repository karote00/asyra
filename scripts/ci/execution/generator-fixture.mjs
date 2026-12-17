import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const starter = 'create-app/starter-app'

const fingerprint = (file) =>
  createHash('sha256').update(fs.readFileSync(file)).digest('hex')

function checked(dir) {
  assert.equal(path.resolve(dir), dir)
  assert.equal(fs.realpathSync(dir), dir)

  return dir
}

function run(probe, file, args, cwd, options = {}) {
  const env = { LANG: 'C', TZ: 'UTC', CI: 'true', ...options.env }
  const result = spawnSync(file, args, {
    ...options,
    env,
    cwd,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024
  })

  if (result.error) {
    throw result.error
  }

  const { pid, status, stdout, stderr, output } = result

  assert.equal(
    status,
    probe.startsWith('starter-reject-') ? 1 : 0,
    stderr.slice(-450)
  )
  if (options.stdio) {
    assert.equal(output[3], options.journal)
  }

  return { stdout, stderr, event: { pid, status, probe } }
}

function generate(probe, request, entry, base, project, manager) {
  const { file, args, cwd, bin } = request

  assert.equal(file, process.execPath)
  assert.deepEqual(args, [entry, project, '--package-manager=' + manager])
  assert.equal(bin, checked(path.join(base, 'bin')))
  const target = path.join(cwd, project)
  const hook = path.join(import.meta.dirname, 'generator-child.mjs')
  const fixture = {
    name: manager,
    target,
    log: path.join(base, 'package-manager-log.jsonl'),
    status: probe === 'starter-reject-install' ? 42 : 0
  }
  const install =
    manager === 'npm' ? ['install'] : ['install', '--no-immutable']
  const command = [
    '--permission',
    '--allow-fs-read=' + base,
    '--allow-fs-read=' + path.resolve(path.dirname(entry), '..'),
    ...(probe.startsWith('starter-editor-')
      ? [
          '--allow-fs-read=' + path.resolve('node_modules'),
          '--allow-fs-read=' + checked(fs.realpathSync('node_modules'))
        ]
      : []),
    '--allow-fs-write=' + cwd,
    '--allow-fs-write=' + fixture.log,
    '--allow-fs-read=' + hook,
    '--import',
    hook,
    entry,
    ...args.slice(1)
  ]

  return run(probe, file, command, cwd, {
    stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    journal: JSON.stringify([manager, install, target]) + '\n',
    env: { MANAGER_FIXTURE: JSON.stringify(fixture) }
  })
}

export function generatorFixture() {
  let root, archive, checksum

  return (probe, request) => {
    const { file, args, cwd, method, bin, input, reserve } = request

    assert.equal(method, 'spawnSync')
    checked(cwd)
    if (
      !['starter-pack', 'starter-extract', 'starter-generate'].includes(probe)
    ) {
      return cli(probe, request)
    }

    assert.equal(input, undefined)
    assert.equal(reserve, undefined)
    if (probe === 'starter-pack') {
      assert.equal(root, undefined)
      assert.equal(bin, undefined)
      assert.equal(file, 'npm')
      assert.match(
        path.relative(process.cwd(), cwd),
        /^tmp\/starter-cli-packed-[a-zA-Z0-9]{6}$/
      )
      const pack = checked(path.join(cwd, 'pack'))

      assert.deepEqual(args, [
        'pack',
        '--ignore-scripts',
        path.resolve(starter),
        '--json',
        '--pack-destination',
        pack
      ])
      root = cwd
      const result = run(probe, file, args, cwd, {
        env: {
          PATH: process.env.PATH,
          HOME: root,
          npm_config_offline: 'true',
          npm_config_ignore_scripts: 'true',
          npm_config_cache: path.join(root, 'cache')
        }
      })
      const records = JSON.parse(result.stdout)

      assert.equal(records.length, 1)
      const { name, version } = JSON.parse(
        fs.readFileSync(path.join(starter, 'package.json'), 'utf8')
      )

      assert.match(records[0].filename, /^[\w-]+-[\w.-]+\.tgz$/)
      assert.equal(records[0].filename, name + '-' + version + '.tgz')
      archive = checked(path.join(pack, records[0].filename))
      checksum = fingerprint(archive)

      return result
    }

    const extract = checked(path.join(root, 'extract'))

    if (probe === 'starter-extract') {
      assert.equal(file, 'tar')
      assert.equal(bin, undefined)
      assert.equal(cwd, process.cwd())
      assert.deepEqual(args, ['-xzf', archive, '-C', extract])
      assert.equal(fingerprint(checked(archive)), checksum)
      assert.deepEqual(fs.readdirSync(extract), [])

      return run(probe, file, args, cwd, { env: { PATH: process.env.PATH } })
    }

    assert.equal(probe, 'starter-generate')
    assert.equal(cwd, path.join(root, 'generated'))
    const entry = checked(path.join(extract, 'package/bin/index.js'))

    assert.equal(fingerprint(entry), fingerprint(starter + '/bin/index.js'))

    return generate(probe, request, entry, root, 'packed-starter', 'yarn')
  }
}

function cli(probe, request) {
  const { file, args, cwd, input, bin, reserve } = request
  const relative = path.relative(process.cwd(), cwd)
  const kind = probe.slice('starter-'.length)

  if (kind === 'version') {
    assert.equal(file, 'npm')
    assert.deepEqual(args, ['--version'])
    assert.deepEqual([bin, reserve, input], [undefined, undefined, undefined])
    assert.match(relative, /^tmp\/starter-cli-npm-\w{6}\/npm-starter$/)

    return run(probe, file, args, cwd, {
      env: {
        HOME: cwd,
        PATH: process.env.PATH,
        npm_config_offline: 'true',
        npm_config_ignore_scripts: 'true',
        npm_config_cache: path.join(cwd, '.cache')
      }
    })
  }

  assert.equal(file, process.execPath)
  assert.equal(input, kind === 'reject-empty' ? '\n' : undefined)
  assert.equal(reserve, kind === 'reject-reserve' ? '1' : undefined)
  if (kind === 'editor-design' || kind === 'editor-whiteboard') {
    assert.match(relative, /^tmp\/editor-cli-\w{6}$/)
    const subject = path.join(cwd, 'subject')
    const provider = path.resolve(
      kind === 'editor-design'
        ? 'create-app/asyra-design'
        : 'create-app/asyra-whiteboard'
    )

    for (const file of [
      'bin/index.js',
      'package.json',
      'template/.env.example',
      'template/package.json'
    ]) {
      assert.equal(
        fingerprint(checked(path.join(subject, file))),
        fingerprint(path.join(provider, file))
      )
    }

    return generate(
      probe,
      request,
      path.join(subject, 'bin/index.js'),
      cwd,
      'example',
      'yarn'
    )
  }

  const entry = path.resolve(starter, 'bin/index.js')
  const prefix = relative.slice(0, -7)

  assert.match(relative, /^tmp\/starter-cli-[\w-]+-\w{6}$/)

  const checkPrefix = (name) => assert.equal(prefix, 'tmp/starter-cli-' + name)

  if (kind === 'npm' || kind === 'yarn') {
    checkPrefix(kind)

    return generate(probe, request, entry, cwd, kind + '-starter', kind)
  }

  if (kind === 'reject-install') {
    checkPrefix('install-fails')
    assert.equal(
      fs.readFileSync(checked(path.join(cwd, 'bin/yarn')), 'utf8'),
      '#!/usr/bin/env node\nprocess.exit(42)\n'
    )

    return generate(probe, request, entry, cwd, 'starter', 'yarn')
  }

  assert.equal(bin, undefined)
  const yarn = '--package-manager=yarn'
  const existing = ['already-here', yarn]
  const [dir, ...tail] = {
    help: ['pnpm-unsupported', '--help'],
    'reject-pnpm': ['pnpm-unsupported', 'starter', '--package-manager=pnpm'],
    'reject-empty': ['empty-name'],
    'reject-dot': ['invalid', '.', yarn],
    'reject-parent': ['invalid', '..', yarn],
    'reject-escape': ['invalid', '../escape', yarn],
    'reject-nested': ['invalid', 'nested/app', yarn],
    'reject-absolute': ['absolute-name', path.join(cwd, 'absolute'), yarn],
    'reject-directory': ['existing-directory', ...existing],
    'reject-file': ['existing-file', ...existing],
    'reject-symlink': ['existing-symlink', ...existing],
    'reject-reserve': ['copy-failure', 'starter', yarn],
    'reject-bun': ['unsupported', 'starter', '--package-manager=bun'],
    'reject-missing': ['missing-template', 'starter']
  }[kind]

  checkPrefix(dir)
  const source =
    kind === 'reject-missing'
      ? checked(path.join(cwd, 'package/bin/index.js'))
      : entry

  assert.equal(fingerprint(source), fingerprint(entry))
  assert.deepEqual(args, [source, ...tail])
  const options = [
    '--permission',
    '--allow-fs-read=' + path.resolve(starter),
    '--allow-fs-read=' + cwd,
    '--allow-fs-write=' + cwd
  ]

  return run(probe, file, [...options, ...args], cwd, {
    input,
    env: reserve ? { STARTER_APP_TEST_FAIL_AFTER_RESERVE: reserve } : {}
  })
}
