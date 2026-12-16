import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, URL } from 'node:url'
import { fixtureCommands } from '../ci/operations/fixture-commands.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))

const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' })

const main = path.dirname(
  git('rev-parse', '--path-format=absolute', '--git-common-dir').trim()
)
const parent = path.join(main, 'tmp/app-update-fixture-validation')

function snapshot(dir, files) {
  return files.map((file) => [
    file,
    createHash('sha256')
      .update(fs.readFileSync(path.join(dir, file)))
      .digest('hex')
  ])
}

function execute(t, run, step) {
  const { name, command, args, dest, source } = step
  const log = path.join(run, name + '.log')

  if (dest) {
    fs.mkdirSync(path.join(run, dest), { recursive: true })
  }

  const fd = fs.openSync(log, 'w')
  let result

  try {
    result = spawnSync(command, args, {
      cwd: source ? root : run,
      env: {
        ...process.env,
        YARN_GLOBAL_FOLDER: path.join(run, 'yarn-global'),
        TMPDIR: path.join(run, 'tmp')
      },
      stdio: ['ignore', fd, fd],
      timeout: 180000
    })
  } finally {
    fs.closeSync(fd)
  }

  if (result.status !== 0) {
    assert.fail(
      [
        name,
        result.error?.message ?? result.signal ?? 'failed',
        log,
        fs.readFileSync(log, 'utf8').slice(-2200)
      ].join('\n')
    )
  }

  t.diagnostic([name, 'passed', log].join(' - '))
}

for (const key of ['consumer', 'subsequent', 'cross-version']) {
  test('reproduces retained App update evidence - ' + key, (t) => {
    const dir = 'fixtures/app-update-text-' + key
    const files = git('ls-files', '-z', dir).split('\0').filter(Boolean)
    const manifest = JSON.parse(
      fs.readFileSync(path.join(root, dir, 'package.json'), 'utf8')
    )
    const steps = fixtureCommands({ key, manifest, files })
    const archive = steps.find((step) => step.name === 'restore').args[1]
    const inputs = [...new Set([...files, archive])]
    const original = snapshot(root, inputs)

    fs.mkdirSync(parent, { recursive: true })
    const run = fs.mkdtempSync(path.join(parent, key + '-'))

    try {
      fs.mkdirSync(path.join(run, 'tmp'))
      for (const file of inputs) {
        const target = path.join(run, file)

        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.copyFileSync(path.join(root, file), target)
      }

      for (const step of steps) {
        execute(t, run, step)
      }

      assert.deepEqual(snapshot(run, inputs), original)
    } finally {
      for (const name of ['fixtures', 'tmp', 'yarn-global']) {
        fs.rmSync(path.join(run, name), { recursive: true, force: true })
      }

      assert.deepEqual(snapshot(root, inputs), original)
    }
  })
}
