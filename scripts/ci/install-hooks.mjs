import fs from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()

const hooks = 'scripts/git-hooks'

const value = (name) => {
  const result = spawnSync('git', ['config', '--get', name], {
    encoding: 'utf8'
  })

  if (result.status === 1) {
    return undefined
  }

  if (result.status !== 0) {
    throw new Error('Cannot inspect Git configuration')
  }

  return result.stdout.trim()
}

if (git('rev-parse', '--show-prefix') !== '') {
  throw new Error('Install hooks from the repository root')
}

if (value('extensions.worktreeConfig') !== 'true') {
  throw new Error(
    'Enable Git worktree configuration before installing per-worktree hooks'
  )
}

const current = value('core.hooksPath')
const existing = git('rev-parse', '--git-path', 'hooks')

if (
  current !== hooks &&
  (current !== undefined ||
    (fs.existsSync(existing) &&
      fs.readdirSync(existing).some((file) => !file.endsWith('.sample'))))
) {
  throw new Error(
    'Preserve the existing hooks. Chain scripts/git-hooks/pre-push explicitly.'
  )
}

fs.accessSync(hooks + '/pre-push', fs.constants.X_OK)
git('config', '--worktree', 'core.hooksPath', hooks)
if (value('core.hooksPath') !== hooks) {
  throw new Error('Git hook installation failed')
}

console.log('Enabled pre-push for this worktree')
