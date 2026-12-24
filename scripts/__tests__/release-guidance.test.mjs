import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import {
  prepareGuidance,
  admitGuidance,
  recordGuidanceResult
} from '../release-guidance.mjs'
import {
  createGuidanceFixture as fixture,
  appendDecision,
  frameworkNotes
} from './fixtures/release-guidance.mjs'

const live = (f) =>
  f.deliveries.map(({ id, baseline }) => ({
    id,
    version: baseline.version,
    integrity: baseline.integrity,
    sourceSha: baseline.sourceSha
  }))

const input = (f) => ({
  root: f.root,
  owner: 'framework',
  sourceSha: f.sourceSha,
  deliveries: f.deliveries,
  evidence: f.evidence,
  current: live(f)
})

test('artifact admission is independent of missing or unfinished release notes', (t) => {
  const f = fixture(t)

  fs.rmSync(path.join(f.root, 'docs'), { recursive: true })
  f.git('add', '.')
  f.git('commit', '-qm', 'No release documentation')
  const sourceSha = f.git('rev-parse', 'HEAD')
  const evidence = prepareGuidance({ ...input(f), sourceSha })

  assert.equal(admitGuidance({ ...input(f), sourceSha, evidence }).length, 64)
  assert.equal('notes' in evidence.deliveries[0], false)
  assert.equal('guides' in evidence.deliveries[0], false)
})

test('release summary uses each predecessor and includes shared dependency changes', (t) => {
  const f = fixture(t)

  assert.ok(
    f.evidence.deliveries[0].changes.includes('packages/utils/package.json')
  )
  assert.ok(
    !f.evidence.deliveries[1].changes.includes('packages/core/package.json')
  )
  assert.equal(f.evidence.status, 'CANDIDATE')
  assert.equal(admitGuidance(input(f)).length, 64)
  const later = prepareGuidance({
    ...input(f),
    deliveries: [
      {
        ...f.deliveries[0],
        baseline: { ...f.deliveries[0].baseline, sourceSha: f.sourceSha }
      }
    ]
  })

  assert.deepEqual(later.deliveries[0].changes, [])
})

test('missing and stale guidance, baseline, source, artifact and summary are rejected', (t) => {
  const f = fixture(t)

  assert.throws(
    () => admitGuidance({ ...input(f), evidence: undefined }),
    /guidance/
  )
  assert.throws(
    () =>
      admitGuidance({
        ...input(f),
        current: live(f).map((item) => ({ ...item, version: '9.0.0' }))
      }),
    /baseline changed/
  )
  assert.throws(
    () =>
      admitGuidance({
        ...input(f),
        deliveries: f.deliveries.map((item) => ({
          ...item,
          artifact: { ...item.artifact, integrity: 'changed' }
        }))
      }),
    /artifacts changed/
  )
  const evidence = structuredClone(f.evidence)

  evidence.deliveries[0].changes.push('packages/core/unreviewed.js')
  assert.throws(() => admitGuidance({ ...input(f), evidence }), /summary/)
  fs.appendFileSync(
    path.join(f.root, frameworkNotes),
    '\nUncommitted correction'
  )
  assert.throws(() => admitGuidance(input(f)), /clean tracked source/)
})

test('partial npm retry accepts only the exact published candidate integrity', (t) => {
  const f = fixture(t)
  const current = live(f)

  current[0] = f.deliveries[0].artifact
  assert.equal(admitGuidance({ ...input(f), current }).length, 64)
  current[0] = { ...current[0], integrity: 'another artifact' }
  assert.throws(
    () => admitGuidance({ ...input(f), current }),
    /baseline changed/
  )
  const file = path.join(f.root, 'tmp/results.json')

  recordGuidanceResult(file, f.evidence, '@asyra/core', 'published')
  const result = recordGuidanceResult(
    file,
    f.evidence,
    '@asyra/utils',
    'failed'
  )

  assert.equal(result.outcomes['@asyra/core'].status, 'published')
  assert.equal(result.outcomes['@asyra/utils'].status, 'failed')
  assert.equal(result.status, undefined)
})

test('reverted source does not invent a shipped change and missing history fails closed', (t) => {
  const f = fixture(t)

  f.git('revert', '--no-edit', 'HEAD')
  const report = prepareGuidance({
    ...input(f),
    sourceSha: f.git('rev-parse', 'HEAD')
  })

  assert.deepEqual(report.deliveries[0].changes, [])
  assert.throws(
    () =>
      prepareGuidance({
        ...input(f),
        sourceSha: f.git('rev-parse', 'HEAD'),
        deliveries: [{ ...f.deliveries[0], baseline: {} }]
      }),
    /coverage gap/
  )
})

function cloudflareFixture(t) {
  const f = fixture(t)
  const directory = path.join(f.root, 'apps/asyra-design')

  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(
    path.join(directory, 'package.json'),
    JSON.stringify({
      name: '@asyra/asyra-design',
      version: '1.0.0',
      dependencies: { '@asyra/core': 'workspace:*' }
    })
  )
  fs.mkdirSync(path.join(f.root, 'docs/public/updates'), { recursive: true })
  fs.mkdirSync(path.join(f.root, 'scripts'), { recursive: true })
  fs.writeFileSync(
    path.join(f.root, 'scripts/cloudflare-release-guidance.mjs'),
    '// Protocol fixture'
  )
  fs.writeFileSync(
    path.join(f.root, 'docs/public/updates/app.md'),
    '# Integration\n\n## Canonical sources\n\nPreserve custom fields and stored data.\n'
  )
  fs.writeFileSync(
    path.join(f.root, 'docs/public/content-manifest.json'),
    JSON.stringify({ pages: [{ path: 'updates/app.md' }] })
  )
  appendDecision(f.root, {
    owner: 'docs/ai/apps/asyra-design',
    change: 'app',
    summary: 'App release',
    impact: 'integration',
    guides: ['docs/public/updates/app.md']
  })
  appendDecision(f.root, {
    owner: 'docs/ai',
    change: 'deployment',
    summary: 'Deployment tooling'
  })
  f.git('add', '.')
  f.git('commit', '-qm', 'App source')
  const output = path.join(f.root, 'tmp/cloudflare-apps/asyra-design')

  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'index.html'), 'Verified artifact')
  fs.writeFileSync(
    path.join(output, 'deployment-version.json'),
    JSON.stringify({
      sourceSha: f.git('rev-parse', 'HEAD'),
      app: 'asyra-design'
    })
  )
  const provider = {
    project: 'asyra-design',
    deploymentId: 'previous-deployment',
    url: 'https://abc12345.asyra-design.pages.dev',
    sourceSha: f.baselineSha
  }
  const methods = []
  const options = {
    root: f.root,
    sourceSha: f.git('rev-parse', 'HEAD'),
    token: 'test-token',
    accountId: 'a'.repeat(32),

    request: async (url, init) => {
      methods.push(init.method ?? 'GET')

      return url.includes('api.cloudflare.com')
        ? {
            ok: true,

            json: async () => ({
              success: true,
              result: {
                name: provider.project,
                canonical_deployment: {
                  id: provider.deploymentId,
                  url: provider.url,
                  environment: 'production',
                  latest_stage: { name: 'deploy', status: 'success' },
                  deployment_trigger: {
                    metadata: { commit_hash: provider.sourceSha }
                  }
                }
              }
            })
          }
        : {
            status: 200,

            json: async () => ({
              app: 'asyra-design',
              sourceSha: provider.sourceSha
            })
          }
    }
  }

  return { ...f, output, provider, methods, options }
}

test('Cloudflare uses provider deployment identity and blocks stale artifacts before upload', async (t) => {
  const { cloudflareGuidance, recordCloudflareGuidance } =
    await import('../cloudflare-release-guidance.mjs')
  const { root, output, provider, methods, options } = cloudflareFixture(t)

  await assert.rejects(
    cloudflareGuidance('check', 'asyra-design', options),
    /Missing release guidance/
  )
  assert.deepEqual(methods, [])
  const report = await cloudflareGuidance('prepare', 'asyra-design', options)

  assert.equal(
    report.deliveries[0].baseline.deploymentId,
    'previous-deployment'
  )
  await cloudflareGuidance('check', 'asyra-design', options)
  provider.deploymentId = 'replaced-same-sha'
  await assert.rejects(
    cloudflareGuidance('check', 'asyra-design', options),
    /baseline changed/
  )
  provider.deploymentId = 'previous-deployment'
  fs.writeFileSync(
    path.join(output, 'index.html'),
    'Changed after browser test'
  )
  await assert.rejects(
    cloudflareGuidance('check', 'asyra-design', options),
    /artifacts changed/
  )
  const result = recordCloudflareGuidance('asyra-design', {
    root,
    deploymentId: 'new-deployment',
    published: true,
    verified: false
  })

  assert.equal(result.outcomes['asyra-design'].status, 'failed')
  assert.equal(result.outcomes['asyra-design'].published, true)
  assert.ok(methods.every((method) => method === 'GET'))
})

test('create-app requires artifact evidence without owner unreleased records', async (t) => {
  const { prepareCreateAppRelease } =
    await import('../create-app-release-artifacts.mjs')
  const { publishCreateApp } = await import('../publish-create-app.js')
  const f = fixture(t)
  const product = 'asyra-design'
  const name = 'create-asyra-design-app'
  const files = {
    'create-app/asyra-design/package.json': {
      name,
      version: '1.1.0',
      bin: { create: 'bin.js' }
    },
    'apps/asyra-design/package.json': {
      name: '@asyra/asyra-design',
      version: '1.1.0',
      dependencies: { '@asyra/core': 'workspace:*' }
    },
    'release-configs/asyra-design.json': {
      src: 'apps/asyra-design',
      dest: 'create-app/asyra-design/template'
    }
  }

  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(f.root, file)), { recursive: true })
    fs.writeFileSync(path.join(f.root, file), JSON.stringify(content))
  }

  fs.rmSync(path.join(f.root, frameworkNotes))
  f.git('add', '.')
  f.git('commit', '-qm', 'CLI source')
  const sourceSha = f.git('rev-parse', 'HEAD')
  const mutations = []
  let packedPath

  const runCommand = (command, args) => {
    if (command === 'git' && args[0] === 'rev-parse') {
      return sourceSha
    }

    if (command === 'git' && args[0] === 'tag' && args[1] === '--list') {
      return ''
    }

    if (command === 'npm' && args[0] === 'view') {
      if (args[1].endsWith('@latest')) {
        return JSON.stringify({
          version: '1.0.0',
          'dist.integrity': 'old-cli',
          gitHead: f.baselineSha
        })
      }

      const error = new Error('E404')

      error.code = 'E404'
      throw error
    }

    if (command === 'npm' && args[0] === 'pack') {
      packedPath = path.join(
        args[args.indexOf('--pack-destination') + 1],
        'candidate.tgz'
      )
      fs.writeFileSync(packedPath, 'Validated packed CLI')

      return JSON.stringify([
        { name, version: '1.1.0', filename: 'candidate.tgz' }
      ])
    }

    mutations.push([command, ...args])

    return ''
  }

  assert.throws(
    () => publishCreateApp({ root: f.root, product, runCommand }),
    /Missing release guidance/
  )
  assert.deepEqual(mutations, [])
  const candidate = prepareCreateAppRelease({
    root: f.root,
    product,
    runCommand
  })

  assert.equal('notes' in candidate.deliveries[0], false)
  assert.equal('guides' in candidate.deliveries[0], false)
  assert.ok(
    candidate.deliveries[0].changes.includes(
      'release-configs/asyra-design.json'
    )
  )
  fs.writeFileSync(packedPath, 'Changed candidate')
  assert.throws(
    () => publishCreateApp({ root: f.root, product, runCommand }),
    /artifacts changed/
  )
  assert.deepEqual(mutations, [])
  fs.writeFileSync(packedPath, 'Validated packed CLI')
  publishCreateApp({ root: f.root, product, runCommand })
  assert.equal(mutations[0][0], 'npm')
  assert.equal(mutations[0][1], 'publish')
  assert.equal(mutations[0][2], packedPath)
  assert.deepEqual(mutations[1], ['git', 'tag', `${name}@1.1.0`, sourceSha])
})

test('removed dependencies remain in artifact delta coverage without release notes', (t) => {
  const f = fixture(t)
  const corePath = path.join(f.root, 'packages/core/package.json')
  const core = JSON.parse(fs.readFileSync(corePath, 'utf8'))

  delete core.dependencies
  fs.writeFileSync(corePath, JSON.stringify(core))
  fs.writeFileSync(
    path.join(f.root, 'packages/utils/removed-owner.js'),
    'export const preserved = true'
  )
  f.git('add', '.')
  f.git('commit', '-qm', 'Remove dependency while changing old owner')
  const inputs = {
    ...input(f),
    sourceSha: f.git('rev-parse', 'HEAD'),
    deliveries: [
      {
        ...f.deliveries[0],
        baseline: { ...f.deliveries[0].baseline, sourceSha: f.sourceSha }
      }
    ]
  }

  const candidate = prepareGuidance(inputs)

  assert.ok(
    candidate.deliveries[0].changes.includes('packages/utils/removed-owner.js')
  )
})

test('preparation resumes exact partial candidates without replacing their predecessor', async (t) => {
  const { registryPreparationBaseline, prepareOrReuseGuidance } =
    await import('../release-guidance.mjs')
  const f = fixture(t)
  const artifact = f.deliveries[0].artifact
  const { baseline, current } = registryPreparationBaseline(
    f.root,
    artifact,
    f.sourceSha,
    f.evidencePath,
    () =>
      JSON.stringify({
        version: artifact.version,
        'dist.integrity': artifact.integrity
      })
  )

  assert.deepEqual(baseline, f.deliveries[0].baseline)
  const result = prepareOrReuseGuidance(f.evidencePath, input(f), [
    current,
    live(f)[1]
  ])

  assert.deepEqual(result, f.evidence)
  assert.throws(
    () =>
      registryPreparationBaseline(
        f.root,
        artifact,
        f.sourceSha,
        path.join(f.root, 'missing.json'),
        () =>
          JSON.stringify({
            version: artifact.version,
            'dist.integrity': artifact.integrity,
            gitHead: f.sourceSha
          })
      ),
    /Missing release guidance/
  )
})

test('one preparation shares snapshot and delta reads, and the next preparation rereads them', (t) => {
  const f = fixture(t)
  const calls = []

  const runCommand = (command, args, options) => {
    calls.push(args)

    return execFileSync(command, args, {
      ...options,
      encoding: 'utf8',
      stdio: 'pipe'
    })
  }

  const first = prepareGuidance({ ...input(f), runCommand })

  assert.deepEqual(first, f.evidence)
  assert.equal(calls.filter((args) => args[0] === 'ls-tree').length, 2)
  assert.equal(
    calls.filter((args) => args[0] === 'diff' && args.includes('--no-renames'))
      .length,
    1
  )
  assert.equal(
    calls.filter(
      (args) =>
        args[0] === 'show' &&
        args[1] === `${f.sourceSha}:packages/core/package.json`
    ).length,
    1
  )
  calls.length = 0
  prepareGuidance({ ...input(f), runCommand })
  assert.equal(calls.filter((args) => args[0] === 'ls-tree').length, 2)
  fs.writeFileSync(
    path.join(f.root, 'packages/core/uncommitted.js'),
    'export const missing = true'
  )
  assert.throws(() => prepareGuidance(input(f)), /committed source inputs/)
})

test('Cloudflare retries retain the original artifact evidence after upload verification fails', async (t) => {
  const { cloudflareGuidance, recordCloudflareGuidance } =
    await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const original = await cloudflareGuidance(
    'prepare',
    'asyra-design',
    f.options
  )

  recordCloudflareGuidance('asyra-design', {
    root: f.root,
    deploymentId: 'candidate-deployment',
    published: true,
    verified: false
  })
  f.provider.sourceSha = f.options.sourceSha
  f.provider.deploymentId = 'candidate-deployment'
  const resumed = await cloudflareGuidance('prepare', 'asyra-design', f.options)

  assert.deepEqual(resumed, original)
  assert.equal('notes' in resumed.deliveries[0], false)
  assert.equal('guides' in resumed.deliveries[0], false)
  await cloudflareGuidance('check', 'asyra-design', f.options)
  f.provider.deploymentId = 'unrecorded-redeployment'
  await assert.rejects(
    cloudflareGuidance('check', 'asyra-design', f.options),
    /baseline changed/
  )
})

test('unchanged npm members use the earlier published source without requiring a retry receipt', async (t) => {
  const { registryPreparationBaseline } =
    await import('../release-guidance.mjs')
  const f = fixture(t)
  const artifact = f.deliveries[1].artifact

  f.git(
    'commit',
    '--allow-empty',
    '-qm',
    'Next release with an unchanged member'
  )
  const sourceSha = f.git('rev-parse', 'HEAD')

  const runCommand = () =>
    JSON.stringify({
      version: artifact.version,
      'dist.integrity': artifact.integrity,
      gitHead: f.sourceSha
    })

  for (const file of [
    f.evidencePath,
    path.join(f.root, 'missing-retry.json')
  ]) {
    const observed = registryPreparationBaseline(
      f.root,
      artifact,
      sourceSha,
      file,
      runCommand
    )

    assert.equal(observed.baseline.sourceSha, f.sourceSha)
    assert.equal(observed.baseline.version, artifact.version)
    assert.notEqual(
      observed.baseline.sourceSha,
      f.deliveries[1].baseline.sourceSha
    )
  }

  assert.throws(
    () =>
      registryPreparationBaseline(
        f.root,
        artifact,
        sourceSha,
        f.evidencePath,
        () =>
          JSON.stringify({
            version: artifact.version,
            'dist.integrity': 'different-bytes',
            gitHead: f.sourceSha
          })
      ),
    /integrity differs/
  )
  assert.throws(
    () =>
      registryPreparationBaseline(
        f.root,
        artifact,
        sourceSha,
        f.evidencePath,
        (command) => {
          if (command === 'git') {
            throw new Error('Missing verified tag')
          }

          return JSON.stringify({
            version: artifact.version,
            'dist.integrity': artifact.integrity
          })
        }
      ),
    /coverage gap/
  )
})

function archivedCloudflareRun(
  f,
  candidate,
  result,
  workflow = 'app-cloudflare.yml'
) {
  const id = candidate.deliveries[0].id
  const name = `release-guidance-${id}-${candidate.sourceSha}`
  const archive = { id: 10, name, expired: false }
  const resultArchive = { id: 11, name: `${name}-result-1`, expired: false }
  const calls = []

  const runCommand = (command, args) => {
    calls.push([command, ...args])
    assert.equal(command, 'gh')
    if (args[0] === 'api') {
      if (args[1].endsWith('actions/runs/101')) {
        return JSON.stringify([
          {
            id: 101,
            head_branch: 'main',
            head_sha: candidate.sourceSha,
            head_repository: { id: 1 },
            repository: { id: 1, full_name: 'owner/repo' },
            path: '.github/workflows/' + workflow,
            event: 'workflow_dispatch'
          }
        ])
      }

      assert.equal(
        args[1],
        'repos/owner/repo/actions/runs/101/artifacts?per_page=100'
      )

      return JSON.stringify([
        { artifacts: [archive] },
        { artifacts: [resultArchive] }
      ])
    }

    assert.deepEqual(args.slice(0, 3), ['run', 'download', '101'])
    const directory = args[args.indexOf('--dir') + 1]

    fs.mkdirSync(directory, { recursive: true })
    const isResult = args[args.indexOf('--name') + 1] === resultArchive.name

    fs.writeFileSync(
      path.join(
        directory,
        isResult
          ? `${id}.json.result.json.${result.guidance}.json`
          : `${id}.json`
      ),
      JSON.stringify(isResult ? result : candidate)
    )

    return ''
  }

  return {
    archive,
    resultArchive,
    calls,
    options: {
      ...f.options,
      runCommand,
      repository: 'owner/repo',
      runId: 101,
      runAttempt: 2,
      output: path.join(f.root, 'tmp/restore-output')
    }
  }
}

test('a fresh Cloudflare runner restores the frozen candidate and failed attempt through Actions artifacts', async (t) => {
  const {
    cloudflareGuidance,
    recordCloudflareGuidance,
    restoreCloudflareGuidance
  } = await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const candidate = await cloudflareGuidance(
    'prepare',
    'asyra-design',
    f.options
  )
  const result = recordCloudflareGuidance('asyra-design', {
    root: f.root,
    deploymentId: 'candidate-deployment',
    published: true,
    verified: false
  })
  const archived = archivedCloudflareRun(f, candidate, result)

  f.provider.sourceSha = candidate.sourceSha
  f.provider.deploymentId = 'candidate-deployment'
  fs.rmSync(path.join(f.root, 'tmp/cloudflare-release-guidance'), {
    recursive: true
  })
  const wrong = archivedCloudflareRun(
    f,
    candidate,
    result,
    'sim-cloudflare.yml'
  )

  await assert.rejects(
    restoreCloudflareGuidance('asyra-design', wrong.options),
    /Unexpected deployment owner/
  )
  await assert.rejects(
    restoreCloudflareGuidance('asyra-design', {
      ...archived.options,
      sourceSha: 'b'.repeat(40)
    }),
    /trusted run/
  )
  const single = archivedCloudflareRun(
    f,
    candidate,
    result,
    'design-cloudflare.yml'
  )

  assert.deepEqual(
    await restoreCloudflareGuidance('asyra-design', {
      ...single.options,
      output: path.join(f.root, 'tmp/single-output')
    }),
    { retained: true }
  )
  assert.deepEqual(
    await restoreCloudflareGuidance('asyra-design', archived.options),
    { retained: true }
  )
  assert.equal(
    fs.readFileSync(archived.options.output, 'utf8'),
    'candidate-retained=true\n'
  )
  assert.deepEqual(
    await cloudflareGuidance('prepare', 'asyra-design', f.options),
    candidate
  )
  await cloudflareGuidance('check', 'asyra-design', f.options)
  assert.ok(archived.calls.some((args) => args.includes('download')))
  const failedRetry = recordCloudflareGuidance('asyra-design', {
    root: f.root,
    published: false,
    verified: false
  })

  assert.equal(
    failedRetry.outcomes['asyra-design'].deploymentId,
    'candidate-deployment'
  )
  assert.equal(failedRetry.outcomes['asyra-design'].published, true)
  assert.equal(failedRetry.outcomes['asyra-design'].attemptPublished, false)
  await cloudflareGuidance('check', 'asyra-design', f.options)
  fs.writeFileSync(
    path.join(f.output, 'index.html'),
    'Changed rebuilt artifact'
  )
  await assert.rejects(
    cloudflareGuidance('prepare', 'asyra-design', f.options),
    /artifacts changed/
  )
})

test('a separate dispatch of the live SHA is an explicit redeployment with fresh evidence', async (t) => {
  const {
    cloudflareGuidance,
    recordCloudflareGuidance,
    restoreCloudflareGuidance
  } = await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const id = 'asyra-design'
  const previous = await cloudflareGuidance('prepare', id, f.options)
  const receipt = recordCloudflareGuidance(id, {
    root: f.root,
    deploymentId: 'previous-upload',
    published: true,
    verified: true
  })
  const archived = archivedCloudflareRun(f, previous, receipt)

  f.provider.sourceSha = previous.sourceSha
  f.provider.deploymentId = 'previous-upload'
  fs.rmSync(path.join(f.root, 'tmp/cloudflare-release-guidance'), {
    recursive: true
  })
  fs.writeFileSync(path.join(f.output, 'index.html'), 'Another verified build')
  const options = { ...archived.options, runId: 102, runAttempt: 1 }

  assert.deepEqual(await restoreCloudflareGuidance(id, options), {
    retained: false
  })
  assert.deepEqual(archived.calls, [])
  const next = await cloudflareGuidance('prepare', id, options)
  const delivery = next.deliveries[0]

  assert.equal(delivery.redeployment, true)
  assert.equal(delivery.baseline.deploymentId, 'previous-upload')
  assert.notDeepEqual(delivery.artifact, previous.deliveries[0].artifact)
  await cloudflareGuidance('check', id, options)
  f.provider.deploymentId = 'intervening-upload'
  await assert.rejects(
    cloudflareGuidance('check', id, options),
    /baseline changed/
  )
  const failed = recordCloudflareGuidance(id, {
    root: f.root,
    published: false,
    verified: false
  })

  assert.equal(failed.outcomes[id].verified, false)
  assert.equal(failed.outcomes[id].published, false)
})

test('missing or expired Cloudflare retry evidence cannot produce a target-to-target summary', async (t) => {
  const {
    cloudflareGuidance,
    recordCloudflareGuidance,
    restoreCloudflareGuidance
  } = await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const candidate = await cloudflareGuidance(
    'prepare',
    'asyra-design',
    f.options
  )
  const result = recordCloudflareGuidance('asyra-design', {
    root: f.root,
    deploymentId: 'candidate-deployment',
    published: true,
    verified: false
  })
  const archived = archivedCloudflareRun(f, candidate, result)

  f.provider.sourceSha = candidate.sourceSha
  f.provider.deploymentId = 'candidate-deployment'
  fs.rmSync(path.join(f.root, 'tmp/cloudflare-release-guidance'), {
    recursive: true
  })
  await assert.rejects(
    cloudflareGuidance('prepare', 'asyra-design', archived.options),
    /missing original candidate/
  )
  archived.archive.expired = true
  await assert.rejects(
    restoreCloudflareGuidance('asyra-design', archived.options),
    /missing original candidate/
  )
  archived.archive.expired = false
  const previous = archived.resultArchive.name

  archived.resultArchive.name = previous.replace(/-1$/, '-2')
  await assert.rejects(
    restoreCloudflareGuidance('asyra-design', archived.options),
    /prior attempt/
  )
  archived.resultArchive.name = previous
  archived.resultArchive.expired = true
  await assert.rejects(
    restoreCloudflareGuidance('asyra-design', archived.options),
    /expired publication result/
  )
  archived.resultArchive.name = 'unrelated'
  await restoreCloudflareGuidance('asyra-design', archived.options)
  await assert.rejects(
    cloudflareGuidance('prepare', 'asyra-design', archived.options),
    /baseline changed/
  )
})

test('a fresh Cloudflare dispatch uses the live version without prior Actions evidence', async (t) => {
  const {
    cloudflareGuidance,
    recordCloudflareGuidance,
    restoreCloudflareGuidance
  } = await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const candidate = await cloudflareGuidance(
    'prepare',
    'asyra-design',
    f.options
  )
  const result = recordCloudflareGuidance('asyra-design', {
    root: f.root,
    deploymentId: 'candidate-deployment',
    published: true,
    verified: false
  })
  const archived = archivedCloudflareRun(f, candidate, result)

  f.provider.sourceSha = candidate.sourceSha
  f.provider.deploymentId = 'candidate-deployment'
  fs.writeFileSync(
    path.join(f.root, 'apps/asyra-design/README.md'),
    '# Documentation correction\n'
  )
  f.git('add', '.')
  f.git('commit', '-qm', 'Documentation only')
  const sourceSha = f.git('rev-parse', 'HEAD')

  fs.writeFileSync(
    path.join(f.output, 'deployment-version.json'),
    JSON.stringify({ app: 'asyra-design', sourceSha })
  )
  fs.rmSync(path.join(f.root, 'tmp/cloudflare-release-guidance'), {
    recursive: true
  })
  archived.archive.expired = true
  archived.resultArchive.expired = true
  await restoreCloudflareGuidance('asyra-design', {
    ...archived.options,
    runId: 102,
    runAttempt: 1,
    sourceSha
  })
  assert.deepEqual(archived.calls, [])
  const next = await cloudflareGuidance('prepare', 'asyra-design', {
    ...f.options,
    sourceSha
  })

  assert.equal(next.deliveries[0].baseline.sourceSha, candidate.sourceSha)
  assert.equal(
    next.deliveries[0].baseline.deploymentId,
    f.provider.deploymentId
  )
  assert.ok(next.deliveries[0].changes.includes('apps/asyra-design/README.md'))
  assert.equal('notes' in next.deliveries[0], false)
  await cloudflareGuidance('check', 'asyra-design', { ...f.options, sourceSha })
})

function websiteFixture(t) {
  const f = cloudflareFixture(t)
  const id = 'asyra-framework'
  const site = 'apps/asyra-framework-site'
  const output = path.join(f.root, site, 'out')

  f.provider.project = id
  f.provider.url = 'https://abc12345.asyra-framework.pages.dev'
  f.provider.sourceSha = f.options.sourceSha
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(f.root, site, '.gitignore'), 'out/\n')
  fs.writeFileSync(path.join(f.root, site, 'article.md'), '# New article\n')
  f.git('add', '.')
  f.git('commit', '-qm', 'Website update')
  const sourceSha = f.git('rev-parse', 'HEAD')
  const options = {
    ...f.options,
    sourceSha,
    runAttempt: 1,

    runCommand: () => assert.fail('No Actions lookup on a fresh dispatch')
  }

  fs.writeFileSync(
    path.join(output, 'deployment-version.json'),
    JSON.stringify({ sourceSha })
  )

  return { f, id, options, site }
}

test('a new website dispatch verifies the live Pages marker after old artifacts expire', async (t) => {
  const { cloudflareGuidance, restoreCloudflareGuidance } =
    await import('../cloudflare-release-guidance.mjs')
  const { f, id, options, site } = websiteFixture(t)

  assert.deepEqual(await restoreCloudflareGuidance(id, options), {
    retained: false
  })
  const candidate = await cloudflareGuidance('prepare', id, options)

  assert.ok(candidate.deliveries[0].changes.includes(site + '/article.md'))
  assert.equal(candidate.deliveries[0].baseline.sourceSha, f.provider.sourceSha)
  await cloudflareGuidance('check', id, options)
  assert.deepEqual(f.methods, ['GET', 'GET', 'GET', 'GET'])
  f.provider.deploymentId = 'unexpected-replacement'
  await assert.rejects(
    cloudflareGuidance('check', id, options),
    /baseline changed/
  )
})

test('website recovery admits only the exact published deployment and preserves its receipt', async (t) => {
  const {
    cloudflareGuidance,
    recordCloudflareGuidance,
    restoreCloudflareGuidance
  } = await import('../cloudflare-release-guidance.mjs')
  const { f, id, options } = websiteFixture(t)
  const websiteOutput = path.join(f.root, 'tmp', 'operation')

  const check = () =>
    cloudflareGuidance('check', id, { ...options, output: websiteOutput })

  const candidate = await cloudflareGuidance('prepare', id, options)

  await check()
  assert.equal(fs.readFileSync(websiteOutput, 'utf8'), 'operation=upload\n')
  fs.unlinkSync(websiteOutput)
  recordCloudflareGuidance(id, {
    root: f.root,
    published: false,
    verified: false
  })
  options.runAttempt = 2
  await check()
  assert.equal(fs.readFileSync(websiteOutput, 'utf8'), 'operation=upload\n')
  fs.unlinkSync(websiteOutput)
  const deploymentId = 'website-deployment'

  const receipt = recordCloudflareGuidance(id, {
    root: f.root,
    deploymentId,
    published: true,
    verified: false
  })
  const archive = archivedCloudflareRun(
    f,
    candidate,
    receipt,
    'site-cloudflare.yml'
  )

  fs.rmSync(path.join(f.root, 'tmp/cloudflare-release-guidance'), {
    recursive: true
  })
  options.runAttempt = 3
  await restoreCloudflareGuidance(id, {
    ...archive.options,
    sourceSha: options.sourceSha,
    runAttempt: options.runAttempt
  })
  await assert.rejects(check(), /published website deployment/)
  f.provider.sourceSha = options.sourceSha
  f.provider.deploymentId = 'other-deployment'
  await assert.rejects(check(), /baseline changed/)
  assert.ok(!fs.existsSync(websiteOutput))
  f.provider.deploymentId = deploymentId
  assert.deepEqual(await cloudflareGuidance('prepare', id, options), candidate)
  await check()
  assert.equal(
    fs.readFileSync(websiteOutput, 'utf8'),
    'operation=verify\ndeployment-id=website-deployment\n'
  )
  const result = recordCloudflareGuidance(id, {
    root: f.root,
    published: false,
    verified: true
  })

  assert.deepEqual(result.outcomes[id], {
    deploymentId,
    status: 'verified',
    published: true,
    verified: true,
    attemptPublished: false,
    attemptVerified: true
  })
})

test('a mixed npm release retains unchanged-member and partial-retry baselines independently', async (t) => {
  const { registryPreparationBaseline, prepareOrReuseGuidance } =
    await import('../release-guidance.mjs')
  const f = fixture(t)
  const coreFile = path.join(f.root, 'packages/core/package.json')
  const core = JSON.parse(fs.readFileSync(coreFile, 'utf8'))

  core.version = '1.2.0'
  fs.writeFileSync(coreFile, JSON.stringify(core))
  appendDecision(f.root, {
    change: 'next-core',
    summary: 'Next core implementation'
  })
  f.git('add', '.')
  f.git('commit', '-qm', 'Next core with unchanged utility package')
  const sourceSha = f.git('rev-parse', 'HEAD')
  const deliveries = f.deliveries.map((item) => ({
    ...item,
    artifact: {
      ...item.artifact,
      ...(item.id === '@asyra/core' ? { version: '1.2.0' } : {})
    }
  }))
  let partial = false

  const registry = (command, args) => {
    assert.equal(command, 'npm')
    const entry = deliveries.find((item) => `${item.id}@latest` === args[1])
    const existing = entry.id === '@asyra/utils'
    const publishedSource = partial ? sourceSha : f.baselineSha

    return JSON.stringify({
      version:
        existing || partial ? entry.artifact.version : entry.baseline.version,
      'dist.integrity':
        existing || partial
          ? entry.artifact.integrity
          : entry.baseline.integrity,
      gitHead: existing ? f.sourceSha : publishedSource
    })
  }

  const prepare = () => {
    const observed = deliveries.map((item) =>
      registryPreparationBaseline(
        f.root,
        item.artifact,
        sourceSha,
        f.evidencePath,
        registry
      )
    )

    return prepareOrReuseGuidance(
      f.evidencePath,
      {
        root: f.root,
        owner: 'framework',
        sourceSha,
        deliveries: deliveries.map((item, index) => ({
          ...item,
          baseline: observed[index].baseline
        }))
      },
      observed.map((item) => item.current)
    )
  }

  const candidate = prepare()

  assert.equal(
    candidate.deliveries.find((item) => item.id === '@asyra/utils').baseline
      .sourceSha,
    f.sourceSha
  )
  assert.equal(
    candidate.deliveries.find((item) => item.id === '@asyra/core').baseline
      .sourceSha,
    f.baselineSha
  )
  partial = true
  assert.deepEqual(prepare(), candidate)
  fs.rmSync(f.evidencePath)
  assert.throws(
    prepare,
    /Missing release guidance for this published candidate/
  )
})

test('a verified Cloudflare deployment survives a failed retry and admits the next source on a fresh runner', async (t) => {
  const {
    cloudflareGuidance,
    recordCloudflareGuidance,
    restoreCloudflareGuidance
  } = await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const id = 'asyra-design'
  const candidate = await cloudflareGuidance('prepare', id, f.options)

  recordCloudflareGuidance(id, {
    root: f.root,
    deploymentId: 'verified-deployment',
    published: true,
    verified: true
  })
  const retry = recordCloudflareGuidance(id, {
    root: f.root,
    published: false,
    verified: false
  })
  const archived = archivedCloudflareRun(f, candidate, retry)

  f.provider.sourceSha = candidate.sourceSha
  f.provider.deploymentId = 'verified-deployment'
  fs.writeFileSync(
    path.join(f.root, 'apps/asyra-design/README.md'),
    '# Next documented release\n'
  )
  f.git('add', '.')
  f.git('commit', '-qm', 'Next documentation update')
  const sourceSha = f.git('rev-parse', 'HEAD')

  fs.writeFileSync(
    path.join(f.output, 'deployment-version.json'),
    JSON.stringify({ app: id, sourceSha })
  )
  fs.rmSync(path.join(f.root, 'tmp/cloudflare-release-guidance'), {
    recursive: true
  })
  await restoreCloudflareGuidance(id, {
    ...archived.options,
    sourceSha,
    runAttempt: 1,
    runId: 102
  })
  const next = await cloudflareGuidance('prepare', id, {
    ...f.options,
    sourceSha
  })

  assert.equal(next.deliveries[0].baseline.sourceSha, candidate.sourceSha)
  assert.equal(next.deliveries[0].baseline.deploymentId, 'verified-deployment')
  assert.ok(next.deliveries[0].changes.includes('apps/asyra-design/README.md'))
  assert.equal('notes' in next.deliveries[0], false)
  await cloudflareGuidance('check', id, { ...f.options, sourceSha })
  assert.deepEqual(retry.outcomes[id], {
    status: 'failed',
    deploymentId: 'verified-deployment',
    published: true,
    verified: true,
    attemptPublished: false,
    attemptVerified: false
  })
})

test('a new Cloudflare publication cannot inherit verification or block a subsequent fix', async (t) => {
  const { cloudflareGuidance, recordCloudflareGuidance } =
    await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const id = 'asyra-design'

  await cloudflareGuidance('prepare', id, f.options)
  recordCloudflareGuidance(id, {
    root: f.root,
    deploymentId: 'verified-deployment',
    published: true,
    verified: true
  })
  const replacement = recordCloudflareGuidance(id, {
    root: f.root,
    deploymentId: 'new-unverified-deployment',
    published: true,
    verified: false
  })

  assert.deepEqual(replacement.outcomes[id], {
    status: 'failed',
    deploymentId: 'new-unverified-deployment',
    published: true,
    verified: false,
    attemptPublished: true,
    attemptVerified: false
  })
  f.provider.sourceSha = f.options.sourceSha
  f.provider.deploymentId = 'new-unverified-deployment'
  fs.writeFileSync(
    path.join(f.root, 'apps/asyra-design/README.md'),
    '# Next release after replacement\n'
  )
  f.git('add', '.')
  f.git('commit', '-qm', 'Next documented source')
  const sourceSha = f.git('rev-parse', 'HEAD')

  fs.writeFileSync(
    path.join(f.output, 'deployment-version.json'),
    JSON.stringify({ app: id, sourceSha })
  )
  const fix = await cloudflareGuidance('prepare', id, {
    ...f.options,
    sourceSha
  })

  assert.equal(
    fix.deliveries[0].baseline.deploymentId,
    'new-unverified-deployment'
  )
  assert.equal(fix.deliveries[0].baseline.sourceSha, f.provider.sourceSha)
  await cloudflareGuidance('check', id, { ...f.options, sourceSha })
})

test('Cloudflare baseline reads the provider deployment URL even when public aliases redirect', async () => {
  const { cloudflareBaseline } =
    await import('../cloudflare-release-guidance.mjs')

  for (const id of [
    'asyra-framework',
    'asyra-design',
    'asyra-fieldscope',
    'asyra-sim',
    'asyra-bim'
  ]) {
    const sourceSha = 'a'.repeat(40)
    const deploymentUrl = `https://abc12345.${id}.pages.dev`
    const requests = []
    const result = await cloudflareBaseline(id, {
      accountId: 'b'.repeat(32),
      token: 'test-token',

      request: async (url, init) => {
        requests.push(String(url))
        assert.equal(init.redirect, 'error')
        if (String(url).startsWith('https://api.cloudflare.com/')) {
          return {
            ok: true,

            json: async () => ({
              success: true,
              result: {
                name: id,
                canonical_deployment: {
                  id: 'production-deployment',
                  url: deploymentUrl,
                  environment: 'production',
                  latest_stage: { name: 'deploy', status: 'success' },
                  deployment_trigger: { metadata: { commit_hash: sourceSha } }
                }
              }
            })
          }
        }

        // The public project alias now redirects. It must never be requested.
        assert.equal(String(url), `${deploymentUrl}/deployment-version.json`)
        assert.equal(init.headers, undefined)

        return {
          status: 200,

          json: async () => ({ sourceSha, app: id })
        }
      }
    })

    assert.equal(requests.length, 2)
    assert.deepEqual(result, {
      id,
      sourceSha,
      deploymentId: 'production-deployment'
    })
  }
})

test('Cloudflare baseline rejects invalid deployment origins and mismatched source markers', async (t) => {
  const { cloudflareBaseline } =
    await import('../cloudflare-release-guidance.mjs')
  const { provider, methods, options } = cloudflareFixture(t)
  const validUrl = provider.url

  for (const url of [
    undefined,
    'http://abc12345.asyra-design.pages.dev',
    'https://abc12345.asyra-design.pages.dev.example.com',
    'https://abc12345.asyra-sim.pages.dev',
    `${validUrl}/unexpected`,
    `${validUrl}?query=value`,
    `${validUrl}#fragment`
  ]) {
    provider.url = url
    methods.length = 0
    await assert.rejects(
      cloudflareBaseline('asyra-design', options),
      /invalid provider deployment URL/
    )
    assert.equal(methods.length, 1)
  }

  provider.url = validUrl
  await assert.rejects(
    cloudflareBaseline('asyra-design', {
      ...options,

      request: async (url, init) => {
        const response = await options.request(url, init)

        if (String(url).endsWith('/deployment-version.json')) {
          return {
            status: 200,

            json: async () => ({
              app: 'asyra-design',
              sourceSha: 'f'.repeat(40)
            })
          }
        }

        return response
      }
    }),
    /Production marker differs from provider baseline/
  )
})

test('Cloudflare migration verifies the exact historical FieldScope deployment without permitting new aliases', async () => {
  const { cloudflareBaseline } =
    await import('../cloudflare-release-guidance.mjs')
  const id = 'asyra-fieldscope'
  const previous = 'a65d5be091668f09e9d2fa8bb979c1064d8f9a00'

  const read = (sha, app) =>
    cloudflareBaseline(id, {
      token: 'test-token',
      accountId: 'a'.repeat(32),

      request: async (url) =>
        url.includes('api.cloudflare.com')
          ? {
              ok: true,

              json: async () => ({
                success: true,
                result: {
                  name: id,
                  canonical_deployment: {
                    id: 'verified-production',
                    environment: 'production',
                    url: 'https://abc123.asyra-fieldscope.pages.dev',
                    latest_stage: { name: 'deploy', status: 'success' },
                    deployment_trigger: { metadata: { commit_hash: sha } }
                  }
                }
              })
            }
          : {
              status: 200,

              json: async () => ({ sourceSha: sha, app })
            }
    })

  assert.equal((await read(previous, 'fieldscope')).id, id)
  const { releaseRoots } = await import('../cloudflare-release-guidance.mjs')
  const root = 'apps/asyra-fieldscope'
  const current = { id, sourceSha: 'd'.repeat(40) }
  const baseline = { id, sourceSha: previous }
  const candidate = {
    sourceSha: current.sourceSha,
    deliveries: [{ id, baseline }]
  }

  assert.deepEqual(releaseRoots(id, [root], baseline), [
    root,
    'apps/fieldscope'
  ])
  assert.deepEqual(releaseRoots(id, [root], current, candidate), [
    root,
    'apps/fieldscope'
  ])
  assert.deepEqual(releaseRoots(id, [root], current), [root])
  await assert.rejects(read('a'.repeat(40), 'fieldscope'))
  await assert.rejects(read(previous, 'asyra-sim'))
})

test('a confirmed absent Cloudflare delivery records an initial release without inventing a predecessor', async (t) => {
  const { cloudflareGuidance } =
    await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  const options = {
    ...f.options,

    request: async () => ({
      status: 404,
      ok: false,

      json: async () => ({ success: false, errors: [{ code: 8000007 }] })
    })
  }
  const evidence = await cloudflareGuidance('prepare', 'asyra-design', options)

  assert.deepEqual(evidence.deliveries[0].baseline, {
    id: 'asyra-design',
    absent: true
  })
  assert.ok(
    evidence.deliveries[0].changes.includes('apps/asyra-design/package.json')
  )
  await cloudflareGuidance('check', 'asyra-design', options)
  await assert.rejects(
    cloudflareGuidance('check', 'asyra-design', {
      ...options,

      request: async () => ({ status: 403, ok: false })
    }),
    /read failed/
  )
})

test('initial Cloudflare admission accepts an empty project but rejects unverified deployment history', async (t) => {
  const { cloudflareGuidance } =
    await import('../cloudflare-release-guidance.mjs')
  const f = cloudflareFixture(t)
  let history = []

  const request = async (url) => ({
    ok: true,

    json: async () => ({
      success: true,
      result: url.endsWith('/deployments')
        ? history
        : { name: 'asyra-design', canonical_deployment: null }
    })
  })

  const options = { ...f.options, request }
  const candidate = await cloudflareGuidance('prepare', 'asyra-design', options)

  assert.equal(candidate.deliveries[0].baseline.absent, true)
  await cloudflareGuidance('check', 'asyra-design', options)
  history = [{ id: 'failed-attempt', latest_stage: { status: 'failure' } }]
  await assert.rejects(
    cloudflareGuidance('check', 'asyra-design', options),
    /history|deployment/i
  )
})
