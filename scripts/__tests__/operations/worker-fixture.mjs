import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { snapshotReader } from '../../ci/execution/materialize.mjs'
import { blobId } from '../../ci/planning/trees.mjs'
import { candidatePath } from './plan-inventory.mjs'

const git = (args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })

export function testFolder(t) {
  const common = git([
    'rev-parse',
    '--path-format=absolute',
    '--git-common-dir'
  ]).trim()
  const parent = path.join(path.dirname(common), 'tmp', 'ci-routing-worker')

  fs.mkdirSync(parent, { recursive: true })
  const folder = fs.mkdtempSync(path.join(parent, 'run-'))

  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))

  return folder
}

export function workingSource() {
  const files = git([
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '-z'
  ])
    .split('\0')
    .filter((file) => file && candidatePath(file) && fs.existsSync(file))
    .sort()
  const contents = new Map()
  const entries = Object.create(null)

  function load(file) {
    if (!contents.has(file)) {
      const data = fs.readFileSync(file)

      contents.set(file, data)
      entries[file] = {
        mode: fs.statSync(file).mode & 0o111 ? '100755' : '100644',
        oid: blobId(data),
        size: data.length
      }
    }

    return contents.get(file)
  }

  const source = snapshotReader(entries, load)

  return {
    files,

    read: (file) => load(file).toString('utf8'),

    select(op) {
      for (const file of [...op.inputs, ...op.presence]) {
        if (!op.folders?.includes(file)) {
          load(file)
        }
      }

      return source
    }
  }
}
