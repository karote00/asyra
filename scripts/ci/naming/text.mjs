import { createHash } from 'node:crypto'
import path from 'node:path'

export const isRetainedEvidence = (file, bytes, retained) =>
  /^fixtures\/app-update-text-(consumer|subsequent|cross-version)\/evidence\//.test(
    file
  ) && retained[file] === createHash('sha256').update(bytes).digest('hex')

export function checkHomePaths(files, read, retained) {
  return files.filter((file) => {
    const bytes = read(file)

    if (bytes.subarray(0, 8000).includes(0)) {
      return false
    }

    return (
      /\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+/.test(
        bytes.toString()
      ) && !isRetainedEvidence(file, bytes, retained)
    )
  })
}

export function repositoryTextViolations(files, read) {
  const invalid = []

  for (const file of files) {
    const code =
      /^(?:scripts|packages)\/.*\.(?:cjs|mjs|js|tsx?)$/.test(file) &&
      !file.endsWith('debug-global-boundary.test.mjs')
    const copy =
      /^readme(?:\.[^.]+)?$/i.test(path.basename(file)) ||
      file.startsWith('docs/public/')

    if (!code && !copy) {
      continue
    }

    const text = read(file)

    if (
      (code && /__[A-Z][A-Za-z0-9_]*__/.test(text)) ||
      (copy && text.includes(String.fromCodePoint(0x2014)))
    ) {
      invalid.push(file)
    }
  }

  return invalid
}
