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
    const base = fileURLToPath(new URL('../../.artifacts/', import.meta.url))
    const scratch = path.dirname(supplied)

    assert.ok(
      ['consumer-tests', 'server-tests'].some(
        (name) => scratch === path.join(base, name)
      )
    )
    assert.ok(path.resolve(destination).startsWith(scratch + '/'))
    assert.ok(path.resolve(target).startsWith(scratch + '/'))
    assert.match(path.basename(supplied), /^links-[a-zA-Z0-9]+$/)
    const input = path.join(supplied, path.basename(target))

    assert.equal(readlinkSync(input), relative)
    renameSync(input, destination)
  } else {
    symlinkSync(relative, destination)
  }

  assert.equal(readlinkSync(destination), relative)
}
