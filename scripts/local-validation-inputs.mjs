import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const fingerprint = (value) => createHash('sha256').update(value).digest('hex')

export function readGit(repositoryRoot, args) {
  try {
    return execFileSync('git', args, {
      cwd: repositoryRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32 * 1024 * 1024
    })
  } catch {
    throw new Error(`Git input could not be resolved: ${args[0]}`)
  }
}

function fileFingerprint(repositoryRoot, relativePath) {
  const absolutePath = path.resolve(repositoryRoot, relativePath)

  if (!absolutePath.startsWith(`${repositoryRoot}${path.sep}`)) {
    throw new Error('Git input escapes the repository')
  }

  let stat

  try {
    stat = fs.lstatSync(absolutePath)
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }

    return { path: relativePath, kind: 'missing' }
  }

  const mode = stat.mode & 0o777

  if (stat.isSymbolicLink()) {
    return {
      path: relativePath,
      kind: 'symlink',
      mode,
      digest: fingerprint(fs.readlinkSync(absolutePath))
    }
  }

  if (!stat.isFile()) {
    throw new Error(`Unsupported local input kind: ${relativePath}`)
  }

  return {
    path: relativePath,
    kind: 'file',
    mode,
    digest: fingerprint(fs.readFileSync(absolutePath))
  }
}

export function collectLocalInputs({
  repositoryRoot = process.cwd(),
  base
} = {}) {
  repositoryRoot = path.resolve(repositoryRoot)

  const git = (...args) => readGit(repositoryRoot, args)

  const headRevision = git('rev-parse', '--verify', 'HEAD^{commit}').trim()
  const baseRevision = base
    ? git(
        'rev-parse',
        '--verify',
        '--end-of-options',
        `${base}^{commit}`
      ).trim()
    : git('merge-base', headRevision, 'refs/remotes/origin/main').trim()
  const sources = [
    git(
      'diff',
      '--name-only',
      '-z',
      '--no-renames',
      baseRevision,
      headRevision,
      '--'
    ),
    git('diff', '--cached', '--name-only', '-z', '--no-renames', '--'),
    git('diff', '--name-only', '-z', '--no-renames', '--'),
    git('ls-files', '--others', '--exclude-standard', '-z')
  ]
  const changedPaths = [
    ...new Set(sources.flatMap((source) => source.split('\0').filter(Boolean)))
  ].sort()
  const files = changedPaths.map((name) =>
    fileFingerprint(repositoryRoot, name)
  )
  // Index contents can change while the working files and path set stay equal.
  const indexDigest = fingerprint(git('ls-files', '--stage', '-z'))
  const inputs = {
    clean: sources.slice(1).every((s) => !s),
    baseRevision,
    headRevision,
    indexDigest,
    changedPaths,
    files
  }

  return { ...inputs, identity: fingerprint(JSON.stringify(inputs)) }
}
