import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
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
  /^fixtures\/app-update-text-(consumer|subsequent|cross-version)\/evidence\//.test(
    file
  ) && retained[file] === createHash('sha256').update(bytes).digest('hex')

export function checkHomePaths(
  files,
  read = (file) => fs.readFileSync(path.join(root, file))
) {
  return files.filter((file) => {
    const bytes = read(file)

    if (bytes.subarray(0, 8000).includes(0)) {
      return false
    }

    return (
      /\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+/.test(
        bytes.toString()
      ) && !isRetainedEvidence(file, bytes)
    )
  })
}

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

export function trackedFiles(...paths) {
  return execFileSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      '--',
      ...paths
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  )
    .split('\0')
    .filter((file) => file && !browserSource(file))
}

export function repositoryTextViolations(
  files,
  read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
) {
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

export function authoredInputs() {
  const scope =
    process.env.CI_SOURCE_CHECK_EVIDENCE ?? process.env.CI_SCOPE_EVIDENCE_FILE

  if (scope === undefined) {
    return null
  }

  const evidence = JSON.parse(fs.readFileSync(scope, 'utf8'))
  const digest = createHash('sha256')
    .update(JSON.stringify(evidence.relationshipMap))
    .digest('hex')

  if (digest !== process.env.CI_RELATIONSHIP_MAP_DIGEST) {
    throw new Error('Invalid shared input digest')
  }

  const { naming } = evidence.relationshipMap.executionPlan.checks

  if (process.env.CI_NAMING_DELTA !== undefined) {
    const action = evidence.checkHistory?.impact?.checks?.naming

    if (
      action?.kind !== 'incremental' ||
      !selection.validFiles(action.files) ||
      process.env.CI_NAMING_DELTA !== JSON.stringify(action.files)
    ) {
      throw new Error('Unverified naming delta')
    }

    return presentFiles(action.files, root)
  }

  if (naming.mode === 'full') {
    return null
  }

  if (naming.mode !== 'files') {
    throw new Error('Unselected authored checks')
  }

  return presentFiles(naming.inputs, root)
}
