import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import { prepareGuidance } from '../release-guidance.mjs'
import { createGuidanceFixture } from './fixtures/release-guidance.mjs'

test('Framework guidance verifies a squash without changing the published comparison source', (t) => {
  const f = createGuidanceFixture(t)
  const { git, root } = f
  const published = f.sourceSha

  fs.writeFileSync(
    path.join(root, 'packages/core/after-publication.js'),
    'export {}\n'
  )
  git('add', '.')
  git('commit', '-qm', 'Finish branch after publication')
  const head = git('rev-parse', 'HEAD')

  git('checkout', '-q', '--detach', f.baselineSha)
  git('merge', '--squash', head)
  git('commit', '-qm', 'Squash the release branch')
  const merged = git('rev-parse', 'HEAD')

  git('update-ref', 'refs/remotes/origin/main', merged)
  let pull = {
    number: 18,
    merged_at: '2026-01-01',
    base: { ref: 'main' },
    head: { sha: head },
    merge_commit_sha: merged
  }
  let lookups = 0
  const inputs = {
    root,
    owner: 'framework',
    sourceSha: merged,
    deliveries: f.deliveries.map((delivery) => ({
      ...delivery,
      baseline: { ...delivery.baseline, sourceSha: published }
    })),

    runCommand(command, args, options) {
      if (command === 'gh') {
        assert.ok(
          args.some((arg) => arg.includes('/commits/' + published + '/pulls'))
        )
        lookups++

        return JSON.stringify([[pull]])
      }

      return execFileSync(command, args, {
        ...options,
        encoding: 'utf8',
        stdio: 'pipe'
      })
    }
  }
  const report = prepareGuidance(inputs)

  assert.equal(lookups, 1)
  const core = report.deliveries.find(
    (delivery) => delivery.id === '@asyra/core'
  )

  assert.equal(core.baseline.sourceSha, published)
  assert.ok(core.changes.includes('packages/core/after-publication.js'))
  assert.deepEqual(core.squashMerge, {
    pullRequest: 18,
    headSha: head,
    mergeSha: merged,
    tree: git('rev-parse', head + '^{tree}')
  })
  const cli = prepareGuidance({ ...inputs, owner: 'create-app/asyra-design' })

  assert.deepEqual(cli.deliveries[0].squashMerge, core.squashMerge)
  assert.equal(cli.deliveries[0].baseline.sourceSha, published)
  assert.throws(() => prepareGuidance({ ...inputs, owner: 'cloudflare' }))
  const valid = pull

  for (const override of [
    { merged_at: null },
    { base: { ref: 'other' } },
    { head: { sha: published } },
    { head: { sha: f.baselineSha } },
    { merge_commit_sha: head }
  ]) {
    pull = { ...valid, ...override }
    assert.throws(() => prepareGuidance(inputs))
  }

  pull = valid
  git('update-ref', 'refs/remotes/origin/main', f.baselineSha)
  assert.throws(() => prepareGuidance(inputs))
})
