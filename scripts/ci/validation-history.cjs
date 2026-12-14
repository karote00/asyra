const positive = (value) => /^[1-9][0-9]*$/.test(String(value))

const sha = (value) => /^[a-f0-9]{40}$/.test(value)

// Never search past a failure or pending rerun for an older green attempt.
function latestSuccess(runs, { before, number }, repository) {
  const latest = runs
    .filter(
      (r) =>
        r.event === 'pull_request' &&
        r.head_sha === before &&
        r.repository?.full_name === repository &&
        (!r.pull_requests?.length ||
          r.pull_requests.some((p) => p.number === number))
    )
    .sort(
      (a, b) =>
        Date.parse(b.updated_at) - Date.parse(a.updated_at) ||
        b.id - a.id ||
        b.run_attempt - a.run_attempt
    )[0]

  if (
    latest?.status === 'completed' &&
    latest.conclusion === 'success' &&
    Number.isSafeInteger(latest.id) &&
    latest.id > 0 &&
    Number.isSafeInteger(latest.run_attempt) &&
    latest.run_attempt > 0 &&
    latest.pull_requests?.some((p) => p.number === number)
  ) {
    return latest
  }
}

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
  const { workflow_runs: runs, total_count: count } = lookup(
    'actions/workflows/main.yml/runs?event=pull_request&head_sha=' +
      head +
      '&per_page=100'
  )

  if (count !== undefined && count !== runs.length) {
    return
  }

  const match = latestSuccess(runs, { before: head, number }, repository)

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

module.exports = { findRun, latestSuccess }
