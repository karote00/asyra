const positive = (value) => /^[1-9][0-9]*$/.test(String(value))

const sha = (value) => /^[a-f0-9]{40}$/.test(value)

function findRun({ repository, commit }, lookup) {
  if (!sha(commit) || !/^[-\w.]+\/[-\w.]+$/.test(repository)) {
    throw new Error('Invalid main source')
  }

  const pulls = lookup('commits/' + commit + '/pulls')
  const merged = pulls.filter(
    (pr) =>
      pr.merged_at &&
      pr.merge_commit_sha === commit &&
      pr.base.ref === 'main' &&
      pr.base.repo.full_name === repository
  )

  if (
    merged.length !== 1 ||
    !sha(merged[0].head.sha) ||
    !positive(merged[0].number)
  ) {
    return
  }

  const head = merged[0].head.sha
  const number = merged[0].number
  const { workflow_runs: runs } = lookup(
    'actions/workflows/main.yml/runs?event=pull_request&head_sha=' +
      head +
      '&per_page=100'
  )
  const match = runs.find(
    (run) =>
      run.event === 'pull_request' &&
      run.head_sha === head &&
      run.repository.full_name === repository &&
      run.conclusion === 'success' &&
      (!run.pull_requests.length ||
        run.pull_requests.some((pr) => pr.number === number))
  )

  if (!match || !positive(match.id) || !positive(match.run_attempt)) {
    return
  }

  return {
    run: String(match.id),
    attempt: String(match.run_attempt),
    head,
    number
  }
}

module.exports = { findRun }
