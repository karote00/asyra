import assert from 'node:assert/strict'
import { symlinkSync, renameSync, readlinkSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import path from 'node:path'
import process from 'node:process'

// The restricted runner prepares relative links in its private scratch
// directory. A direct local run owns its entire temporary fixture.
export function linkFixture(target, destination) {
  const relative = path.relative(path.dirname(destination), target)
  const supplied = process.permission
    ? process.env.TEST_LINK_DIRECTORY
    : undefined

  if (supplied) {
    assert.equal(
      path.dirname(supplied),
      fileURLToPath(new URL('../../.artifacts/consumer-tests', import.meta.url))
    )
    assert.match(path.basename(supplied), /^links-[a-zA-Z0-9]+$/)
    const input = path.join(supplied, path.basename(target))

    assert.equal(readlinkSync(input), relative)
    renameSync(input, destination)
  } else {
    symlinkSync(relative, destination)
  }

  assert.equal(readlinkSync(destination), relative)
}
