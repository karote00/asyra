/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { browserSource } = require('../ci/source-test-policy.cjs')
const { checkDeadlines } = require('../ci/test-source-checks.cjs')
const root = path.resolve(__dirname, '../..')
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  }
)
  .split('\0')
  .filter(
    (file) =>
      file && !browserSource(file) && fs.existsSync(path.join(root, file))
  )

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

test('repository functional cases and hooks have no machine-dependent deadlines', () => {
  checkDeadlines(files)
})

test('Vitest entries disable case and hook defaults independently of server guards', () => {
  const missing = []
  // Archived configurations are immutable. Their delivery harness supplies
  // both limits when running the original consumer commands.
  const archived = JSON.parse(
    read(
      'fixtures/app-update-text-cross-version/evidence/original-evidence-sha256.json'
    )
  )
  const { fixtureCommands } = require('../ci/operations/fixture-commands.mjs')

  for (const file of files) {
    if (/(?:^|\/)package\.json$/.test(file) && file !== 'package.json') {
      const manifest = JSON.parse(read(file))

      if (
        Object.values(manifest.scripts ?? {}).some((cmd) =>
          /\bvitest run\b/.test(cmd)
        ) &&
        !files.includes(path.posix.join(path.dirname(file), 'vitest.config.ts'))
      ) {
        missing.push(file)
      }
    }

    if (/\bvitest(?:\.\w+)?\.config\.[cm]?[jt]s$/.test(file)) {
      const text = read(file)

      if (Object.hasOwn(archived, file)) {
        const digest = require('node:crypto')
          .createHash('sha256')
          .update(text)
          .digest('hex')

        assert.equal(digest, archived[file], file)
        const owner = path.posix.dirname(file)
        const key = owner.split('app-update-text-').at(-1)
        const steps = fixtureCommands({
          key,
          manifest: JSON.parse(read(owner + '/package.json')),
          files
        })
        const runners = steps.filter((step) => step.args.includes('vitest'))

        assert.equal(runners.length, 1)
        for (const flag of ['--testTimeout=0', '--hookTimeout=0']) {
          assert.equal(runners[0].args.filter((arg) => arg === flag).length, 1)
        }

        continue
      }

      for (const key of ['testTimeout', 'hookTimeout']) {
        if (!new RegExp(key + '\\s*:\\s*0\\b').test(text)) {
          missing.push(file + ' - ' + key)
        }
      }
    }
  }

  assert.deepEqual(missing, [])
})
