import * as rules from './naming/text.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { browserSource } from './source-test-policy.cjs'
import selection from './ci-script-selection.cjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const retained = JSON.parse(
  fs.readFileSync(
    new URL(
      '../__tests__/fixtures/retained-app-update-evidence.json',
      import.meta.url
    ),
    'utf8'
  )
)

export const isRetainedEvidence = (file, bytes) =>
  rules.isRetainedEvidence(file, bytes, retained)

export const checkHomePaths = (
  files,
  read = (file) => fs.readFileSync(path.join(root, file))
) => rules.checkHomePaths(files, read, retained)

export const repositoryTextViolations = (
  files,
  read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
) => rules.repositoryTextViolations(files, read)

export function presentFiles(files, repositoryRoot) {
  if (!selection.validFiles(files)) {
    throw new Error('Invalid shared file selection')
  }

  const base = fs.realpathSync(repositoryRoot)

  return files.filter((file) => {
    if (browserSource(file)) {
      return false
    }

    const target = path.join(base, file)
    const stat = fs.lstatSync(target, { throwIfNoEntry: false })

    if (!stat) {
      return false
    }

    if (!stat.isFile() || fs.realpathSync(target) !== target) {
      throw new Error('Expected a literal repository file: ' + file)
    }

    return true
  })
}
