import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  deploymentGitHub,
  deploymentRun,
  releaseArtifacts
} from './cloudflare-release-run.mjs'

const branch = 'heads/deployment-records'

function commitRecords(api, files, runId, attempt) {
  const refs = api('git/matching-refs/' + branch).flat()
  const current = refs.find((entry) => entry.ref === 'refs/' + branch)
  const parent = current?.object.sha
  const base = parent && api('git/commits/' + parent)[0].tree.sha

  // The initial commit has no parents. Future writes preserve the entire tree
  // and can only fast-forward the records branch.
  const tree = api('git/trees', 'POST', {
    ...(parent && { base_tree: base }),
    tree: files
  })

  if (tree.sha === base) {
    return
  }

  const commit = api('git/commits', 'POST', {
    message: `Record Cloudflare deployment run ${runId} attempt ${attempt}`,
    tree: tree.sha,
    parents: parent ? [parent] : []
  })
  const updated = parent
    ? api('git/refs/' + branch, 'PATCH', { sha: commit.sha, force: false })
    : api('git/refs', 'POST', { ref: 'refs/' + branch, sha: commit.sha })

  assert.equal(updated.ref, 'refs/' + branch)
  assert.equal(updated.object.sha, commit.sha)
}

export function archiveDeployment({
  api,
  download,
  runId,
  attempt,
  repository
}) {
  assert.ok(Number.isSafeInteger(attempt) && attempt > 0)
  const delivery = deploymentRun({ api, runId, repository })

  assert.equal(delivery.run.repository.id, 893098287)
  assert.ok(delivery.run.run_attempt >= attempt)
  const files = []

  for (const id of delivery.owners) {
    const pair = releaseArtifacts(delivery, id, download, { attempt })

    if (!pair) {
      continue
    }

    files.push({
      path: `${id}/${delivery.sourceSha}/${runId}/${attempt}.json`,
      mode: '100644',
      type: 'blob',
      content: JSON.stringify(pair, null, 2) + '\n'
    })
  }

  if (files.length) {
    commitRecords(api, files, runId, attempt)
  }

  return files.length
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const repository = process.env.GITHUB_REPOSITORY

  assert.equal(process.env.GITHUB_REPOSITORY_ID, '893098287')
  assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_run')
  assert.equal(process.env.GITHUB_REF, 'refs/heads/main')
  const github = deploymentGitHub({
    root: path.resolve(import.meta.dirname, '..'),
    repository,
    runId: process.env.DEPLOYMENT_RUN_ID
  })
  const count = archiveDeployment({
    ...github,
    attempt: Number(process.env.DEPLOYMENT_ATTEMPT)
  })

  console.log(
    `Archived ${count} Cloudflare deployment records for run ${github.runId}`
  )
}
