import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const app = path.resolve(import.meta.dirname, '..')
export const root = path.resolve(app, '../..')

export function evidenceDirectory(name) {
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: root,
    encoding: 'utf8'
  }).trim()
  const base = path.join(
    path.dirname(path.resolve(root, common)),
    'tmp/bim-implementation'
  )

  fs.mkdirSync(base, { recursive: true })

  return fs.mkdtempSync(path.join(base, name + '-'))
}

export function fingerprint(paths) {
  const hash = createHash('sha256')

  for (const file of [...new Set(paths)].sort()) {
    const bytes = fs.readFileSync(path.resolve(root, file))

    hash
      .update(
        JSON.stringify([
          path.relative(root, path.resolve(root, file)),
          bytes.length
        ])
      )
      .update(bytes)
  }

  return hash.digest('hex')
}

export function appFiles() {
  return fs
    .readdirSync(path.join(app, 'src'), { recursive: true })
    .filter(
      (file) =>
        /\.(?:[cm]?[jt]sx?|css)$/.test(file) && !file.includes('__tests__/')
    )
    .map((name) => path.join(app, 'src', name))
}

export const specificationFiles = [
  'docs/ai/apps/asyra-bim/specs/modeling.md',
  'docs/ai/apps/asyra-bim/specs/semantic-creation.md'
]
