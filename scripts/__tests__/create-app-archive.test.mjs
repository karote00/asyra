import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  makeTempDirectory,
  createFakePackageManagers
} from './create-app-fixture.mjs'

const repositoryRoot = path.resolve(import.meta.dirname, '../..')

test('packed create-asyra-app restores the packable gitignore asset', () => {
  const testDirectory = makeTempDirectory('starter-cli-packed-')
  const packDirectory = path.join(testDirectory, 'pack')
  const extractDirectory = path.join(testDirectory, 'extract')
  const generateDirectory = path.join(testDirectory, 'generated')
  const { fakeBinDirectory } = createFakePackageManagers(testDirectory)

  try {
    fs.mkdirSync(packDirectory)
    fs.mkdirSync(extractDirectory)
    fs.mkdirSync(generateDirectory)

    const packResult = spawnSync(
      'npm',
      [
        'pack',
        '--ignore-scripts',
        path.join(repositoryRoot, 'create-app/starter-app'),
        '--json',
        '--pack-destination',
        packDirectory
      ],
      {
        cwd: testDirectory,
        encoding: 'utf8'
      }
    )

    assert.equal(packResult.status, 0, packResult.stderr)
    const [packRecord] = JSON.parse(packResult.stdout)

    assert.ok(
      packRecord.files.some((file) => file.path === 'template/gitignore')
    )
    assert.ok(
      packRecord.files.some((file) => file.path === 'template/AGENTS.md')
    )
    assert.ok(
      packRecord.files.some(
        (file) => file.path === 'template/docs/PRIORITY_AGENT_PROMPT.md'
      )
    )
    assert.equal(
      packRecord.files.some((file) => file.path === 'template/.gitignore'),
      false
    )

    const tarballPath = path.join(packDirectory, packRecord.filename)
    const tarResult = spawnSync(
      'tar',
      ['-xzf', tarballPath, '-C', extractDirectory],
      {
        encoding: 'utf8'
      }
    )

    assert.equal(tarResult.status, 0, tarResult.stderr)

    const packedCliPath = path.join(extractDirectory, 'package/bin/index.js')
    const result = spawnSync(
      process.execPath,
      [packedCliPath, 'packed-starter', '--package-manager=yarn'],
      {
        cwd: generateDirectory,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${fakeBinDirectory}${path.delimiter}${process.env.PATH ?? ''}`
        }
      }
    )

    assert.equal(result.status, 0, result.stderr)

    const generatedProject = path.join(generateDirectory, 'packed-starter')

    const delivered = fs.readFileSync(
      path.join(generatedProject, '.gitignore'),
      'utf8'
    )

    assert.equal(
      delivered,
      fs.readFileSync(
        path.join(repositoryRoot, 'create-app/starter-app/template/gitignore'),
        'utf8'
      )
    )
    const rules = new Set(delivered.split(/\r?\n/))

    for (const required of [
      'node_modules',
      'dist',
      'coverage',
      '.env.local',
      '.env.test.local',
      '.env.production.local'
    ]) {
      assert.ok(rules.has(required), required)
    }

    assert.equal(fs.existsSync(path.join(generatedProject, 'gitignore')), false)
  } finally {
    fs.rmSync(testDirectory, { recursive: true, force: true })
  }
})
