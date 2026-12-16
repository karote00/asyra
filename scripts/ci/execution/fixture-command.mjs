import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const scriptDigest =
  '92f2e4356f552f9240d41c131e16093ed2909046ae93f523852bc8124a25ed18'

function pages(probe, { file, args, cwd, source }, env) {
  const relative = path.relative(process.cwd(), cwd)

  if (probe === 'npm-prefix') {
    assert.equal(file, 'npm')
    assert.deepEqual(args, ['prefix'])
    assert.match(
      relative,
      /^tmp\/cloudflare-cli-test-[\w-]+\/tmp\/cloudflare-cli$/
    )
    assert.deepEqual(fs.readdirSync(cwd), ['package.json'])
    assert.ok(fs.lstatSync(path.join(cwd, 'package.json')).isFile())
    assert.equal(
      fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'),
      '{"private":true}\n'
    )
    Object.assign(env, {
      HOME: cwd,
      PATH: process.env.PATH,
      npm_config_cache: cwd + '/.npm-cache',
      npm_config_ignore_scripts: 'true',
      npm_config_offline: 'true',
      npm_config_update_notifier: 'false'
    })

    return
  }

  const current = probe === 'current'

  assert.ok(current || probe === 'obsolete')
  assert.match(
    relative,
    current
      ? /^tmp\/cloudflare-cli-test-[\w-]+$/
      : /^tmp\/cloudflare-obsolete-test-[\w-]+$/
  )
  assert.equal(source, current ? 'test-sha' : 'older-main')
  assert.equal(file, 'bash')
  assert.equal(args.length, 2)
  assert.equal(args[0], '-c')
  assert.equal(createHash('sha256').update(args[1]).digest('hex'), scriptDigest)
  const bin = path.join(cwd, 'bin')
  const gh = path.join(bin, 'gh')

  assert.ok(fs.lstatSync(bin).isDirectory() && fs.lstatSync(gh).isFile())
  assert.deepEqual(fs.readdirSync(bin), ['gh'])
  assert.equal(
    fs.readFileSync(gh, 'utf8'),
    '#!/bin/sh\nprintf ' + (current ? 'test-sha' : 'newer-main')
  )
  assert.deepEqual(
    fs.readdirSync(cwd).sort(),
    current ? ['bin', 'package.json'] : ['bin']
  )
  Object.assign(env, {
    PATH: bin + ':/bin:/usr/bin',
    GH_REPO: 'fixture/site',
    SOURCE_SHA: source,
    GITHUB_OUTPUT: path.join(cwd, 'output'),
    GITHUB_STEP_SUMMARY: path.join(cwd, 'summary')
  })
}

export function fixtureCommand(probe, request) {
  const { file, args, cwd, method } = request

  assert.equal(method, 'execFileSync')
  assert.ok(cwd === process.cwd() || cwd.startsWith(process.cwd() + '/tmp/'))
  assert.equal(path.resolve(cwd), cwd)
  assert.equal(fs.realpathSync(cwd), cwd)
  const env = { TZ: 'UTC', LANG: 'C', CI: 'true' }

  if (probe === 'backend-environment') {
    assert.equal(file, process.execPath)
    assert.deepEqual(args, [
      '--env-file-if-exists=.env',
      '-p',
      'process.env.DOCUMENT_BACKEND_PORT'
    ])
    assert.match(
      path.relative(process.cwd(), cwd),
      /^tmp\/backend-startup\/run-[\w-]+$/
    )
    const input = path.join(cwd, '.env')

    assert.ok(fs.lstatSync(input).isFile())
    assert.equal(
      fs.readFileSync(input, 'utf8'),
      'DOCUMENT_BACKEND_PORT=43219\n'
    )
  } else if (probe === 'node-version' || probe === 'yarn-version') {
    assert.equal(cwd, process.cwd())
    assert.deepEqual(args, ['--version'])
    if (probe === 'yarn-version') {
      assert.equal(file, 'yarn')
      Object.assign(env, {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        YARN_IGNORE_PATH: 'true',
        YARN_RC_FILENAME: '.validation-yarn.yml',
        YARN_ENABLE_TELEMETRY: 'false',
        YARN_ENABLE_NETWORK: 'false',
        COREPACK_ENABLE_NETWORK: '0',
        COREPACK_ENABLE_AUTO_PIN: '0'
      })
    } else {
      assert.equal(file, process.execPath)
    }
  } else {
    pages(probe, request, env)
  }

  const result = spawnSync(file, args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 65536,
    ...(probe === 'node-version' ? { timeout: 10000 } : {})
  })

  if (result.error) {
    throw result.error
  }

  const { status, pid, stdout } = result

  assert.equal(status, 0, result.stderr.slice(-350))
  const event = { probe, pid, status }

  if (probe === 'yarn-version') {
    event.version = stdout.trim()
  }

  return { stdout, event }
}
