import { isDeepStrictEqual } from 'node:util'

export function requirePushTip(updates, branch, head) {
  const parts = updates.trim().split(/\s+/)
  const [source, oid, destination, previous] = parts

  if (
    parts.length !== 4 ||
    ![branch, 'HEAD'].includes(source) ||
    oid !== head ||
    !/^refs\/heads\/.+/.test(branch) ||
    destination !== branch ||
    branch === 'refs/heads/main' ||
    !/^[a-f0-9]{40}$/.test(previous)
  ) {
    throw new Error(
      'Expected a single push of the verified branch to its matching remote branch'
    )
  }
}

export function confirmDelivery({ snapshot, verify, review }) {
  const before = snapshot()

  if (
    !before.clean ||
    before.branch === 'refs/heads/main' ||
    !before.branch.startsWith('refs/heads/')
  ) {
    throw new Error('Delivery requires a clean feature branch')
  }

  verify(before)
  review(before)
  if (!isDeepStrictEqual(snapshot(), before)) {
    throw new Error('Candidate changed during verification')
  }

  return before
}
