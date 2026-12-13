/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { loadContract } = require('../contracts.cjs')
const { createTaskOwner } = require('../agent-task.cjs')
const root = path.resolve(__dirname, '../../../..')
const parent = path.join(root, 'tmp/flow-inspector/agent-task-tests')

fs.mkdirSync(parent, { recursive: true })
const sourceFile = 'packages/factory/src/data-transact.ts'

function fixture(options = {}) {
  const directory = fs.mkdtempSync(path.join(parent, 'run-'))
  const contract = loadContract(root)
  const owner = createTaskOwner(root, {
    directory,

    getBaseline: () => ({ contract, revision: 1 }),

    available: () => true,

    ...options
  })
  const request = {
    requestId: randomUUID(),
    stepId: 'finalize-transaction-state',
    objective: 'Review a bounded owner change',
    allowedFiles: [sourceFile],
    adapter: 'demonstration',
    scenario: 'repair',
    contractDigest: contract.digest,
    revision: 1,
    budgets: { elapsedMs: 60000, toolCalls: 20, attempts: 3 }
  }

  return { owner, request, directory, contract }
}

module.exports = { fixture, root, sourceFile, parent }
