import assert from 'node:assert/strict'
const stdio = ['pipe', 'pipe', 'pipe']

export function consumerFixture() {
  return function prepare(probe, request) {
    assert.equal(probe, 'consumer-quote')
    const { options } = request

    assert.equal(request.method, 'spawn')
    assert.ok(
      !options.shell &&
        !options.detached &&
        Object.keys(options).every((key) =>
          ['cwd', 'windowsHide', 'env', 'stdio'].includes(key)
        )
    )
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
}
