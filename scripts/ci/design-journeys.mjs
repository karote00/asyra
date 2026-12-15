import fs from 'node:fs'
import path from 'node:path'
import { testCadence } from '../ci-cadence.mjs'

export const design = 'apps/asyra-design'
const schedule = testCadence.browser[design]

// Keep selectors independent from any external reporting or authoring tools.
export function readJourneys(entries) {
  const ids = new Set()
  const rows = []

  const text = (value) => typeof value === 'string' && value.trim().length > 0

  const filePath = (value) =>
    text(value) &&
    !value.startsWith('/') &&
    !value.split('/').some((part) => ['', '.', '..'].includes(part))

  for (const [testFile, cases] of Object.entries(entries)) {
    if (
      !filePath(testFile) ||
      !testFile.startsWith(design + '/e2e/') ||
      !testFile.endsWith('.spec.ts') ||
      !Array.isArray(cases) ||
      !cases.length
    ) {
      throw new Error('Invalid Design browser file - ' + testFile)
    }

    for (const row of cases) {
      if (
        ![row?.id, row?.testName, row?.projectName].every(text) ||
        ids.has(row.id) ||
        !Array.isArray(row.implementationPaths) ||
        !row.implementationPaths.length ||
        !row.implementationPaths.every(filePath)
      ) {
        throw new Error('Invalid or duplicate Design journey - ' + testFile)
      }

      ids.add(row.id)
      rows.push({ ...row, testFile })
    }
  }

  if (!rows.length) {
    throw new Error('Empty Design browser inventory')
  }

  return rows
}

// Index the existing selectors once per change. A direct file selection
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

    const file = path.join(root, 'scripts/ci/design-journeys.json')

    if (!fs.existsSync(file)) {
      issue(file, 'Missing Design browser contracts')

      return
    }

    const entries = JSON.parse(fs.readFileSync(file, 'utf8'))

    for (const item of readJourneys(entries)) {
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

  function include(file, proof, input, focus) {
    const owner = design

    const hits = byId.has(focus)
      ? [byId.get(focus)]
      : bySource.get(focus)?.filter((c) => c.testFile === proof)
    const eligible = hits?.filter(
      (c) => !schedule.manualTitles[file]?.includes(c.testName)
    )

    if (schedule.manual.includes(file) || (hits?.length && !eligible.length)) {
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

  function scheduledFiles(manual = schedule.manual) {
    designIndex()
    const files = [
      ...new Set(
        [...byId.values()].map((item) => item.testFile.slice(design.length + 1))
      )
    ]
      .filter((file) => !manual.includes(file))
      .sort()

    if (!files.length) {
      issue(design, 'Empty Design functional inventory')
    }

    return files
  }

  return { byFile, byId, designIndex, include, selection, scheduledFiles }
}
