import assert from 'node:assert/strict'
import { safePath } from '../planning/paths.mjs'
import { isDigest } from '../planning/identity.mjs'

export function verifyEditor(op, observed) {
  const { editor } = op

  assert.ok(editor && op.tool === 'node')
  assert.deepEqual(op.args, ['build.mjs'])
  const { compilers, writes, output, copiedHost } = observed

  assert.ok(isDigest(copiedHost))
  assert.equal(copiedHost, editor.host)
  assert.deepEqual(
    compilers.map((c) => c.phase),
    ['workspace', 'declarations', 'package']
  )
  const pids = new Set([observed.pid, ...observed.services.map((c) => c.pid)])
  const required = new Set([
    ...editor.exports,
    editor.filename,
    'workspace-host.js',
    'workspace-host.d.ts',
    'workspace/workspace.js',
    'generated/api.js',
    'workspace-assets.js'
  ])
  const inputs = new Set(op.inputs)

  for (const row of compilers) {
    assert.ok(
      Number.isSafeInteger(row.pid) && row.pid > 0 && !pids.has(row.pid)
    )
    pids.add(row.pid)
    assert.deepEqual(row.files, [...new Set(row.files)].sort())
    for (const file of row.files) {
      assert.ok(
        safePath(file) &&
          (inputs.has(file) ||
            op.mounts.some((id) => file.startsWith(id.slice(6) + '/dist/'))),
        'Unexpected compiler input - ' + file
      )
    }

    assert.deepEqual(row.writes, [...new Set(row.writes)].sort())
    assert.ok(row.writes.every(safePath))
    if (row.phase === 'workspace') {
      assert.ok(row.files.includes(editor.entry))
      assert.deepEqual(row.writes, [])
    } else if (row.phase === 'declarations') {
      for (const file of editor.types) {
        assert.ok(row.files.includes(file))
      }

      assert.ok(
        row.writes.length && row.writes.every((f) => f.endsWith('.d.ts'))
      )
    } else {
      assert.ok(row.writes.length)
      for (const file of row.writes) {
        assert.match(file, /^(?:dist|compiled\/(?:src|build-inputs))\//)
        if (
          !file.startsWith('compiled/build-inputs/') ||
          file.endsWith('.d.ts')
        ) {
          required.add(
            file.replace(/^(?:dist|compiled\/(?:src|build-inputs))\//, '')
          )
        }
      }
    }
  }

  assert.deepEqual(writes, [...new Set(writes)].sort())
  assert.ok(writes.every(safePath))
  for (const name of required) {
    assert.ok(writes.includes(name), 'Missing SDK output - ' + name)
  }

  assert.ok(
    writes.some(
      (file) => file.startsWith('workspace/') && file.endsWith('.css')
    )
  )
  assert.ok(
    isDigest(output.digest) &&
      output.bytes > 0 &&
      output.members >= writes.length
  )
}
