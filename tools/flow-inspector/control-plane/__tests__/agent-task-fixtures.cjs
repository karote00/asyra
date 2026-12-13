/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { loadContract } = require('../contracts.cjs')
const { captureSource, sha256 } = require('../snapshot.cjs')
const { createTaskOwner } = require('../agent-task.cjs')
const { fixture, root, sourceFile, parent } = require('./agent-fixture.cjs')

const providerAuthorization = () => ({
  id: randomUUID(),
  actor: 'human',
  adapter: 'codex-app-server',
  model: 'gpt-5.6-sol',
  billing: 'chatgpt-subscription',
  maxRequests: 4,
  expiresAt: '2099-01-01T00:00:00.000Z'
})

module.exports = {
  test,
  assert,
  fs,
  path,
  randomUUID,
  loadContract,
  captureSource,
  sha256,
  createTaskOwner,
  fixture,
  root,
  sourceFile,
  parent,
  providerAuthorization
}
