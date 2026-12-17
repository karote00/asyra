import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  makeTempDirectory,
  createFakePackageManagers
} from './create-app-fixture.mjs'

const repositoryRoot = path.resolve(import.meta.dirname, '../..')

export function checkEditor(t, source, manifest, environment, template) {
  const cwd = makeTempDirectory('editor-cli-')

  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  const { fakeBinDirectory, readLog } = createFakePackageManagers(cwd)

  assert.equal(
    source,
    fs.readFileSync(
      path.join(repositoryRoot, 'scripts/create-editor-app.mjs'),
      'utf8'
    )
  )
  // Exercise the distributed command with a minimal real template.
  // The release contract owns complete template synchronization.
  const root = path.join(cwd, 'subject')
  const bin = path.join(root, 'bin/index.js')
  const { title } = JSON.parse(manifest).editor

  fs.mkdirSync(path.join(root, 'bin'), { recursive: true })
  fs.mkdirSync(path.join(root, 'template'))
  fs.writeFileSync(bin, source)
  fs.writeFileSync(path.join(root, 'package.json'), manifest)
  fs.writeFileSync(path.join(root, 'template/.env.example'), environment)
  fs.writeFileSync(path.join(root, 'template/package.json'), template)
  const result = spawnSync(
    process.execPath,
    [bin, 'example', '--package-manager=yarn'],
    {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: fakeBinDirectory + path.delimiter + process.env.PATH
      }
    }
  )

  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(
    readLog().map(({ args }) => args),
    [['install', '--no-immutable']]
  )
  assert.ok(result.stdout.includes(title + ' project is ready!'), result.stdout)
}
