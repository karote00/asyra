import assert from 'node:assert/strict'
import { evidence, snapshot } from './candidate.mjs'
import { run } from 'node:test'
import { checkout, verifyCutover } from './cutover.mjs'
import { filesForGates, evidenceFiles } from './gates.mjs'
import { checkResults } from './results.mjs'
import { digest } from '../planning/identity.mjs'

// Local acceptance is a separate owner. It must never be imported into a PR
// worker. Check the unfiltered tree before starting any expensive proof.
export async function acceptRouting(events = []) {
  const tree = checkout()
  const plan = filesForGates(evidenceFiles(tree.files), tree.read)
  const inventory = verifyCutover(tree)
  const files = [...plan.keys()]
  const controller = new globalThis.AbortController()
  let cases

  try {
    cases = await checkResults(
      plan,
      recordResults(
        run({ files, concurrency: 1, signal: controller.signal }),
        events
      )
    )
  } catch (error) {
    controller.abort()
    throw error
  }

  return describe(plan, cases, inventory)
}

function describe(plan, cases, inventory) {
  const files = [...plan.keys()]
  const groups = new Map()

  for (const [file, { gates }] of plan) {
    for (const gate of gates) {
      if (!groups.has(gate)) {
        groups.set(gate, [])
      }

      groups.get(gate).push(file)
    }
  }

  return {
    inventory,
    files,
    cases,
    requirements: [...groups]
      .sort(([a], [b]) => a - b)
      .map(([id, files]) => ({ id, files }))
  }
}

export async function* recordResults(stream, events) {
  for await (const event of stream) {
    if (
      ['test:enqueue', 'test:pass', 'test:summary', 'test:fail'].includes(
        event.type
      )
    ) {
      events.push(
        JSON.parse(JSON.stringify({ type: event.type, data: event.data }))
      )
    }

    yield event
  }
}

export async function reviewProof({ events, report }) {
  const tree = checkout()
  const plan = filesForGates(evidenceFiles(tree.files), tree.read)
  const cases = await checkResults(plan, events)

  assert.equal(report.inventory.files, tree.files.length)
  assert.ok(
    Number.isSafeInteger(report.inventory.operations) &&
      report.inventory.operations > 0
  )
  assert.deepEqual(describe(plan, cases, report.inventory), report)
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 2) {
      throw new Error(
        'Routing acceptance requires the complete local proof set'
      )
    }

    const candidate = snapshot()
    const finish = evidence.begin('routing', candidate)
    const events = []
    const report = await acceptRouting(events)

    assert.ok(
      candidate.clean,
      'Commit the verified change before recording acceptance'
    )
    await reviewProof({ events, report })
    assert.deepEqual(
      snapshot(),
      candidate,
      'Candidate changed during acceptance'
    )
    finish({ events, report })

    console.log(
      JSON.stringify({
        inventory: report.inventory,
        requirements: report.requirements.length,
        files: report.files.length,
        cases: report.cases.length,
        digest: digest(report)
      })
    )
  } catch (error) {
    console.error(error.cause ?? error.message)
    process.exitCode = 1
  }
}
