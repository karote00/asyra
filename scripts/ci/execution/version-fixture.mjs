import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { gitFixture } from './fixture-git.mjs'

export function versionFixture(root) {
  const initialize = gitFixture({ init: 1 })
  let folder

  return (probe, request) => {
    const { file, method, args, cwd } = request

    assert.equal(method, 'execFileSync')
    assert.match(
      path.relative(process.cwd(), cwd),
      /^tmp\/changeset-version-\w{6}$/
    )
    assert.equal(fs.realpathSync(cwd), cwd)
    if (probe === 'version-init') {
      assert.equal(folder, undefined)
      assert.deepEqual(args, ['init', '-q'])
      const {
        event: { pid, status },
        stdout,
        stderr
      } = initialize(request)

      assert.equal(status, 0)
      folder = cwd

      return { event: { pid, status, probe }, stdout, stderr }
    }

    assert.equal(probe, 'version-apply')
    assert.equal(cwd, folder)
    assert.equal(file, process.execPath)
    const local = path.resolve('node_modules')

    assert.equal(fs.realpathSync(local), root)
    const entry = path.join(local, '@changesets/cli/bin.js')

    assert.deepEqual(args, [entry, 'version'])
    assert.equal(
      fs.realpathSync(entry),
      path.join(root, '@changesets/cli/bin.js')
    )
    const config = path.join(cwd, '.changeset/config.json')

    assert.equal(fs.realpathSync(config), config)
    const policy = JSON.parse(fs.readFileSync(config))

    assert.equal(policy.commit, false)
    assert.equal(policy.changelog, false)
    const result = spawnSync(
      process.execPath,
      [
        '--permission',
        '--allow-fs-read=' + local,
        '--allow-fs-read=' + root,
        '--allow-fs-read=' + cwd,
        '--allow-fs-write=' + cwd,
        ...args
      ],
      {
        cwd,
        env: { TZ: 'UTC', LANG: 'C', CI: 'true', HOME: cwd },
        encoding: 'utf8',
        timeout: 30000
      }
    )

    if (result.error) {
      throw result.error
    }

    const { pid, status, stdout, stderr } = result

    assert.equal(status, 0, stderr.slice(0, 460))

    return { stdout, stderr, event: { pid, status, probe } }
  }
}
