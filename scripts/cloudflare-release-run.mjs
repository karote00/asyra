import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { DEPLOYMENT_APPS } from './cloudflare-targets.mjs'
import {
  guidanceHash,
  readGuidance,
  runReleaseCommand
} from './release-guidance.mjs'

export function deploymentGitHub({
  repository,
  runId,
  root,
  runCommand = runReleaseCommand
}) {
  assert.match(
    repository ?? '',
    /^[\w.-]+\/[\w.-]+$/,
    'Missing GitHub repository'
  )
  assert.match(String(runId), /^[1-9]\d*$/, 'Missing GitHub run ID')

  function api(route, method, body) {
    const args = ['api', `repos/${repository}/${route}`]

    if (method) {
      args.push('--method', method, '--input', '-')
    } else {
      args.push('--paginate', '--slurp')
    }

    return JSON.parse(
      runCommand('gh', args, { cwd: root, input: JSON.stringify(body) })
    )
  }

  function download(name, filename) {
    const parent = path.join(root, 'tmp/cloudflare-release-guidance/restore')

    fs.mkdirSync(parent, { recursive: true })
    const directory = fs.mkdtempSync(path.join(parent, 'artifact-'))

    runCommand(
      'gh',
      [
        'run',
        'download',
        String(runId),
        '--repo',
        repository,
        '--name',
        name,
        '--dir',
        directory
      ],
      { cwd: root }
    )

    return readGuidance(path.join(directory, filename))
  }

  return { api, download, runId, repository }
}

// Both readers select a single upstream manual run. An artifact from a different
// dispatch can have the same name and source, including a different deployment.
export function deploymentRun({ api, runId, repository }) {
  assert.match(String(runId), /^[1-9]\d*$/, 'Missing GitHub run ID')
  const endpoint = `actions/runs/${runId}`
  const [run] = api(endpoint)

  assert.ok(
    String(run.id) === String(runId) &&
      run.head_branch === 'main' &&
      run.repository?.full_name === repository &&
      run.repository.id &&
      run.repository.id === run.head_repository?.id &&
      run.event === 'workflow_dispatch',
    'Expected a trusted upstream deployment run'
  )
  const sourceSha = run.head_sha

  assert.match(sourceSha, /^[a-f0-9]{40}$/)
  const owners =
    run.path === '.github/workflows/site-cloudflare.yml'
      ? ['asyra-framework']
      : DEPLOYMENT_APPS.filter(
          (app) =>
            run.path === '.github/workflows/app-cloudflare.yml' ||
            run.path === '.github/workflows/' + app.workflow
        ).map((app) => app.id)

  assert.ok(owners.length, 'Unrecognized deployment workflow')
  const artifacts = api(endpoint + '/artifacts?per_page=100').flatMap(
    (page) => page.artifacts
  )

  return { run, sourceSha, owners, artifacts }
}

export function releaseArtifacts(
  { artifacts, sourceSha, owners },
  id,
  download,
  { attempt, retry }
) {
  assert.ok(owners.includes(id), 'Unexpected deployment owner')
  const name = `release-guidance-${id}-${sourceSha}`
  const prefix = name + '-result-'
  const results = artifacts.filter(
    (item) =>
      item.name.startsWith(prefix) &&
      /^[1-9]\d*$/.test(item.name.slice(prefix.length))
  )

  const number = (item) => Number(item.name.slice(prefix.length))

  const result =
    attempt === undefined
      ? results.sort((a, b) => number(b) - number(a))[0]
      : results.find((item) => number(item) === attempt)

  if (attempt !== undefined && !result) {
    return
  }

  if (retry !== undefined && result) {
    assert.ok(number(result) < retry, 'Expected a receipt from a prior attempt')
  }

  const candidates = artifacts.filter((item) => item.name === name)

  assert.ok(
    candidates.length === 1 && !candidates[0].expired,
    'Release coverage gap: missing original candidate. Start a new manual deployment.'
  )
  const candidate = download(name, id + '.json')

  assert.equal(
    candidate.owner,
    'cloudflare/' + id,
    'Restored candidate owner changed'
  )
  assert.equal(
    candidate.sourceSha,
    sourceSha,
    'Restored candidate source changed'
  )
  assert.equal(candidate.status, 'CANDIDATE')
  assert.deepEqual(
    candidate.deliveries.map((entry) => entry.id),
    [id]
  )
  if (!result) {
    return { candidate }
  }

  assert.ok(!result.expired, 'Release coverage gap: expired publication result')
  const hash = guidanceHash(candidate)
  const receipt = download(result.name, `${id}.json.result.json.${hash}.json`)

  assert.equal(receipt.guidance, hash, 'Publication archive hash changed')
  assert.equal(receipt.owner, candidate.owner, 'Publication owner changed')
  assert.equal(receipt.sourceSha, sourceSha, 'Publication source changed')
  assert.deepEqual(Object.keys(receipt.outcomes), [id])

  return { candidate, result: receipt }
}
