/* eslint-disable @typescript-eslint/no-require-imports -- Runs before Yarn or any project module is installed. */
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const { TextDecoder } = require('node:util')
const path = require('node:path')
const { digestSelection } = require('./validation-parity.cjs')

const installer = new Set([
  'yarn.lock',
  '.yarnrc.yml',
  '.npmrc',
  '.yarnrc',
  '.node-version',
  '.nvmrc',
  '.github/workflows/main.yml',
  'scripts/ci/installation-inputs.cjs',
  'scripts/ci/installed-tools.cjs',
  'scripts/ci/workspace-installation.cjs'
])

// Ordinary commands do not affect the linked tree. A local build hook or a
// path dependency can read arbitrary source, so do not publish or restore it.
function manifestInputs(manifest) {
  const { scripts } = manifest
  const ignored = new Set([
    'scripts',
    'description',
    'keywords',
    'author',
    'contributors',
    'homepage',
    'repository',
    'bugs',
    'license',
    'readme'
  ])
  const fields = Object.fromEntries(
    Object.entries(manifest).filter(([key]) => !ignored.has(key))
  )

  if (
    ['preinstall', 'install', 'postinstall'].some((k) => scripts?.[k]) ||
    /(?:file|link|portal|exec):/.test(JSON.stringify(fields))
  ) {
    return
  }

  return fields
}

// Run once in the clean scope checkout. Git supplies modes and object IDs
// for non-manifest inputs. Workspace paths come from Yarn's root registration.
function installationKey(
  tree = execFileSync('git', ['ls-tree', '-rz', '--full-tree', 'HEAD'], {
    maxBuffer: 64 * 1024 * 1024
  }),
  read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
) {
  const entries = new TextDecoder('utf-8', { fatal: true })
    .decode(tree)
    .split('\0')

  if (entries.pop() !== '' || !entries.length) {
    throw new Error('Incomplete installation tree')
  }

  const root = read('package.json')
  const patterns = root.workspaces?.packages ?? root.workspaces

  if (
    !Array.isArray(patterns) ||
    patterns.some((p) => !/^[\w./-]+(?:\/\*)?$/.test(p))
  ) {
    return ''
  }

  const records = []
  let rootFound = false

  for (const row of entries) {
    const tab = row.indexOf('\t')

    if (tab < 0) {
      throw new Error('Invalid installation input')
    }

    const file = row.slice(tab + 1)
    const regular = /^100(?:644|755) blob /.test(row)

    if (
      file === 'package.json' ||
      (file.endsWith('/package.json') &&
        patterns.some((pattern) =>
          path.matchesGlob(path.posix.dirname(file), pattern)
        ))
    ) {
      if (!regular) {
        return ''
      }

      const manifest = file === 'package.json' ? root : read(file)

      if (file === 'package.json') {
        rootFound = true
      } else if (manifest.workspaces) {
        return ''
      }

      const fields = manifestInputs(manifest)

      if (!fields) {
        return ''
      }

      records.push([file, row.slice(0, 6), fields])
    } else if (
      file.endsWith('/binding.gyp') ||
      file === 'binding.gyp' ||
      file.startsWith('.yarn/plugins/')
    ) {
      return ''
    } else if (
      !regular ||
      installer.has(file) ||
      file.startsWith('.yarn/') ||
      file.endsWith('/.yarnrc.yml')
    ) {
      records.push(row)
    }
  }

  return rootFound ? digestSelection(records) : ''
}

module.exports = { installationKey }
