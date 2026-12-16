import { fileURLToPath, URL } from 'node:url'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { isolatedTree } from './materialize.mjs'
import { nodeGrants } from './grants.mjs'
import { isDigest } from '../planning/identity.mjs'

const harness = fileURLToPath(new URL('./file-child.mjs', import.meta.url))

export function fileBatch({ items, source, parent, tool }) {
  const [{ operation: op }] = items
  const runner = op.runner

  assert.ok(['naming', 'dependency', 'eslint'].includes(runner))
  assert.equal(Boolean(tool), runner !== 'naming')
  const files = new Set()
  const inputs = new Set()
  const requests = []

  for (const { key, operation, subject, tools, resources, status } of items) {
    const { id, args, owner, context } = operation
    const [file] = args

    assert.ok(
      isDigest(key) && !files.has(file) && operation.inputs.includes(file)
    )
    assert.equal(operation.runner, runner)
    assert.equal(status, 'execute')
    assert.deepEqual(operation.tools, op.tools)
    assert.deepEqual(args, [file])
    assert.equal(id, runner + ':' + file)
    assert.equal(subject, source.entries[file].oid)
    assert.deepEqual(tools, tool ? [tool.key] : [])
    assert.deepEqual(resources, tools)
    files.add(file)
    for (const input of operation.inputs) {
      inputs.add(input)
    }

    requests.push({ runner, args, context, owner, width: subject.length })
  }

  return isolatedTree(
    { op: { inputs: [...inputs] }, source, parent },
    (area) => {
      const { cwd, env } = area
      const flags = [
        '--permission',
        '--allow-fs-read=' + cwd,
        '--allow-fs-read=' + harness,
        '--allow-fs-read=' +
          fileURLToPath(new URL('./prettier-worker.mjs', import.meta.url))
      ]

      if (tool) {
        nodeGrants(op, tool, area, flags)
      }

      if (runner === 'eslint') {
        flags.push('--allow-worker')
      }

      const result = spawnSync(process.execPath, [...flags, harness, runner], {
        cwd,
        env: { TZ: 'UTC', LANG: 'C', CI: 'true', ...env },
        input: JSON.stringify(requests),
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        stdio: ['pipe', 'pipe', 'pipe', 'pipe']
      })

      if (result.error) {
        throw result.error
      }

      assert.equal(
        result.status,
        0,
        'File batch failed - ' + result.stderr.slice(-1600)
      )
      assert.equal(result.signal, null)
      const { pid, observed } = JSON.parse(result.output[3])

      assert.equal(pid, result.pid)
      assert.equal(observed.length, items.length)

      return items.map(({ operation, key, subject }, i) => {
        const row = observed[i]

        assert.deepEqual(row.files, operation.args)
        assert.equal(row.oid, subject)

        return { id: operation.id, key, pid, status: 'passed', observed: row }
      })
    }
  )
}
