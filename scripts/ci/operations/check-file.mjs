import assert from 'node:assert/strict'
import { posix as path } from 'node:path'
import { validateSourceImports } from '../dependency-source.mjs'

export function checkFile({ runner, args, context, owner }, read) {
  assert.equal(args.length, 1)
  const [file] = args
  const bytes = read(file)
  const source = bytes.toString()

  assert.equal(runner, 'dependency')
  if (path.basename(file) === 'package.json') {
    assert.equal(context.self, false, 'Self dependency - ' + file)

    return
  }

  const missing = validateSourceImports({
    ...context,
    relativeFile: path.relative(owner, file),
    source
  })

  assert.deepEqual(
    missing,
    [],
    'Undeclared in ' + owner + ' - ' + missing.join(', ')
  )
}
