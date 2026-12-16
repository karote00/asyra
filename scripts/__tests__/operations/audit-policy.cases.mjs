import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceOperations } from '../../ci/operations/catalog.mjs'
import { isolatedNode, verifyNode } from '../../ci/execution/node.mjs'
import { workingSource, testFolder } from './worker-fixture.mjs'

test('the audit policy suite covers scanner evidence without invoking an advisory check or borrowing Yarn', (t) => {
  const inventory = workingSource()
  const graph = sourceOperations(inventory)
  const op = graph.operation('test:scripts/__tests__/security-audit.test.mjs')

  assert.ok(op.inputs.includes('scripts/security-audit.mjs'))
  assert.ok(
    op.inputs.includes(
      'scripts/__tests__/fixtures/security-audit/picomatch.ndjson'
    )
  )
  assert.deepEqual(op.tools, [])
  const result = isolatedNode(op, inventory.select(op), testFolder(t))
  const report = verifyNode(op, result)

  assert.equal(report.launches.length, 1)
  assert.equal(report.cases.length, 18)
})

const repositoryRoot = process.cwd()

function cli(t, recursive, direct) {
  const parent = testFolder(t)

  const root = fs.mkdtempSync(path.join(parent, 'case-'))

  fs.mkdirSync(path.join(root, 'bin'))
  fs.writeFileSync(
    path.join(root, 'fixture.json'),
    JSON.stringify({ recursive, direct })
  )
  fs.writeFileSync(
    path.join(root, 'bin/yarn'),
    `#!/usr/bin/env node
import fs from 'node:fs';
const args = process.argv.slice(2);
fs.appendFileSync('calls.jsonl', JSON.stringify(args) + '\\n');
const fixture = JSON.parse(fs.readFileSync('fixture.json', 'utf8'));
const result = args.includes('--recursive') ? fixture.recursive : fixture.direct;
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
process.exit(result.status);
`,
    { mode: 0o755 }
  )
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repositoryRoot, 'package.json'), 'utf8')
  )

  assert.equal(
    manifest.scripts['security:audit'],
    'node scripts/security-audit.mjs'
  )
  const result = spawnSync(
    process.execPath,
    [path.join(repositoryRoot, 'scripts/security-audit.mjs')],
    {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: path.join(root, 'bin') + path.delimiter + process.env.PATH
      }
    }
  )
  const calls = fs.existsSync(path.join(root, 'calls.jsonl'))
    ? fs
        .readFileSync(path.join(root, 'calls.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map(JSON.parse)
    : []
  const evidenceRoot = path.join(root, 'tmp/security-audit')
  const directories = fs.existsSync(evidenceRoot)
    ? fs.readdirSync(evidenceRoot)
    : []
  const evidence =
    directories.length === 1 ? path.join(evidenceRoot, directories[0]) : null

  return { result, calls, evidence }
}

test('the actual root command returns policy statuses with deterministic scanner fixtures', (t) => {
  const clean = { status: 0, stdout: '' }
  const indirect = {
    status: 1,
    stdout: fs.readFileSync(
      'scripts/__tests__/fixtures/security-audit/picomatch.ndjson',
      'utf8'
    )
  }

  for (const [recursive, direct, status] of [
    [indirect, clean, 0],
    [indirect, indirect, 1],
    [clean, { status: 2 }, 2]
  ]) {
    const { result, calls, evidence } = cli(t, recursive, direct)

    assert.equal(result.status, status, result.stderr)
    assert.equal(calls.length, 2)
    assert.ok(evidence)
    assert.equal(
      fs.readFileSync(path.join(evidence, 'recursive.ndjson'), 'utf8'),
      recursive.stdout
    )
  }
})
