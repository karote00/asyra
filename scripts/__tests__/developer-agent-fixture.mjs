import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  bundleInputPaths,
  pluginDirectory as PLUGIN,
  skillDirectory as SKILL
} from '../developer-agent-bundle.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const RECORD = `${PLUGIN}/${SKILL}/bundle.json`
const scratch = path.join(ROOT, 'tmp/developer-agent-tests')

fs.mkdirSync(scratch, { recursive: true })

const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8')

const write = (root, file, bytes) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
  fs.writeFileSync(path.join(root, file), bytes)
}

const saveJson = (root, file, value) =>
  write(root, file, JSON.stringify(value, null, 2) + '\n')

function fixture() {
  const root = fs.mkdtempSync(path.join(scratch, 'case-'))

  fs.cpSync(path.join(ROOT, PLUGIN), path.join(root, PLUGIN), {
    recursive: true
  })
  const plugin = path.join(root, PLUGIN)

  for (const entry of fs.readdirSync(plugin, {
    recursive: true,
    withFileTypes: true
  })) {
    assert.ok(entry.isFile() || entry.isDirectory())
    if (entry.isFile()) {
      fs.chmodSync(path.join(entry.parentPath, entry.name), 0o600)
    }
  }

  for (const file of [
    ...bundleInputPaths(ROOT),
    '.agents/plugins/marketplace.json',
    '.claude-plugin/marketplace.json'
  ]) {
    write(root, file, read(ROOT, file))
  }

  return root
}

function changeVersion(root, version) {
  const file = `${PLUGIN}/bundle.config.json`
  const value = JSON.parse(read(root, file))

  value.identity.version = version
  saveJson(root, file, value)
}

export {
  ROOT,
  PLUGIN,
  SKILL,
  RECORD,
  scratch,
  read,
  write,
  saveJson,
  fixture,
  changeVersion
}

export function linkFixture(target, destination, type) {
  assert.ok(
    [target, destination].every((file) =>
      path.resolve(file).startsWith(scratch + '/')
    )
  )
  const relative = path.relative(path.dirname(destination), target)
  const supplied = process.permission && process.env.TEST_LINK_DIRECTORY

  if (supplied) {
    assert.equal(path.dirname(supplied), path.dirname(scratch))
    assert.match(path.basename(supplied), /^links-[a-zA-Z0-9]+$/)
    const levels = relative.split('/').length - 1
    const input = path.join(
      supplied,
      'level/'.repeat(Math.max(0, levels - 1)),
      path.basename(target)
    )

    assert.equal(fs.readlinkSync(input), relative)
    fs.renameSync(input, destination)
  } else {
    fs.symlinkSync(relative, destination, type)
  }

  assert.equal(fs.readlinkSync(destination), relative)
}
