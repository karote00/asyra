import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
const repositoryRoot = path.resolve(import.meta.dirname, '../..')

test('repository ignores private environment files without hiding examples', () => {
  for (const privateEnvironmentPath of [
    '.env',
    '.env.local',
    'packages/core/.env',
    'apps/asyra-framework-site/.env.production'
  ]) {
    const result = spawnSync(
      'git',
      ['check-ignore', '--no-index', '--quiet', privateEnvironmentPath],
      {
        cwd: repositoryRoot,
        encoding: 'utf8'
      }
    )

    assert.equal(
      result.status,
      0,
      `${privateEnvironmentPath} must be ignored by the repository root`
    )
  }

  for (const exampleEnvironmentPath of [
    '.env.example',
    'packages/core/.env.example'
  ]) {
    const result = spawnSync(
      'git',
      ['check-ignore', '--no-index', '--quiet', exampleEnvironmentPath],
      {
        cwd: repositoryRoot,
        encoding: 'utf8'
      }
    )

    assert.equal(
      result.status,
      1,
      `${exampleEnvironmentPath} must remain available as documentation`
    )
  }
})
