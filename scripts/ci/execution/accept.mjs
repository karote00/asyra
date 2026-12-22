import { auditWork, checkObservations } from '../planning/file-results.mjs'
import { verifyAudit } from './audit.mjs'
import { verifyVitest } from './vitest.mjs'
import { verifyBundle } from './bundler.mjs'
import { verifyCompiler } from './compiler.mjs'
import assert from 'node:assert/strict'
import { digest, isDigest, validateCandidate } from '../planning/identity.mjs'
import { verifyNode } from './node.mjs'

function verifyFile(item, observed) {
  const { operation, subject, tools } = item
  const {
    runner,
    args: [file]
  } = operation

  assert.deepEqual(operation.args, [file])
  assert.equal(operation.id, runner + ':' + file)
  assert.ok(operation.inputs.includes(file))
  assert.match(subject, /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/)
  assert.ok(Number.isSafeInteger(observed.warnings) && observed.warnings >= 0)
  assert.deepEqual(observed, {
    runner,
    files: [file],
    oid: subject,
    count: 1,
    errors: 0,
    warnings: runner === 'eslint' ? observed.warnings : 0,
    tools
  })
}

function verify(item, report) {
  const { operation, key, tools } = item
  const { pid, observed } = report

  assert.ok(isDigest(key) && Number.isSafeInteger(pid) && pid > 0)
  assert.deepEqual(report, {
    id: operation.id,
    key,
    pid,
    status: 'passed',
    observed
  })
  assert.ok(Array.isArray(tools) && tools.every(isDigest))
  switch (operation.runner) {
    case 'audit':
      verifyAudit(item, report)
      break
    case 'naming':
    case 'dependency':
    case 'eslint':
      assert.equal(tools.length, operation.runner === 'naming' ? 0 : 1)
      verifyFile(item, observed)
      break
    case 'build':
    case 'tsc':
      if (['vite', 'node', 'next'].includes(operation.tool)) {
        verifyBundle(item, report)
        break
      }

      assert.ok(
        operation.tool === 'tsc' ||
          (operation.runner === 'tsc' && operation.roots.length === 1)
      )
      verifyCompiler(item, report)
      break
    case 'supervised':
    case 'vitest':
      verifyVitest(item, report)
      break
    case 'node': {
      const work = auditWork(item)

      assert.equal(tools.length, operation.tools.length ? 1 : 0)
      assert.equal(pid, observed.pid)
      checkObservations(work, observed)
      verifyNode(work, observed, tools.length ? { key: tools[0] } : undefined)
      break
    }

    default:
      throw new Error('Unsupported evidence - ' + operation.runner)
  }
}

function setOf(ids) {
  const result = new Set(ids)

  assert.equal(result.size, ids.length, 'Duplicate identity')

  return result
}

// Use the original worker evidence for a hit. Validate exactly the same
// payload after checking the receipt's origin and its signed digest.
export function acceptReports(plan, fresh, originals) {
  validateCandidate(plan.identity)
  const executed = setOf(plan.execute)
  const required = setOf(plan.required)
  const prepared = setOf(plan.prepare)
  const reused = setOf(plan.reused)
  const active = new Set([...required, ...prepared])

  assert.equal(active.size, required.size + prepared.size)
  assert.deepEqual(active, new Set(Object.keys(plan.operations)))
  assert.deepEqual(active, new Set([...executed, ...reused]))
  assert.equal(active.size, executed.size + reused.size)
  assert.deepEqual(
    setOf(fresh.map((r) => r.id)),
    executed,
    'Missing or extra executions'
  )
  const byId = new Map(fresh.map((r) => [r.id, r]))
  const outcomes = []

  for (const id of active) {
    const item = plan.operations[id]
    const { operation, proof, status, key } = item

    assert.equal(operation.id, id)
    assert.ok(
      !prepared.has(id) || status !== 'reused',
      'Unexpected reuse outside obligations'
    )
    if (status === 'restore') {
      assert.equal(operation.runner, 'build')
      assert.deepEqual(item.resources, [key])
      const archive = plan.resources.find((r) => r.key === key)

      assert.ok(
        archive &&
          archive.kind === 'build' &&
          archive.proof === proof.digest &&
          isDigest(archive.digest)
      )
    }

    if (status === 'reused') {
      assert.deepEqual(item.resources, [])
    }

    let report
    const original = executed.has(id)

    if (original) {
      assert.equal(status, 'execute')
      assert.equal(proof, null)
      assert.deepEqual(item.resources, item.tools)
      report = byId.get(id)
    } else {
      assert.ok(status === 'reused' || status === 'restore')
      assert.ok(proof && isDigest(proof.digest) && !plan.identity.fork)
      report = originals.load(proof, id, key)
      assert.equal(
        originals.authenticate(proof, report, id, key),
        true,
        'Untrusted original'
      )
      assert.equal(digest(report), proof.digest, 'Changed original')
    }

    verify(item, report)
    if (status === 'restore') {
      const archived = plan.resources.find((r) => r.key === key)

      assert.equal(
        report.observed.output.digest,
        archived.digest,
        'Restored bytes do not match original'
      )
    }

    outcomes.push({
      id,
      key,
      status: 'passed',
      digest: digest(report),
      original,
      ...(original ? {} : { proof })
    })
  }

  return { identity: plan.identity, outcomes, conclusion: 'success' }
}
