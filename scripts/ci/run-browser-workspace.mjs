import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { browserScope, verifyBrowserWork } from './browser-work.mjs'
import { prepareLocalBuilds } from './local-workspace-builds.mjs'
import { discoverBrowserCases } from './discover-browser-cases.mjs'
import { verifyBrowserCases } from './browser-evidence.mjs'

if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
  throw new Error('Browser jobs cannot run on pull requests')
}

export async function executeBrowser(workspace, task, selection, e2eContext) {
  const repositoryRoot = process.cwd()
  const { name } = workspace

  if (task === 'test:e2e:consumer' && selection.mode === 'full') {
    execFileSync('yarn', ['workspace', name, task], {
      cwd: repositoryRoot,
      stdio: 'inherit'
    })

    return { mode: 'full', inputs: selection.inputs }
  }

  if (task === 'test:e2e:ci') {
    const resultDirectory = process.env.WORKSPACE_CHECK_RESULTS_DIRECTORY

    fs.mkdirSync(resultDirectory, { recursive: true })
    const reportPath = path.join(
      resultDirectory,
      `${e2eContext.artifactId}.playwright.json`
    )
    const expected = discoverBrowserCases(workspace.directory, selection.inputs)
    let reportReadSuccessfully = false

    try {
      execFileSync('yarn', ['workspace', name, task, ...selection.inputs], {
        cwd: repositoryRoot,
        stdio: 'inherit',
        env: {
          ...process.env,
          PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath
        }
      })
      const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))

      const observations = playwrightObservations(report)

      const evidence = verifyBrowserCases(
        workspace.directory,
        selection.inputs,
        expected,
        report
      )

      reportReadSuccessfully = true
      const digest = crypto
        .createHash('sha256')
        .update(JSON.stringify(report))
        .digest('hex')

      return {
        mode: selection.mode,
        inputs: selection.inputs,
        ...evidence,
        reportDigest: digest,
        testCount: observations.testCount,
        passedCount: observations.passedCount,
        failedCount: observations.failedCount
      }
    } finally {
      if (reportReadSuccessfully) {
        fs.rmSync(reportPath, { force: true })
      } else {
        console.error(`Preserving failed Playwright report: ${reportPath}`)
      }
    }
  }

  throw new Error('Unrecognized browser command')
}

function playwrightObservations(report) {
  let testCount = 0
  let passedCount = 0
  let failedCount = 0

  const visit = (suites) => {
    for (const suite of suites ?? []) {
      for (const spec of suite.specs ?? []) {
        for (const test of spec.tests ?? []) {
          for (const result of test.results ?? []) {
            if (result.status === 'passed') {
              testCount++
              passedCount++
            } else if (['failed', 'timedOut'].includes(result.status)) {
              testCount++
              failedCount++
            }
          }
        }
      }

      visit(suite.suites)
    }
  }

  visit(report?.suites)
  if (report?.errors?.length) {
    failedCount += report.errors.length
  }

  return { testCount, passedCount, failedCount }
}

if (import.meta.main) {
  const { scope, entry, owners, directory, builds, stamp, file, work } =
    browserScope(process.env)

  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  prepareLocalBuilds(scope, entry, owners, process.cwd(), directory)
  const report = { version: 1, name: entry.name, scope: stamp, work, builds }

  if (work.kind === 'playwright') {
    report.observation = await executeBrowser(
      entry,
      entry.e2eTask,
      entry.e2eSelection,
      entry
    )
  } else if (work.kind === 'consumer') {
    await executeBrowser(entry, entry.testTask, entry.testSelection, entry)
  }

  verifyBrowserWork(entry, report, stamp, builds)
  fs.writeFileSync(file, JSON.stringify(report), { flag: 'wx', mode: 0o600 })
}
