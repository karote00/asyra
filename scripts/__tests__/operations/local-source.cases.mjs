import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { withLocalSourceDirectory } from '../../ci/local-source.mjs'
import { testFolder } from './worker-fixture.mjs'

test('local source tools can report the exact directory of a nested npm project', async (t) => {
  const root = path.join(testFolder(t), 'source')
  const directory = await withLocalSourceDirectory(root, async (parent) => {
    const cwd = path.join(parent, 'task', 'tmp', 'tool')

    fs.mkdirSync(cwd, { recursive: true })
    fs.writeFileSync(path.join(cwd, 'package.json'), '{"private":true}')
    const prefix = execFileSync('npm', ['prefix'], {
      cwd,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: parent, npm_config_offline: 'true' }
    })

    assert.equal(prefix.trim(), cwd)

    return parent
  })

  assert.equal(path.dirname(directory), root)
  assert.equal(fs.existsSync(directory), false)
})

test('overlapping local source runs keep private directories and clean up only their own work', async (t) => {
  const root = testFolder(t)
  const failure = new Error('worker failed')
  let failed
  const completed = await withLocalSourceDirectory(root, async (first) => {
    const marker = path.join(first, 'active')

    fs.writeFileSync(marker, 'owned')
    await assert.rejects(
      withLocalSourceDirectory(root, async (second) => {
        failed = second
        assert.notEqual(first, second)
        for (const folder of [first, second]) {
          assert.equal(path.dirname(folder), root)
          assert.equal(fs.statSync(folder).mode & 0o777, 0o700)
        }

        assert.deepEqual(fs.readdirSync(second), [])
        fs.writeFileSync(path.join(second, 'partial'), 'unverified')
        throw failure
      }),
      (error) => error === failure
    )
    assert.equal(fs.existsSync(failed), false)
    assert.equal(fs.readFileSync(marker, 'utf8'), 'owned')

    return first
  })

  assert.equal(fs.existsSync(completed), false)
})
