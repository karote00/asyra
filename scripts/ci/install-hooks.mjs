import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

// Git starts pre-push in the checkout being pushed. Never run another
// worktree's verifier or read its receipts.
const dispatcher = `#!/bin/sh
if [ ! -s AGENTS.md ] || [ ! -x scripts/git-hooks/pre-push ]; then
  echo 'Missing delivery rules or hook. Synchronize this worktree with the target before pushing.' >&2
  exit 1
fi
exec scripts/git-hooks/pre-push "$@"
`

function inspectOverrides() {
  const result = spawnSync(
    'git',
    ['config', '--show-scope', '--get-all', 'core.hooksPath'],
    { encoding: 'utf8' }
  )

  if (result.status === 1 && !result.stdout && !result.stderr) {
    return false
  }

  if (
    result.status !== 0 ||
    result.stdout !== 'worktree\tscripts/git-hooks\n'
  ) {
    throw new Error(
      'Preserve custom hook paths. Chain scripts/git-hooks/pre-push explicitly.'
    )
  }

  return true
}

function installSharedHook(directory) {
  fs.mkdirSync(directory, { recursive: true })
  if (!fs.lstatSync(directory).isDirectory()) {
    throw new Error('Refusing to install through a hook directory symlink')
  }

  const file = path.join(directory, 'pre-push')
  const existing = fs.lstatSync(file, { throwIfNoEntry: false })

  if (!existing) {
    fs.writeFileSync(file, dispatcher, { flag: 'wx', mode: 0o755 })
  } else if (
    !existing.isFile() ||
    fs.readFileSync(file, 'utf8') !== dispatcher
  ) {
    throw new Error(
      'Preserve the existing pre-push hook. Chain scripts/git-hooks/pre-push explicitly.'
    )
  }

  fs.accessSync(file, fs.constants.X_OK)

  return file
}

if (
  git('rev-parse', '--show-prefix') !== '' ||
  git('rev-parse', '--is-inside-work-tree') !== 'true'
) {
  throw new Error('Install hooks from the repository root')
}

const migrate = inspectOverrides()
const common = git('rev-parse', '--path-format=absolute', '--git-common-dir')

fs.accessSync('scripts/git-hooks/pre-push', fs.constants.X_OK)
fs.accessSync('AGENTS.md', fs.constants.R_OK)
const installed = installSharedHook(path.join(common, 'hooks'))

if (migrate) {
  git(
    'config',
    '--worktree',
    '--unset',
    'core.hooksPath',
    '^scripts/git-hooks$'
  )
}

if (
  git('rev-parse', '--path-format=absolute', '--git-path', 'hooks/pre-push') !==
  installed
) {
  throw new Error('Git did not select the shared pre-push hook')
}

console.log('Verified shared pre-push hook for this clone')
