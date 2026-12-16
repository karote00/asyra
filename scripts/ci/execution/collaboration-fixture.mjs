import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'

export function collaborationFixture(probe, request, root) {
  const { method, file, args, options } = request

  assert.equal(method, 'spawn')
  assert.equal(file, process.execPath)
  const cwd = path.resolve('apps/asyra-design')

  assert.equal(fs.realpathSync(options.cwd), cwd)
  assert.equal(path.resolve(options.cwd), cwd)
  const entry = 'dist/collaboration-server/collaboration-server.js'
  const mode = probe.slice('collaboration-'.length)
  const patched = mode !== 'ordinary'
  const hook = './__tests__/collaboration-probe.mjs'
  const stdio = [patched ? 'pipe' : 'ignore', 'pipe', 'pipe']

  assert.deepEqual(args, patched ? ['--import', hook, entry] : [entry])
  assert.deepEqual(options, { cwd: options.cwd, env: options.env, stdio })
  const origin = options.env.APP_URL
  const { env } = options

  assert.deepEqual(
    Object.keys(env).filter(
      (k) =>
        ![
          'APP_URL',
          'DOCUMENT_PERSISTENCE_BACKEND_URL',
          'DOCUMENT_PERSISTENCE_MAX_SERIALIZED_BYTES',
          'DOCUMENT_PERSISTENCE_MAX_PUBLICATIONS',
          'DOCUMENT_PERSISTENCE_RETRY_INTERVAL_MS',
          'COLLABORATION_PROFILE',
          'COLLABORATION_WS_PORT',
          'COLLABORATION_TEST_PROBE'
        ].includes(k)
    ),
    []
  )
  assert.match(
    env.DOCUMENT_PERSISTENCE_BACKEND_URL,
    /^http:\/\/127\.0\.0\.1:\d{4,5}$/
  )
  assert.match(env.COLLABORATION_WS_PORT, /^\d{4,5}$/)
  assert.ok(
    Number(env.COLLABORATION_WS_PORT) > 1023 &&
      Number(env.COLLABORATION_WS_PORT) <= 65535
  )
  if (origin !== undefined) {
    assert.match(origin, /^http:\/\/localhost:\d{4,5}$/)
  }

  assert.equal(env.COLLABORATION_TEST_PROBE, patched ? mode : undefined)
  assert.equal(env.DOCUMENT_PERSISTENCE_MAX_SERIALIZED_BYTES, '1073741824')
  assert.ok(
    [undefined, '1'].includes(env.DOCUMENT_PERSISTENCE_MAX_PUBLICATIONS)
  )
  assert.ok([undefined, '1'].includes(env.COLLABORATION_PROFILE))
  assert.ok(
    [undefined, '250'].includes(env.DOCUMENT_PERSISTENCE_RETRY_INTERVAL_MS)
  )
  const modules = path.resolve('node_modules')

  assert.equal(fs.realpathSync(path.join(modules, 'ws')), path.join(root, 'ws'))

  return {
    file,
    args: [
      '--permission',
      ...[cwd, modules, root].map((p) => '--allow-fs-read=' + p),
      ...args
    ],
    options: { env, cwd, stdio }
  }
}
