import assert from 'node:assert/strict'

// Preserve the registry commit for the diff, even if it predates the PR head.
export function verifyReleaseAncestry({
  root,
  owner,
  previous,
  target,
  git,
  runCommand
}) {
  try {
    git(['merge-base', '--is-ancestor', previous, target])

    return undefined
  } catch (error) {
    const npmRelease =
      owner === 'framework' || /^create-app\/[a-z0-9-]+$/.test(owner)

    if (!npmRelease || error.status !== 1) {
      throw error
    }
  }

  const pages = JSON.parse(
    runCommand(
      'gh',
      [
        'api',
        '--paginate',
        '--slurp',
        `repos/{owner}/{repo}/commits/${previous}/pulls?per_page=100`
      ],
      { cwd: root }
    )
  )
  const merged = pages
    .flat()
    .filter((pull) => pull.merged_at && pull.base.ref === 'main')

  assert.equal(
    merged.length,
    1,
    `Expected one merged main pull request for published source ${previous}`
  )

  const [
    {
      number: pullRequest,
      head: { sha: headSha },
      merge_commit_sha: mergeSha
    }
  ] = merged

  assert.match(headSha, /^[0-9a-f]{40}$/)
  assert.match(mergeSha, /^[0-9a-f]{40}$/)
  git(['merge-base', '--is-ancestor', previous, headSha])
  git(['merge-base', '--is-ancestor', mergeSha, 'refs/remotes/origin/main'])
  git(['merge-base', '--is-ancestor', mergeSha, target])
  const tree = git(['rev-parse', headSha + '^{tree}']).trim()

  assert.equal(
    git(['rev-parse', mergeSha + '^{tree}']).trim(),
    tree,
    'Squash merge changed the release branch tree'
  )

  return { pullRequest, headSha, mergeSha, tree }
}
