/* global fetch, AbortSignal */
import assert from 'node:assert/strict'
import { runArtifactTasks } from './production-artifact-verification.mjs'
import { parseGlobalHeaders } from './cloudflare-headers.mjs'
import {
  appendFile,
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL, URL } from 'node:url'
import { setTimeout as pause } from 'node:timers/promises'

// Public deployment identities; runtime and persisted App identities are unchanged.
export const DEPLOYMENT_APPS = Object.freeze([
  {
    id: 'asyra-design',
    project: 'asyra-design',
    workflow: 'design-cloudflare.yml',
    origin: 'https://design.asyra.dev',
    root: 'apps/asyra-design',
    output: 'apps/asyra-design/dist/frontend'
  },
  {
    id: 'asyra-fieldscope',
    project: 'asyra-fieldscope',
    workflow: 'fieldscope-cloudflare.yml',
    origin: 'https://fieldscope.asyra.dev',
    root: 'apps/asyra-fieldscope',
    output: 'apps/asyra-fieldscope/dist/frontend'
  },
  {
    id: 'asyra-sim',
    project: 'asyra-sim',
    workflow: 'sim-cloudflare.yml',
    origin: 'https://sim.asyra.dev',
    root: 'apps/asyra-sim',
    output: 'apps/asyra-sim/dist'
  },
  {
    id: 'asyra-bim',
    project: 'asyra-bim',
    workflow: 'bim-cloudflare.yml',
    origin: 'https://asyra-bim.pages.dev',
    root: 'apps/asyra-bim',
    output: 'apps/asyra-bim/dist'
  }
])

export function deploymentApps(target) {
  if (target === 'all') {
    return DEPLOYMENT_APPS
  }

  const app = DEPLOYMENT_APPS.find(({ id }) => id === target)

  assert.ok(app, 'Unknown deployment App')

  return [app]
}

export function runDeploymentVerification(mode, target, execute) {
  runArtifactTasks(mode, deploymentApps(target), execute)
}

// The last production upload before the workspace rename predates release guidance.
// Only this immutable predecessor has the original marker and source directory.
export function deploymentIdentity(id, sourceSha) {
  if (
    id === 'asyra-fieldscope' &&
    sourceSha === 'a65d5be091668f09e9d2fa8bb979c1064d8f9a00'
  ) {
    return 'fieldscope'
  }

  return id
}

async function inspectFiles(directory) {
  const files = []

  for (const entry of await readdir(directory, { withFileTypes: true })) {
    assert.ok(!entry.isSymbolicLink(), 'Deployment cannot contain symlinks')
    assert.ok(
      !/^\.env(?:\.|$)|^(?:node_modules|functions|_worker\.js)$/.test(
        entry.name
      ),
      `Forbidden deployment file: ${entry.name}`
    )
    const file = path.join(directory, entry.name)

    if (entry.isDirectory()) {
      files.push(...(await inspectFiles(file)))
    } else {
      assert.ok(
        (await stat(file)).size <= 25 * 1024 * 1024,
        `File exceeds Pages upload limit: ${file}`
      )
      files.push(file)
    }
  }

  return files
}

export async function prepareApps({
  root = path.resolve(import.meta.dirname, '..'),
  target,
  sha = process.env.SOURCE_SHA
} = {}) {
  assert.match(sha ?? '', /^[a-f0-9]{40}$/, 'Expected a full Git commit SHA')
  for (const app of deploymentApps(target)) {
    const source = path.join(root, app.output)

    await stat(path.join(source, 'index.html'))
    const files = await inspectFiles(source)

    assert.ok(
      files.length + 3 <= 1000,
      'Artifact exceeds dashboard upload file limit'
    )
    const destination = path.join(root, 'tmp/cloudflare-apps', app.id)

    await rm(destination, { recursive: true, force: true })
    await mkdir(destination, { recursive: true })
    await cp(source, destination, { recursive: true })
    const headers = await readFile(
      path.join(root, app.root, 'public/_headers'),
      'utf8'
    )

    parseGlobalHeaders(headers)
    await writeFile(path.join(destination, '_headers'), headers)
    // These Apps use root/query navigation. A real 404 prevents missing API or
    // Worker requests from receiving Pages' implicit SPA index fallback.
    await writeFile(
      path.join(destination, '404.html'),
      '<!doctype html><html lang="en"><meta charset="utf-8"><title>Page not found</title><h1>Page not found</h1></html>\n'
    )
    await writeFile(
      path.join(destination, 'deployment-version.json'),
      JSON.stringify({ sourceSha: sha, app: app.id })
    )
  }
}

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
    const { cloudflareGuidance } =
      await import('./cloudflare-release-guidance.mjs')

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

export async function waitForDeploymentVersion(
  origin,
  id,
  sha,
  { request = fetch, pause: wait = pause, attempts = 30 } = {}
) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    let response

    try {
      response = await request(`${origin}/deployment-version.json`, {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000)
      })
    } catch {
      // DNS and transport can lag the first successful Pages upload.
    }

    if (response?.status === 200) {
      const version = await response.json()

      const expected =
        version.sourceSha === sha
          ? id
          : deploymentIdentity(id, version.sourceSha)

      assert.equal(version.app, expected, 'Unexpected deployed App')
      if (version.sourceSha === sha) {
        return
      }
    } else if (response) {
      assert.ok(
        response.status === 404 || response.status >= 500,
        `Unexpected readiness response: ${response.status}`
      )
      await response.body?.cancel()
    }

    if (attempt + 1 < attempts) {
      await wait(2000)
    }
  }

  throw new Error(`Production ${id} did not become ready at revision ${sha}`)
}

export async function verifyDeployment(id, sha = process.env.SOURCE_SHA) {
  const app = DEPLOYMENT_APPS.find((entry) => entry.id === id)

  assert.ok(app, 'Unknown deployment App')
  assert.match(sha ?? '', /^[a-f0-9]{40}$/, 'Expected a full Git commit SHA')
  const { origin } = app

  await waitForDeploymentVersion(origin, id, sha)
  const options = { redirect: 'error', cache: 'no-store' }
  const response = await fetch(origin, options)

  assert.equal(response.status, 200)
  const html = await response.text()
  const assets = [...html.matchAll(/(?:src|href)="([^"#]+\.(?:js|css))"/g)].map(
    (match) => new URL(match[1], `${origin}/`).href
  )

  assert.ok(
    assets.some((url) => url.endsWith('.js')),
    'Missing production script'
  )
  for (const asset of assets) {
    assert.equal(new URL(asset).origin, origin, 'Unexpected asset origin')
    assert.equal((await fetch(asset, options)).status, 200, asset)
  }

  for (const missing of ['/api/ai/action-batch', '/missing-worker.js']) {
    assert.equal(
      (await fetch(`${origin}${missing}`, options)).status,
      404,
      missing
    )
  }

  const headers = parseGlobalHeaders(
    await readFile(
      new URL(`../${app.root}/public/_headers`, import.meta.url),
      'utf8'
    )
  )

  for (const [key, value] of Object.entries(headers)) {
    assert.equal(response.headers.get(key), value, key)
  }

  console.log(`Production verified: ${id} at ${origin} (${sha})`)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , mode, target] = process.argv

  if (mode === 'matrix') {
    const include = deploymentApps(target).map(({ id, project, origin }) => ({
      app: id,
      project,
      origin
    }))

    await appendFile(
      process.env.GITHUB_OUTPUT,
      `matrix=${JSON.stringify({ include })}\n`
    )
  } else if (mode === 'build' || mode === 'test') {
    runDeploymentVerification(mode, target)
  } else if (mode === 'prepare') {
    await prepareApps({ target })
  } else if (mode === 'ensure-project') {
    await ensureProject(target)
  } else {
    assert.equal(mode, 'verify', 'Unknown deployment command')
    await verifyDeployment(target)
  }
}
