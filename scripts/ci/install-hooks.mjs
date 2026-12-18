import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { checkWorktree, checkoutId } from './worktree-isolation.mjs'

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

// Initial checkout runs against an unreviewed branch. Execute only the
// verifier installed with these hooks, never a script from that branch.
const initialCheckout = `#!/bin/sh
[ -f .git ] && [ "$3" = 1 ] || exit 0
case "$1" in *[!0]*|'') exit 0 ;; esac
exec node "$(dirname "$0")/worktree-guard/ci/worktree-isolation.mjs" --initial-checkout
`

const beforeCommit = `#!/bin/sh
[ -f .git ] || exit 0
exec node "$(dirname "$0")/worktree-guard/ci/worktree-isolation.mjs" --commit
`

function installSharedHooks(directory) {
  const sources = ['workspace-catalog.mjs', 'ci/worktree-isolation.mjs']
  const hooks = [
    ...sources.map((file) => [
      'worktree-guard/' + file,
      fs.readFileSync(path.join(import.meta.dirname, '..', file), 'utf8'),
      0o644
    ]),
    ['pre-push', dispatcher, 0o755],
    ['pre-commit', beforeCommit, 0o755],
    ['post-checkout', initialCheckout, 0o755]
  ]

  for (const sub of ['', 'worktree-guard', 'worktree-guard/ci']) {
    const folder = path.join(directory, sub)
    const stat = fs.lstatSync(folder, { throwIfNoEntry: false })

    if (stat && !stat.isDirectory()) {
      throw new Error('Refusing to install through a hook directory symlink')
    }
  }

  // Check the entire set before installing anything. Never silently replace
  // custom hooks or take an implementation from another checkout.
  const missing = []

  for (const [name, source, mode] of hooks) {
    const file = path.join(directory, name)
    const existing = fs.lstatSync(file, { throwIfNoEntry: false })

    if (!existing) {
      missing.push({ file, source, mode })
    } else if (!existing.isFile() || fs.readFileSync(file, 'utf8') !== source) {
      throw new Error('Preserve the existing Git hook or helper - ' + name)
    } else {
      fs.accessSync(
        file,
        mode === 0o755 ? fs.constants.X_OK : fs.constants.R_OK
      )
    }
  }

  // Snapshot only the checkouts already in use when the guard is first
  // installed. Never add exemptions during subsequent installations.
  const record = path.join(directory, 'worktree-guard/existing-worktrees.json')
  const previous = fs.lstatSync(record, { throwIfNoEntry: false })

  if (!previous) {
    if (fs.existsSync(path.join(directory, 'pre-commit'))) {
      throw new Error('Missing original checkout identities')
    }

    const current = checkoutId('.')
    const existing = git('worktree', 'list', '--porcelain', '-z')
      .split('\0')
      .filter((item) => item.startsWith('worktree '))
      .map((item) => checkoutId(item.slice('worktree '.length)))
      .filter((id) => id && id !== current)

    missing.unshift({
      file: record,
      source: JSON.stringify(existing),
      mode: 0o600
    })
  } else if (
    !previous.isFile() ||
    !Array.isArray(JSON.parse(fs.readFileSync(record, 'utf8')))
  ) {
    throw new Error('Invalid existing checkout identities')
  }

  for (const { file, source, mode } of missing) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, source, { flag: 'wx', mode })
  }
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
if (git('rev-parse', '--absolute-git-dir') !== common) {
  checkWorktree()
}

const directory = path.join(common, 'hooks')

installSharedHooks(directory)

if (migrate) {
  git(
    'config',
    '--worktree',
    '--unset',
    'core.hooksPath',
    '^scripts/git-hooks$'
  )
}

for (const hook of ['pre-push', 'post-checkout', 'pre-commit']) {
  if (
    git(
      'rev-parse',
      '--path-format=absolute',
      '--git-path',
      'hooks/' + hook
    ) !== path.join(directory, hook)
  ) {
    throw new Error('Git did not select the shared ' + hook + ' hook')
  }
}

console.log(
  'Verified shared pre-push hook and worktree isolation for this clone'
)
