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

// One project, one worker and one attempt per case. A discovery entry is
// only an expected identity. Only a matching execution supplies a verdict.
export function casesIn(report, executed = true) {
  assert.deepEqual(report.errors, [])
  const cases = []

  function visit(suite) {
    for (const spec of suite.specs ?? []) {
      assert.ok(spec.id && spec.file && spec.tests.length === 1)
      const [test] = spec.tests

      if (executed) {
        assert.equal(spec.ok, true, spec.title)
        assert.equal(test.expectedStatus, 'passed', spec.title)
        assert.equal(test.status, 'expected', spec.title)
        assert.deepEqual(
          test.results.map((result) => result.status),
          ['passed'],
          spec.title
        )
      }

      cases.push({ id: spec.id, file: spec.file })
    }

    for (const child of suite.suites ?? []) {
      visit(child)
    }
  }

  visit(report)
  assert.ok(cases.length, 'Empty browser report')
  assert.equal(
    new Set(cases.map((item) => item.id)).size,
    cases.length,
    'Duplicate browser case'
  )

  return cases
}

// Distribute short Playwright batches round-robin. Each batch keeps the
// existing five-minute guard, even when several slow tests share one file.
function partCount(count, total) {
  return Math.max(total, Math.ceil(count / 3))
}

export function shardParts(count, total, shard) {
  assert.ok(
    Number.isInteger(shard) && shard >= 1 && shard <= total && total <= count
  )
  const indices = []

  for (let i = shard; i <= partCount(count, total); i += total) {
    indices.push(i)
  }

  return indices
}

function verifyManifest(plan, manifest) {
  const files = plan.files.map((name) =>
    name.replace(/^apps\/asyra-bim\/e2e\//, '')
  )

  assert.deepEqual(
    [...new Set(manifest.map((item) => item.file))].sort(),
    files.sort()
  )
  assert.equal(new Set(manifest.map((item) => item.id)).size, manifest.length)
}

function verifyShard(plan, identity, manifest, result) {
  assert.equal(result.identity, identity, 'Wrong BIM source or run')
  assert.deepEqual(
    result.manifest,
    manifest,
    'Inconsistent discovery across workers'
  )
  const total = plan.shards.length

  assert.deepEqual(
    result.parts.map((p) => p.index),
    shardParts(manifest.length, total, result.shard)
  )

  return result.parts.flatMap((part) => casesIn(part.report))
}

export function verifyShards(plan, identity, results) {
  assert.ok(plan.shards.length && identity)
  assert.deepEqual(
    results.map((r) => r.shard).sort((a, b) => a - b),
    plan.shards
  )
  const { manifest } = results[0]

  verifyManifest(plan, manifest)
  // Playwright owns the order of nested groups and the partition boundaries.
  // Match actual case identities across the entire run, including multiplicity.
  const cases = results.flatMap((result) =>
    verifyShard(plan, identity, manifest, result)
  )

  const byId = (a, b) => a.id.localeCompare(b.id)

  assert.deepEqual(
    cases.sort(byId),
    [...manifest].sort(byId),
    'Missing, extra or repeated BIM cases'
  )

  return manifest.length
}

function run(plan, identity, shard, directory) {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
  const files = plan.files.map((file) => file.replace(/^apps\/asyra-bim\//, ''))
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

  for (const index of shardParts(manifest.length, total, shard)) {
    const report = runPart(index, [
      '--shard',
      index + '/' + partCount(manifest.length, total)
    ])

    parts.push({
      index,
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
