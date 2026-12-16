import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { pathToFileURL, fileURLToPath, URL } from 'node:url'
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { createHash } from 'node:crypto'
import workers from 'node:worker_threads'
import children from 'node:child_process'

const runner = process.argv[2]
const permissions = process.permission

assert.ok(
  permissions &&
    !['child', 'fs.write', 'fs.read', 'addon'].some((scope) =>
      permissions.has(scope)
    )
)
assert.equal(permissions.has('worker'), runner === 'eslint')

let denied = false

function reject() {
  denied = true
  throw new Error('Unexpected file checker launch')
}

for (const api of [
  'fork',
  'exec',
  'execFile',
  'execSync',
  'execFileSync',
  'spawn',
  'spawnSync'
]) {
  children[api] = reject
}

let workerStarted = false

workers.Worker = new Proxy(workers.Worker, {
  construct(target, args) {
    const [url, options] = args

    if (
      workerStarted ||
      runner !== 'eslint' ||
      options?.eval ||
      !(url instanceof URL) ||
      fileURLToPath(url) !==
        path.join(process.env.TOOL_ROOT, 'eslint-plugin-prettier', 'worker.mjs')
    ) {
      return reject()
    }

    workerStarted = true

    return Reflect.construct(target, args)
  }
})
syncBuiltinESMExports()

const load = (file) => import(pathToFileURL(path.resolve(file)).href)

const requests = JSON.parse(readFileSync(0, 'utf8'))
const observed = []

async function checker() {
  if (runner === 'naming') {
    return (await load('scripts/ci/operations/check-name.mjs')).checkName
  }

  if (runner === 'dependency') {
    return (await load('scripts/ci/operations/check-file.mjs')).checkFile
  }

  assert.equal(runner, 'eslint')
  const { ESLint } = createRequire(path.resolve('eslint.config.js'))('eslint')
  const engine = new ESLint({
    cwd: process.cwd(),
    overrideConfigFile: 'scripts/ci/lint-rules.mjs',
    cache: false,
    concurrency: 'off'
  })

  return async ({ args: [file] }, read) => {
    const results = await engine.lintText(read(file).toString(), {
      filePath: file,
      warnIgnored: false
    })

    assert.equal(results.length, 1, 'Excluded file - ' + file)
    const [result] = results

    assert.equal(result.filePath, path.resolve(file))
    assert.ok(
      !result.messages.some((m) => m.fatal || m.severity === 2),
      file + ' ' + JSON.stringify(result.messages.slice(0, 4))
    )
    assert.equal(result.errorCount, 0)
    assert.equal(result.fatalErrorCount, 0)

    return result.warningCount
  }
}

const check = await checker()

for (const request of requests) {
  const files = []
  let oid

  const read = (file) => {
    assert.equal(file, request.args[0])
    files.push(file)
    const data = readFileSync(file)

    oid = createHash(request.width === 64 ? 'sha256' : 'sha1')
      .update('blob ' + data.length + '\0')
      .update(data)
      .digest('hex')

    return data
  }

  const warnings = (await check(request, read)) ?? 0

  assert.deepEqual(files, request.args)
  observed.push({
    runner,
    files,
    oid,
    count: files.length,
    errors: 0,
    warnings,
    tools: process.env.TOOL_KEY ? [process.env.TOOL_KEY] : []
  })
}

assert.ok(!denied)
writeFileSync(3, JSON.stringify({ pid: process.pid, observed }))
