import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { proofStore } from './proofs.mjs'

export const evidence = proofStore(
  path.resolve('tmp/local-validation/acceptance')
)

function git(...args) {
  return execFileSync('git', ['--no-replace-objects', ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  })
}

export function snapshot() {
  const branch = git('symbolic-ref', 'HEAD').trim()
  const ref = 'refs/remotes/origin/' + branch.slice('refs/heads/'.length)
  const previous = git('for-each-ref', '--format=%(refname) %(objectname)', ref)
    .split('\n')
    .find((line) => line.startsWith(ref + ' '))
    ?.split(' ')[1]
  const head = git('rev-parse', 'HEAD').trim()
  const target = git('rev-parse', 'refs/remotes/origin/main').trim()

  return {
    branch,
    head,
    target,
    previous: previous || '0'.repeat(40),
    clean: !git('status', '--porcelain', '--untracked-files=all'),
    node: process.version,
    platform: process.platform,
    arch: process.arch
  }
}

export function changedFiles({ head, target }) {
  const base = git('merge-base', head, target).trim()

  return git('diff', '--name-only', '--no-renames', '-z', base, head, '--')
    .split('\0')
    .filter(Boolean)
}
