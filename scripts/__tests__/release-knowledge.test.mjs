import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { URL, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { openReleaseRegistry } from '../../fixtures/canvas/release/local-registry.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const run = promisify(execFile)

test('Knowledge publishes only the planned content and verifies a clean registry install', async (t) => {
  const temporary = path.join(root, 'tmp')

  fs.mkdirSync(temporary, { recursive: true })
  const repo = fs.mkdtempSync(path.join(temporary, 'knowledge-release-test-'))

  t.after(() => fs.rmSync(repo, { recursive: true, force: true }))
  const registry = await openReleaseRegistry()

  t.after(registry.close)
  for (const file of [
    'package.json',
    'domain-knowledge',
    'scripts/__tests__/domain-knowledge.test.mjs'
  ]) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
    fs.cpSync(path.join(root, file), path.join(repo, file), { recursive: true })
  }

  fs.writeFileSync(path.join(repo, '.gitignore'), 'tmp/\n.npmrc\n')
  fs.writeFileSync(
    path.join(repo, '.npmrc'),
    '//' + new URL(registry.url).host + '/:_authToken=local-test\n'
  )

  const git = (...args) =>
    execFileSync('git', args, { cwd: repo, stdio: 'pipe' })

  git('init', '--quiet')
  git('add', '.')
  git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '-qm',
    'Create knowledge fixture'
  )
  const module = pathToFileURL(
    path.join(root, 'scripts/release-knowledge.mjs')
  ).href

  const release = (...args) =>
    run(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        'import { releaseKnowledge } from ' +
          JSON.stringify(module) +
          '; await releaseKnowledge(process.cwd(),process.argv.slice(1))',
        '--',
        ...args,
        '--registry',
        registry.url
      ],
      {
        cwd: repo,
        env: {
          ...process.env,
          npm_config_userconfig: path.join(repo, '.npmrc'),
          npm_config_update_notifier: 'false'
        }
      }
    )

  await assert.rejects(release('--plan', '--publish'), /Choose exactly one/)
  await release('--plan')
  assert.deepEqual(registry.writes, [])
  await assert.rejects(release('--verify'), /not visible/)
  await release('--publish')
  const name = '@asyra/domain-knowledge'

  assert.deepEqual(registry.writes, [name])
  assert.ok(registry.downloads.includes(name))
  await release('--publish')
  await release('--verify')
  const published = registry.packages.get(name)
  const integrity = published.manifest.dist.integrity

  published.manifest.dist.integrity = 'sha512-wrong'
  await assert.rejects(release('--publish'), /different bytes/)
  published.manifest.dist.integrity = integrity
  const [archive] = fs.globSync('tmp/knowledge-releases/*/*/*.tgz', {
    cwd: repo
  })

  fs.appendFileSync(path.join(repo, archive), 'tampered')
  await assert.rejects(release('--publish'), /artifact changed/)
  fs.appendFileSync(path.join(repo, 'domain-knowledge/colors.md'), 'dirty')
  await assert.rejects(release('--publish'), /clean source commit/)
  assert.deepEqual(registry.writes, [name])
})
