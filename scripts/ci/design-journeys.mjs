import fs from 'node:fs'
import path from 'node:path'
import { cadencePolicy } from '../ci-cadence.mjs'

export const design = 'apps/asyra-design'

// Index the existing contracts once per change. A direct file selection
// takes precedence over a subset from implementation paths in either order.
export function designJourneySelection(root, issue, decisions) {
  const byFile = new Map()
  const byId = new Map()
  const bySource = new Map()
  const journeys = new Map()
  const wholeFiles = new Set()

  function designIndex() {
    if (byFile.size) {
      return
    }

    const file = path.join(
      root,
      design,
      'playwright-functional-flow-contracts.json'
    )

    if (!fs.existsSync(file)) {
      issue(file, 'Missing Design browser contracts')

      return
    }

    const flows = JSON.parse(fs.readFileSync(file, 'utf8')).flows

    for (const { cases } of flows) {
      for (const item of cases) {
        if (byId.has(item.id)) {
          issue(item.id, 'Duplicate Design journey')
        }

        byId.set(item.id, item)
        for (const key of [item.testFile, ...item.implementationPaths]) {
          const entries = byFile.get(key) ?? new Set()

          entries.add(item.testFile.slice(design.length + 1))
          byFile.set(key, entries)
          if (key !== item.testFile) {
            const rows = bySource.get(key) ?? []

            rows.push(item)
            bySource.set(key, rows)
          }
        }
      }
    }
  }

  function include(file, proof, input, focus) {
    const owner = design

    const hits = byId.has(focus)
      ? [byId.get(focus)]
      : bySource.get(focus)?.filter((c) => c.testFile === proof)
    const eligible = hits?.filter(
      (c) => !cadencePolicy.designExplicitTitles[file]?.includes(c.testName)
    )

    if (
      cadencePolicy.designExplicitFiles.includes(file) ||
      (hits?.length && !eligible.length)
    ) {
      decisions.push({
        owner,
        input,
        reason: 'explicit-environment',
        files: [proof]
      })

      return false
    }

    if (!hits?.length || file === 'e2e/delete-element.spec.ts') {
      wholeFiles.add(file)
    } else {
      for (const { id, testName, projectName } of eligible) {
        journeys.set(id, {
          id,
          file,
          title: testName,
          project: projectName
        })
      }
    }

    return true
  }

  const selection = () =>
    [...journeys.values()]
      .filter((c) => !wholeFiles.has(c.file))
      .sort((a, b) => a.id.localeCompare(b.id))

  return { byFile, byId, designIndex, include, selection }
}
