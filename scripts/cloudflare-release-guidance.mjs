/* global fetch, AbortSignal */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL, URL } from 'node:url'
import {
  deploymentGitHub,
  deploymentRun,
  releaseArtifacts
} from './cloudflare-release-run.mjs'
import { DEPLOYMENT_APPS, deploymentIdentity } from './cloudflare-targets.mjs'
import {
  prepareGuidance,
  admitGuidance,
  artifactIntegrity,
  guidanceHash,
  readGuidance,
  writeGuidance,
  recordGuidanceResult,
  runReleaseCommand
} from './release-guidance.mjs'

export async function ensureProject(
  id,
  {
    accountId = process.env.CLOUDFLARE_ACCOUNT_ID,
    token = process.env.CLOUDFLARE_API_TOKEN,
    request = fetch,
    root = path.resolve(import.meta.dirname, '..'),
    guidanceRequest = fetch
  } = {}
) {
  const app = DEPLOYMENT_APPS.find((entry) => entry.id === id)

  assert.ok(app, 'Unknown deployment App')
  assert.match(accountId ?? '', /^[a-f0-9]{32}$/, 'Invalid account ID')
  assert.ok(token, 'Missing Pages token')
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects`
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  }
  const options = { headers, redirect: 'error' }
  let response = await request(`${endpoint}/${app.project}`, options)

  if (response.status === 404) {
    await cloudflareGuidance('check', id, {
      root,
      request: guidanceRequest,
      accountId,
      token
    })
    response = await request(endpoint, {
      ...options,
      method: 'POST',
      body: JSON.stringify({ name: app.project, production_branch: 'main' })
    })
  }

  assert.ok(response.ok, `Pages project request failed (${response.status})`)
  const data = await response.json()

  assert.equal(data.success, true, 'Pages project request was unsuccessful')
  assert.equal(data.result.name, app.project)
  assert.equal(data.result.production_branch, 'main')
  assert.equal(data.result.subdomain, `${app.project}.pages.dev`)
  assert.ok(!data.result.source, 'Expected a Direct Upload project')
}

function delivery(root, id) {
  const app =
    id === 'asyra-framework'
      ? {
          id,
          project: id,
          root: 'apps/asyra-framework-site',
          output: 'apps/asyra-framework-site/out'
        }
      : DEPLOYMENT_APPS.find((item) => item.id === id)

  assert.ok(app, 'Unknown Cloudflare release owner')
  const directory = path.join(
    root,
    id === 'asyra-framework' ? app.output : `tmp/cloudflare-apps/${id}`
  )

  return {
    ...app,
    directory,
    roots: [app.root, ...(id === 'asyra-framework' ? ['docs/public'] : [])],
    evidenceFile: path.join(root, `tmp/cloudflare-release-guidance/${id}.json`)
  }
}

export async function cloudflareBaseline(
  id,
  {
    root = path.resolve(import.meta.dirname, '..'),
    request = fetch,
    accountId = process.env.CLOUDFLARE_ACCOUNT_ID,
    token = process.env.CLOUDFLARE_API_TOKEN
  } = {}
) {
  const app = delivery(root, id)

  assert.match(accountId ?? '', /^[a-f0-9]{32}$/, 'Invalid Cloudflare account')
  assert.ok(token, 'Missing Cloudflare read token')
  const response = await request(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${app.project}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10000)
    }
  )

  if (response.status === 404) {
    return { id, absent: true }
  }

  assert.ok(
    response.ok,
    `Release coverage gap: Cloudflare project read failed (${response.status})`
  )
  const data = await response.json()

  assert.equal(data.success, true, 'Cloudflare project read failed')
  assert.equal(data.result.name, app.project)
  const deployed = data.result.canonical_deployment

  if (!deployed) {
    const history = await request(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/pages/projects/${app.project}/deployments`,
      {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      }
    )

    assert.ok(
      history.ok,
      'Release coverage gap: deployment history read failed'
    )
    const records = await history.json()

    assert.equal(records.success, true)
    assert.ok(
      Array.isArray(records.result) && records.result.length === 0,
      'Release coverage gap: project has deployment history but no successful production baseline'
    )

    return { id, absent: true }
  }

  assert.ok(
    deployed?.id &&
      deployed.environment === 'production' &&
      deployed.latest_stage?.name === 'deploy' &&
      deployed.latest_stage.status === 'success',
    'Release coverage gap: previous successful production deployment is required'
  )
  const sourceSha = deployed.deployment_trigger?.metadata?.commit_hash

  assert.match(
    sourceSha ?? '',
    /^[a-f0-9]{40}$/,
    'Release coverage gap: deployed source SHA is missing'
  )
  assert.match(
    deployed.url ?? '',
    new RegExp(`^https://[a-z0-9-]+\\.${app.project}\\.pages\\.dev/?$`, 'u'),
    'Release coverage gap: invalid provider deployment URL'
  )
  const marker = await request(
    new URL('/deployment-version.json', deployed.url).href,
    { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) }
  )

  assert.equal(marker.status, 200, 'Previous production marker is unavailable')
  const version = await marker.json()

  assert.equal(
    version.sourceSha,
    sourceSha,
    'Production marker differs from provider baseline'
  )
  if (id !== 'asyra-framework') {
    assert.equal(version.app, deploymentIdentity(id, sourceSha))
  }

  return { id, sourceSha, deploymentId: deployed.id }
}

function publicationFor(file, evidence) {
  const resultFile = `${file}.result.json.${guidanceHash(evidence)}.json`

  return fs.existsSync(resultFile) ? readGuidance(resultFile) : undefined
}

// A manual dispatch validates its own build. Only a rerun resumes a checkpoint.
export async function restoreCloudflareGuidance(id, options = {}) {
  const root = options.root ?? path.resolve(import.meta.dirname, '..')
  const app = delivery(root, id)
  const sourceSha = options.sourceSha ?? process.env.SOURCE_SHA
  const attempt = String(options.runAttempt ?? process.env.GITHUB_RUN_ATTEMPT)

  assert.match(
    sourceSha ?? '',
    /^[a-f0-9]{40}$/,
    'Missing candidate source SHA'
  )
  assert.match(attempt, /^[1-9]\d*$/, 'Missing GitHub run attempt')
  const retained = attempt !== '1'

  if (retained) {
    const github = deploymentGitHub({
      repository: options.repository ?? process.env.GH_REPO,
      runId: options.runId ?? process.env.GITHUB_RUN_ID,
      root,
      runCommand: options.runCommand
    })
    const run = deploymentRun(github)

    assert.equal(run.sourceSha, sourceSha, 'Candidate differs from trusted run')
    const { candidate, result } = releaseArtifacts(run, id, github.download, {
      retry: Number(attempt)
    })
    const file = app.evidenceFile

    if (fs.existsSync(file)) {
      assert.deepEqual(
        readGuidance(file),
        candidate,
        'Local candidate differs from retained evidence'
      )
    }

    writeGuidance(file, candidate)
    if (result) {
      writeGuidance(
        `${file}.result.json.${guidanceHash(candidate)}.json`,
        result
      )
    }
  }

  const output = options.output ?? process.env.GITHUB_OUTPUT

  if (output) {
    fs.appendFileSync(output, `candidate-retained=${retained}\n`)
  }

  return { retained }
}

// After upload the provider points at the candidate. A retry must still compare
// the same source directories against the original deployment.
export function releaseRoots(id, roots, live, evidence) {
  const frozen = evidence?.deliveries?.find((item) => item.id === id)?.baseline
  const baseline = evidence?.sourceSha === live.sourceSha ? frozen : live
  const previous = deploymentIdentity(id, baseline?.sourceSha)

  return previous === id ? roots : [...roots, `apps/${previous}`]
}

export async function cloudflareGuidance(mode, id, options = {}) {
  const root = options.root ?? path.resolve(import.meta.dirname, '..')
  const app = delivery(root, id)
  const evidence = fs.existsSync(app.evidenceFile)
    ? readGuidance(app.evidenceFile)
    : undefined

  if (mode === 'check') {
    assert.ok(evidence, 'Missing release guidance')
  }

  const sourceSha =
    options.sourceSha ??
    process.env.SOURCE_SHA ??
    runReleaseCommand('git', ['rev-parse', 'HEAD'], { cwd: root }).trim()
  // Evidence is outside the upload directory, so it cannot change the verified site.
  const marker = JSON.parse(
    fs.readFileSync(path.join(app.directory, 'deployment-version.json'), 'utf8')
  )

  assert.equal(
    marker.sourceSha,
    sourceSha,
    'Candidate artifact source marker changed'
  )
  if (id !== 'asyra-framework') {
    assert.equal(marker.app, id, 'Candidate artifact owner changed')
  }

  const artifact = { id, integrity: artifactIntegrity(app.directory) }
  const baseline = await cloudflareBaseline(id, { ...options, root })
  const roots = releaseRoots(id, app.roots, baseline, evidence)
  const inputs = {
    root,
    owner: `cloudflare/${id}`,
    sourceSha,
    deliveries: [{ id, roots, baseline, artifact }]
  }

  if (mode === 'prepare') {
    if (evidence?.sourceSha === sourceSha) {
      admitGuidance({
        ...inputs,
        evidence,
        current: [baseline],
        publication: publicationFor(app.evidenceFile, evidence)
      })

      return evidence
    }

    if (String(options.runAttempt ?? 1) !== '1') {
      throw new Error(
        'Release coverage gap: missing original candidate for retry. Start a new manual run.'
      )
    }

    const candidate = prepareGuidance(inputs)

    writeGuidance(app.evidenceFile, candidate)

    return candidate
  }

  assert.equal(mode, 'check', 'Expected prepare or check')
  const publication = publicationFor(app.evidenceFile, evidence)
  const hash = admitGuidance({
    ...inputs,
    evidence,
    current: [baseline],
    publication
  })

  if (id === 'asyra-framework' && options.output) {
    const receipt = publication?.outcomes[id]

    if (receipt?.published) {
      // A rollback to the frozen baseline is valid for admission, but cannot
      // serve as proof that this run's successful upload is still live.
      assert.ok(
        receipt.published === true &&
          baseline.sourceSha === sourceSha &&
          baseline.deploymentId === receipt.deploymentId &&
          /^[a-zA-Z0-9-]+$/.test(receipt.deploymentId ?? ''),
        'The published website deployment is no longer current'
      )
      fs.appendFileSync(
        options.output,
        `operation=verify\ndeployment-id=${receipt.deploymentId}\n`
      )
    } else {
      fs.appendFileSync(options.output, 'operation=upload\n')
    }
  }

  return hash
}

export function recordCloudflareGuidance(
  id,
  {
    root = path.resolve(import.meta.dirname, '..'),
    deploymentId,
    published,
    verified
  } = {}
) {
  const app = delivery(root, id)
  const evidence = readGuidance(app.evidenceFile)
  const previous = publicationFor(app.evidenceFile, evidence)?.outcomes[id]
  const retained = !published && previous?.published === true
  const result = recordGuidanceResult(
    `${app.evidenceFile}.result.json`,
    evidence,
    id,
    verified ? 'verified' : 'failed',
    {
      deploymentId: retained ? previous.deploymentId : deploymentId,
      published: retained || published,
      verified: verified || (retained && previous.verified === true),
      attemptPublished: published,
      attemptVerified: verified
    }
  )

  if (process.env.GITHUB_STEP_SUMMARY) {
    const operation = evidence.deliveries.find((item) => item.id === id)
      .redeployment
      ? 'Redeployment of the current source'
      : 'Deployment'

    fs.appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `\n${operation}\n\nRelease guidance: \`${path.relative(root, app.evidenceFile)}\` (${result.guidance})\n\nLatest attempt - published: ${published}; verified: ${verified}.\n\nRecorded deployment - published: ${result.outcomes[id].published}; verified: ${result.outcomes[id].verified}.\n`
    )
  }

  return result
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [mode, id] = process.argv.slice(2)

  if (mode === 'record') {
    recordCloudflareGuidance(id, {
      deploymentId: process.env.DEPLOYMENT_ID,
      published: process.env.DEPLOY_OUTCOME === 'success',
      verified: process.env.VERIFY_OUTCOME === 'success'
    })
  } else if (mode === 'restore') {
    await restoreCloudflareGuidance(id)
  } else {
    await cloudflareGuidance(mode, id, {
      output: process.env.GITHUB_OUTPUT,
      runAttempt: process.env.GITHUB_RUN_ATTEMPT
    })
  }
}
