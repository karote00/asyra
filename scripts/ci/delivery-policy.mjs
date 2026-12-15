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

// A changed public source must match the digest consumed by the site before
// publishing. Only invoke the registered test when the plan selected it.
export function deliveryContracts({ executionPlan, publicSources }) {
  const inputs = new Set([
    ...publicSources,
    'docs/public/generated/source-map.json',
    'docs/public/content-manifest.json'
  ])

  if (!executionPlan.changedPaths.some((file) => inputs.has(file))) {
    return []
  }

  const test = 'scripts/docs/__tests__/public-source-map.test.mjs'

  if (!executionPlan.checks.repositoryScripts.tests?.includes(test)) {
    throw new Error('Missing public source map validation')
  }

  return [test]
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
