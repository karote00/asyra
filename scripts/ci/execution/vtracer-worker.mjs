import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { types } from 'node:util'

export function vectorWorker(args, contract, root) {
  const [program, options] = args
  const { tool } = contract

  assert.equal(tool, '@visioncortex/vtracer')
  assert.equal(args.length, 2)
  assert.equal(typeof program, 'string')
  assert.equal(
    createHash('sha256').update(program).digest('hex'),
    contract.program
  )
  assert.deepEqual(Object.keys(options).sort(), [
    'eval',
    'transferList',
    'workerData'
  ])
  assert.equal(options.eval, true)
  const { workerData, transferList } = options

  assert.deepEqual(Object.keys(workerData).sort(), [
    'bytes',
    'modulePath',
    'options'
  ])
  const directory = path.join(root, tool)

  assert.equal(workerData.modulePath, path.join(directory, 'index.js'))
  assert.ok(types.isArrayBuffer(workerData.bytes))
  assert.equal(transferList.length, 1)
  assert.equal(transferList[0], workerData.bytes)

  return [
    program,
    {
      ...options,
      env: {},
      execArgv: ['--permission', '--allow-fs-read=' + directory]
    }
  ]
}
