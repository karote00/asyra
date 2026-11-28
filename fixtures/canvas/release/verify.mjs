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

const sources = ['canvas', 'design', 'simulation'].map((name) =>
  path.join(root, 'sdk', name, 'package.json')
)
const developmentManifests = await Promise.all(
  sources.map((file) => fs.readFile(file, 'utf8'))
)
const config = readJson(path.join(root, 'release-configs/sdk/design.json'))
const design = '@asyra/design'
const canvas = '@asyra/canvas'

try {
  await fs.writeFile(
    env.npm_config_userconfig,
    registry.url.replace('http:', '') + '/:_authToken=loopback-test\n'
  )
  await assert.rejects(
    release('--plan', 'simulation'),
    /Missing registry prerequisite/
  )
  const plan = await release('--plan')

  assert.match(plan, /Pending @asyra\/canvas/)
  assert.match(plan, /Pending @asyra\/design/)
  assert.deepEqual(registry.writes, [])
  const directory = plan.match(/^Artifacts (.+)$/m)[1]
  const receipt = readJson(path.join(directory, 'release.json'))
  const artifacts = receipt.packages.map((pkg) =>
    path.join(directory, pkg.filename)
  )

  await assert.rejects(release('--publish'), /403/)
  assert.deepEqual(registry.writes, [canvas, design])
  assert.deepEqual([...registry.packages.keys()], [canvas])
  assert.deepEqual(
    await Promise.all(sources.map((file) => fs.readFile(file, 'utf8'))),
    developmentManifests
  )

  const live = registry.packages.get(canvas).manifest.dist
  const integrity = live.integrity

  live.integrity = 'sha512-wrong'
  await assert.rejects(release('--publish'), /Published bytes differ/)
  assert.deepEqual(registry.writes, [canvas, design])
  live.integrity = integrity
  const resumed = await release('--publish')

  assert.match(resumed, /Verified @asyra\/canvas/)
  assert.match(resumed, /Published and verified @asyra\/design/)
  await release('--publish')
  assert.deepEqual(registry.writes, [canvas, design, design])
  assert.equal(
    registry.packages.get(design).manifest.dependencies[canvas],
    config.packages[canvas]
  )
  await release('--publish', 'simulation')
  assert.deepEqual(registry.writes, [
    canvas,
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
    artifacts,
    designVersion: config.packages[design]
  })

  console.log(
    JSON.stringify(
      {
        registry: registry.url,
        writes: registry.writes,
        product,
        artifacts,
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
