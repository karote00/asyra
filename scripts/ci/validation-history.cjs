/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')

const positive = (value) => /^[1-9][0-9]*$/.test(String(value))

const sha = (value) => /^[a-f0-9]{40}$/.test(value)

function findRun({ repository, commit, push }, lookup) {
  if (!sha(commit) || !/^[-\w.]+\/[-\w.]+$/.test(repository)) {
    return
  }

  let head = commit
  let number

  if (push) {
    const pulls = lookup('commits/' + commit + '/pulls')
    const merged = pulls.filter(
      (pr) =>
        pr.merged_at &&
        pr.merge_commit_sha === commit &&
        pr.base.ref === 'main' &&
        pr.base.repo.full_name === repository
    )

    if (merged.length !== 1 || !sha(merged[0].head.sha)) {
      return
    }

    head = merged[0].head.sha
    number = merged[0].number
  }

  const event = push ? 'pull_request' : 'push'
  const { workflow_runs: runs } = lookup(
    'actions/workflows/main.yml/runs?event=' +
      event +
      '&head_sha=' +
      head +
      '&per_page=100'
  )
  const match = runs.find(
    (run) =>
      run.event === event &&
      run.head_sha === head &&
      run.repository.full_name === repository &&
      run.conclusion === 'success' &&
      (push
        ? !run.pull_requests.length ||
          run.pull_requests.some((pr) => pr.number === number)
        : run.head_branch === 'main')
  )

  if (!match || !positive(match.id) || !positive(match.run_attempt)) {
    return
  }

  return { run: String(match.id), attempt: String(match.run_attempt), head }
}

// The comparison has no authority to supply missing test observations.
function previousRecord(env = process.env) {
  const { PRIOR_RUN: run, PRIOR_ATTEMPT: attempt, PRIOR_HEAD: head } = env

  if (!positive(run) || !positive(attempt) || !sha(head)) {
    return null
  }

  try {
    const file = 'tmp/ci-results/prior/workflow-result.json'
    const stat = fs.lstatSync(file)

    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) {
      return null
    }

    const { identity, status, validation } = JSON.parse(
      fs.readFileSync(file, 'utf8')
    )

    if (
      status !== 'passed' ||
      identity.repository !== env.GITHUB_REPOSITORY ||
      identity.run !== run ||
      identity.head !== head ||
      identity.attempt !== attempt ||
      validation.run !== run ||
      validation.outcome !== 'passed' ||
      !sha(validation.base) ||
      !sha(validation.tree) ||
      !validation.selection ||
      !validation.environment ||
      !Array.isArray(validation.failures)
    ) {
      return null
    }

    return validation
  } catch {
    return null
  }
}

if (require.main === module) {
  const repository = process.env.GITHUB_REPOSITORY

  try {
    const match = findRun(
      {
        repository,
        commit: process.env.GITHUB_SHA,
        push: process.env.GITHUB_EVENT_NAME === 'push'
      },
      (route) =>
        JSON.parse(
          execFileSync('gh', ['api', 'repos/' + repository + '/' + route], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 15000,
            maxBuffer: 4 * 1024 * 1024
          })
        )
    )

    if (match) {
      fs.appendFileSync(
        process.env.GITHUB_OUTPUT,
        'run=' +
          match.run +
          '\nattempt=' +
          match.attempt +
          '\nhead=' +
          match.head +
          '\n'
      )
    }
  } catch {
    console.log(
      'Previous validation is unavailable. Current checks remain required.'
    )
  }
}

module.exports = { findRun, previousRecord }
