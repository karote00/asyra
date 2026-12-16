import { run } from 'node:test'
import { checkout, verifyCutover } from './cutover.mjs'
import { filesForGates, evidenceFiles } from './gates.mjs'
import { checkResults } from './results.mjs'
import { digest } from '../planning/identity.mjs'

// Local acceptance is a separate owner. It must never be imported into a PR
// worker. Check the unfiltered tree before starting any expensive proof.
export async function acceptRouting() {
  const tree = checkout()
  const plan = filesForGates(evidenceFiles(tree.files), tree.read)
  const inventory = verifyCutover(tree)
  const files = [...plan.keys()]
  const controller = new globalThis.AbortController()
  let cases

  try {
    cases = await checkResults(
      plan,
      run({ files, concurrency: 1, signal: controller.signal })
    )
  } catch (error) {
    controller.abort()
    throw error
  }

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

if (import.meta.main) {
  try {
    if (process.argv.length !== 2) {
      throw new Error(
        'Routing acceptance requires the complete local proof set'
      )
    }

    const report = await acceptRouting()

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
