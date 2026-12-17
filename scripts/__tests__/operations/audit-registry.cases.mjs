import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { testFolder } from './worker-fixture.mjs'

function registry(t) {
  const requests = []
  const findings = new Set()
  const server = createServer(async (req, res) => {
    const chunks = []

    for await (const chunk of req) {
      chunks.push(chunk)
    }

    const body = Buffer.concat(chunks).toString()
    const packages = body ? Object.keys(JSON.parse(body)).sort() : []

    requests.push({ method: req.method, url: req.url, packages })
    res.writeHead(200, { 'content-type': 'application/json' })
    if (req.method === 'GET') {
      const name = req.url.slice(1)

      res.end(
        JSON.stringify({
          name,
          versions: { '1.0.0': { version: '1.0.0', name } }
        })
      )

      return
    }

    res.end(
      JSON.stringify(
        Object.fromEntries(
          packages
            .filter((p) => findings.has(p))
            .map((name) => [
              name,
              [
                {
                  id: name === 'direct' ? 11 : 12,
                  url: 'https://example.test/advisory/' + name,
                  title: 'Advisory for ' + name,
                  severity: name === 'direct' ? 'high' : 'critical',
                  vulnerable_versions: '*'
                }
              ]
            ])
        )
      )
    )
  })

  server.listen(0, '127.0.0.1')
  t.after(() => new Promise((resolve) => server.close(resolve)))

  return { server, requests, findings }
}

const lock = `__metadata:
  version: 8
"fixture@workspace:.":
  version: 0.0.0-use.local
  resolution: "fixture@workspace:."
  dependencies:
    direct: "npm:1.0.0"
  languageName: unknown
  linkType: soft
"direct@npm:1.0.0":
  version: 1.0.0
  resolution: "direct@npm:1.0.0"
  dependencies:
    indirect: "npm:1.0.0"
  languageName: node
  linkType: hard
"indirect@npm:1.0.0":
  version: 1.0.0
  resolution: "indirect@npm:1.0.0"
  languageName: node
  linkType: hard
`

test('two advisory queries retain the same complete reports as the default Yarn scans without package metadata or installation', async (t) => {
  const cwd = testFolder(t)
  const { server, requests, findings } = registry(t)

  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: cwd,
    COREPACK_ENABLE_NETWORK: '0',
    YARN_GLOBAL_FOLDER: path.join(cwd, 'state'),
    YARN_NPM_REGISTRY_SERVER: url,
    YARN_NPM_AUDIT_REGISTRY: url,
    YARN_UNSAFE_HTTP_WHITELIST: '127.0.0.1',
    YARN_ENABLE_SCRIPTS: 'false',
    YARN_ENABLE_TELEMETRY: 'false'
  }
  const { packageManager } = JSON.parse(fs.readFileSync('package.json', 'utf8'))

  fs.writeFileSync(
    path.join(cwd, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      private: true,
      packageManager,
      dependencies: { direct: '1.0.0' }
    })
  )
  fs.writeFileSync(path.join(cwd, 'yarn.lock'), lock)

  async function run(file, args, expected) {
    const proc = spawn(file, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = '',
      stderr = ''

    proc.stdout.on('data', (b) => {
      stdout += b
    })
    proc.stderr.on('data', (b) => {
      stderr += b
    })
    const [code, signal] = await once(proc, 'close')

    assert.equal(signal, null)
    assert.equal(code, expected, stdout + stderr)

    return stdout
  }

  const command = path.resolve('scripts/security-audit.mjs')

  findings.add('indirect')
  const indirect = await run(process.execPath, [command], 0)

  assert.match(indirect, /passed-with-transitive-findings/)
  assert.match(indirect, /critical/)
  findings.add('direct')
  const output = await run(process.execPath, [command], 1)

  assert.match(output, /blocked-direct-findings/)
  const current = requests.splice(0)
  const bulk = { method: 'POST', url: '/-/npm/v1/security/advisories/bulk' }
  const pair = [
    { ...bulk, packages: ['direct', 'indirect'] },
    { ...bulk, packages: ['direct'] }
  ]

  for (const options of [['--recursive'], []]) {
    const original = await run(
      'yarn',
      ['npm', 'audit', '--all', ...options, '--severity', 'high', '--json'],
      1
    )

    assert.ok(original.includes('Advisory for direct'))
    const scope = options.length ? 'recursive' : 'direct'
    const directory = output.match(/Evidence: (.+)\n$/)[1]

    assert.equal(path.dirname(directory), path.join(cwd, 'tmp/security-audit'))
    assert.equal(
      fs.readFileSync(path.join(directory, scope + '.ndjson'), 'utf8'),
      original
    )
  }

  assert.ok(requests.some((r) => r.method === 'GET'))
  assert.deepEqual(current, [...pair, ...pair])
  assert.ok(!fs.existsSync(path.join(cwd, 'node_modules')))
})
