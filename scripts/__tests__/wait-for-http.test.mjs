import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { waitForHttp } from '../wait-for-http.mjs'

async function runWaiter(...args) {
  let stderr = ''
  const code = await waitForHttp(args, (message) => {
    stderr += message
  })

  return { code, stderr }
}

test('HTTP readiness rejects unrecognized methods and protocols before probing', async () => {
  assert.equal((await runWaiter('https://example.test', 'POST', 1)).code, 2)
  assert.equal((await runWaiter('file:///fixture', 'HEAD', 1)).code, 1)
})

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  return `http://127.0.0.1:${server.address().port}/health`
}

test('HTTP readiness retries non-2xx responses and follows redirects', async () => {
  let requests = 0
  const server = createServer((request, response) => {
    requests += 1
    if (request.url === '/health' && requests === 1) {
      response.writeHead(503).end()

      return
    }

    if (request.url === '/health') {
      response.writeHead(302, { location: '/ready' }).end()

      return
    }

    response.writeHead(204).end()
  })
  const url = await listen(server)

  try {
    const result = await runWaiter(url, 'GET', 3000)

    assert.equal(result.code, 0, result.stderr)
    assert.ok(
      requests >= 3,
      `expected retries and redirect, received ${requests}`
    )
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})

test('HTTP readiness times out when the endpoint never returns 2xx', async () => {
  const server = createServer((_request, response) =>
    response.writeHead(503).end()
  )
  const url = await listen(server)

  try {
    const result = await runWaiter(url, 'GET', 350)

    assert.notEqual(result.code, 0)
    assert.match(result.stderr, /Timed out.*waiting for HTTP 2xx/u)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
