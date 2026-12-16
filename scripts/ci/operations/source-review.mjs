import assert from 'node:assert/strict'
import { posix as path } from 'node:path'
import { createHash } from 'node:crypto'
import { frozenConfig, reviewedSource } from './timing.mjs'
import { fixtureCommands } from './fixture-commands.mjs'

export function reviewSources({ files, forbidden, links, read }) {
  const names = new Set(files)

  let hashes

  for (const file of files) {
    if (forbidden(file)) {
      continue
    }

    const frozen = frozenConfig.exec(file)
    const configBytes = frozen && read(file)

    if (reviewedSource(file)) {
      links(file)
    }

    if (
      file.endsWith('/package.json') &&
      Object.values(JSON.parse(read(file)).scripts ?? {}).some((cmd) =>
        /\bvitest run\b/.test(cmd)
      )
    ) {
      const config = path.join(path.dirname(file), 'vitest.config.ts')

      assert.ok(
        names.has(config) && !forbidden(config),
        'Missing Vitest defaults - ' + file
      )
    }

    if (!frozen) {
      continue
    }

    hashes ??= JSON.parse(
      read(
        'fixtures/app-update-text-cross-version/evidence/original-evidence-sha256.json'
      )
    )

    assert.equal(
      createHash('sha256').update(configBytes).digest('hex'),
      hashes[file],
      file
    )
    const steps = fixtureCommands({
      key: frozen[1],
      manifest: JSON.parse(read(path.dirname(file) + '/package.json')),
      files
    })
    const runners = steps.filter((step) => step.args.includes('vitest'))

    assert.equal(runners.length, 1)
    for (const flag of ['--testTimeout=0', '--hookTimeout=0']) {
      assert.equal(runners[0].args.filter((arg) => arg === flag).length, 1)
    }
  }
}
