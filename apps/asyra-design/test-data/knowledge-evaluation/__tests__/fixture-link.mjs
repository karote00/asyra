import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

// Move a pre-created link in restricted tests. Its target remains within
// this test's scratch fixture but outside the evidence being checked.
export function escapeLink(relative, destination) {
  const supplied = process.permission && process.env.TEST_LINK_DIRECTORY

  if (supplied) {
    assert.equal(path.dirname(supplied), path.resolve('tmp'))
    fs.renameSync(path.join(supplied, path.basename(relative)), destination)
  } else {
    fs.symlinkSync(relative, destination)
  }

  assert.equal(fs.readlinkSync(destination), relative)
}
