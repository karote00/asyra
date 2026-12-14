import {
  browserParts,
  casesIn,
  verifyManifest,
  verifyShard,
  verifyShards
} from './browser-reports.mjs'
import { selectedBrowserFiles } from '../playwright-selection.ts'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath, URL } from 'node:url'

const app = fileURLToPath(new URL('../', import.meta.url))

function run(plan, identity, shard, directory) {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
  const files = selectedBrowserFiles(plan.files)
  const total = plan.shards.length

  const runPart = (index, args) => {
    const output = path.join(app, 'test-results', 'part-' + index)
    const file = path.join(output, 'report.json')

    fs.rmSync(file, { force: true })
    execFileSync(
      process.execPath,
      [
        cli,
        'test',
        '--config',
        'playwright.ci.config.ts',
        '--fully-parallel',
        '--workers=1',
        '--output',
        output,
        ...args
      ],
      {
        cwd: app,
        stdio: 'inherit',
        env: {
          ...process.env,
          BIM_BROWSER_FILES: JSON.stringify(files),
          PLAYWRIGHT_JSON_OUTPUT_FILE: file
        }
      }
    )

    return JSON.parse(fs.readFileSync(file, 'utf8'))
  }

  const manifest = casesIn(runPart(0, ['--list']), false)

  verifyManifest(plan, manifest)
  const parts = []

  for (const part of browserParts(manifest, total, shard)) {
    const report = runPart(parts.length + 1, [
      part.fullModel ? '--grep' : '--grep-invert',
      '@full-model',
      '--shard',
      part.index + '/' + part.total,
      ...(part.fullModel ? ['--global-timeout', String(30 * 60 * 1000)] : [])
    ])

    parts.push({
      part,
      report: { suites: report.suites, errors: report.errors }
    })
  }

  const result = { identity, manifest, shard, parts }

  verifyShard(plan, identity, manifest, result)
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(
    path.join(directory, 'shard-' + shard + '.json'),
    JSON.stringify(result)
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [action, file, output] = process.argv.slice(2)
  const directory = path.resolve(output)
  const evidence = JSON.parse(fs.readFileSync(file, 'utf8'))
  const identity = evidence.identity
  const digest = createHash('sha256')
    .update(JSON.stringify(evidence.relationshipMap))
    .digest('hex')

  assert.equal(digest, evidence.relationshipMapDigest)
  assert.equal(digest, process.env.CI_RELATIONSHIP_MAP_DIGEST)
  assert.equal(identity.integration, process.env.GITHUB_SHA)
  assert.equal(identity.repository, process.env.GITHUB_REPOSITORY)
  assert.equal(identity.run, process.env.GITHUB_RUN_ID)
  assert.equal(identity.attempt, process.env.GITHUB_RUN_ATTEMPT)
  const key = JSON.stringify({ identity, digest })
  const plan = evidence.relationshipMap.executionPlan.checks.e2e.bimBrowser

  if (action === 'run') {
    run(plan, key, Number(process.env.BIM_SHARD), directory)
  } else {
    assert.equal(action, 'verify')
    const results = fs
      .readdirSync(directory)
      .map((name) =>
        JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'))
      )
    const count = verifyShards(plan, key, results)

    console.log(
      'BIM browser cases passed - ' +
        count +
        ' across ' +
        results.length +
        ' shards'
    )
  }
}
