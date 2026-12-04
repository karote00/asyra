import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import console from 'node:console'
import process from 'node:process'
import { promisify } from 'node:util'
import { readJson } from '../../../scripts/sdk-package.mjs'
import { verifyReactProduct } from './react-product.mjs'
import { openReleaseRegistry } from './local-registry.mjs'

const root = path.resolve(import.meta.dirname, '../../..')
const parent = path.join(root, 'tmp/sdk-release-trials')

await fs.mkdir(parent, { recursive: true })
const trial = await fs.mkdtemp(path.join(parent, 'trial-'))
const product = path.join(trial, 'product')

await fs.mkdir(product)
const registry = await openReleaseRegistry()
const env = {
  ...process.env,
  npm_config_userconfig: path.join(trial, '.npmrc'),
  npm_config_cache: path.join(trial, 'npm-cache'),
  npm_config_fetch_retries: '0',
  TMPDIR: trial
}

const run = async (command, args, cwd = root, overrides = {}) => {
  const result = await promisify(execFile)(command, args, {
    cwd,
    env: { ...env, ...overrides },
    maxBuffer: 4 * 1024 * 1024
  })

  return result.stdout
}

const release = (mode, group = 'design') =>
  run('yarn', ['release:sdk', group, mode, '--registry', registry.url])

const sources = ['sdk-components', 'design', 'simulation'].map((name) =>
  path.join(root, 'sdk', name, 'package.json')
)
const developmentManifests = await Promise.all(
  sources.map((file) => fs.readFile(file, 'utf8'))
)
const config = readJson(path.join(root, 'release-configs/sdk/design.json'))
// Exercise joint publication and resumption independently of today's release group.
const jointConfig = { packages: { ...config.requires, ...config.packages } }

const joint = (mode) =>
  run(process.execPath, [
    'fixtures/canvas/release/joint-release.mjs',
    trial,
    mode,
    registry.url
  ])

const design = '@asyra/design'
const canvas = '@asyra/sdk-components'

try {
  await fs.writeFile(
    path.join(trial, 'joint.json'),
    JSON.stringify(jointConfig)
  )
  await fs.writeFile(
    env.npm_config_userconfig,
    registry.url.replace('http:', '') + '/:_authToken=loopback-test\n'
  )
  await assert.rejects(
    release('--plan', 'simulation'),
    /Missing registry prerequisite/
  )
  await assert.rejects(release('--plan'), /Missing registry prerequisite/)
  const plan = await joint('--plan')

  assert.match(plan, /Pending @asyra\/sdk-components/)
  assert.match(plan, /Pending @asyra\/design/)
  assert.deepEqual(registry.writes, [])
  const directory = plan.match(/^Artifacts (.+)$/m)[1]
  const receipt = readJson(path.join(directory, 'release.json'))
  const artifacts = receipt.packages.map((pkg) =>
    path.join(directory, pkg.filename)
  )

  await assert.rejects(joint('--publish'), /403/)
  assert.deepEqual(registry.writes, [canvas, design])
  assert.deepEqual([...registry.packages.keys()], [canvas])
  assert.deepEqual(
    await Promise.all(sources.map((file) => fs.readFile(file, 'utf8'))),
    developmentManifests
  )

  const live = registry.packages.get(canvas).manifest.dist
  const integrity = live.integrity

  live.integrity = 'sha512-wrong'
  await assert.rejects(joint('--publish'), /Published bytes differ/)
  assert.deepEqual(registry.writes, [canvas, design])
  live.integrity = integrity
  const resumed = await joint('--publish')

  assert.match(resumed, /Verified @asyra\/sdk-components/)
  assert.match(resumed, /Published and verified @asyra\/design/)
  // Reuse the same Canvas in a Design-only release. Removing the simulated
  // Design entry leaves the registry in its state just before Design shipped.
  registry.packages.delete(design)
  const single = await release('--plan')

  assert.match(single, /Pending @asyra\/design/)
  assert.doesNotMatch(single, /Pending @asyra\/sdk-components/)
  const singleDirectory = single.match(/^Artifacts (.+)$/m)[1]
  const singleReceipt = readJson(path.join(singleDirectory, 'release.json'))

  assert.deepEqual(
    singleReceipt.packages.map((pkg) => pkg.name),
    [design]
  )
  const designArchive = path.join(
    singleDirectory,
    singleReceipt.packages[0].filename
  )

  assert.match(
    await release('--publish'),
    /Published and verified @asyra\/design/
  )
  await release('--publish')
  assert.deepEqual(registry.writes, [canvas, design, design, design])
  assert.equal(
    registry.packages.get(design).manifest.dependencies[canvas],
    config.requires[canvas]
  )
  await release('--publish', 'simulation')
  assert.deepEqual(registry.writes, [
    canvas,
    design,
    design,
    design,
    '@asyra/simulation'
  ])
  assert.deepEqual(
    await Promise.all(sources.map((file) => fs.readFile(file, 'utf8'))),
    developmentManifests
  )

  const restored = await verifyReactProduct({
    root,
    product,
    registry,
    run,
    artifacts: [artifacts[0], designArchive],
    designVersion: config.packages[design]
  })

  console.log(
    JSON.stringify(
      {
        registry: registry.url,
        writes: registry.writes,
        product,
        artifacts: [artifacts[0], designArchive],
        restored: JSON.parse(restored.trim().split('\n').at(-1))
      },
      null,
      2
    )
  )
} finally {
  await registry.close()
  await fs.rm(env.npm_config_userconfig, { force: true })
}
