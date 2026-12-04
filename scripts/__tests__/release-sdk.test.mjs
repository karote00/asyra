import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { readSdkRelease, releaseSdk } from '../release-sdk.mjs'
import { readJson, stageSdkPackage } from '../sdk-package.mjs'

const root = path.resolve(import.meta.dirname, '../..')

test('Design and Simulation releases target their own SDK and pin the published Canvas prerequisite', () => {
  const design = readSdkRelease(root, 'design')

  assert.deepEqual(
    design.ordered.map((pkg) => pkg.name),
    ['@asyra/design']
  )
  assert.deepEqual(design.config.requires, {
    '@asyra/sdk-components': readJson(
      path.join(root, 'sdk/sdk-components/package.json')
    ).version
  })
  assert.equal(
    design.config.packages['@asyra/design'],
    design.ordered[0].version
  )
  const simulation = readSdkRelease(root, 'simulation')

  assert.deepEqual(
    simulation.ordered.map((pkg) => pkg.name),
    ['@asyra/simulation']
  )
  assert.ok(simulation.config.requires['@asyra/sdk-components'])
  assert.throws(() => releaseSdk(root, ['design']), /Usage:/)
  assert.throws(
    () => releaseSdk(root, ['design', '--plan', '--publish']),
    /Usage:/
  )
  assert.throws(() => readSdkRelease(root, '../design'), /named SDK/)
})

test('publication assigns each requested version before packing and preserves development manifests', (t) => {
  const parent = path.join(root, 'tmp')

  fs.mkdirSync(parent, { recursive: true })
  const temp = fs.mkdtempSync(path.join(parent, 'sdk-versions-'))

  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  const source = path.join(temp, 'source')

  fs.mkdirSync(source)
  for (const file of ['LICENSE', 'README.md', 'index.js']) {
    fs.writeFileSync(path.join(source, file), '')
  }

  const manifest = {
    name: '@asyra/design',
    version: '0.0.1',
    files: ['index.js'],
    dependencies: { '@asyra/sdk-components': 'workspace:*' },
    devDependencies: { '@asyra/private': 'workspace:*' },
    peerDependencies: { react: '^19.0.0' }
  }

  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify(manifest))
  const stage = path.join(temp, 'stage')
  const versions = {
    '@asyra/design': '2.0.0',
    '@asyra/sdk-components': '1.2.3'
  }

  assert.throws(
    () => stageSdkPackage(source, stage, { '@asyra/design': '2.0.0' }),
    /Missing release version/
  )
  stageSdkPackage(source, stage, versions)
  const packed = readJson(path.join(stage, 'package.json'))

  assert.equal(packed.version, '2.0.0')
  assert.deepEqual(packed.dependencies, { '@asyra/sdk-components': '1.2.3' })
  assert.deepEqual(packed.peerDependencies, manifest.peerDependencies)
  assert.equal(packed.devDependencies, undefined)
  assert.deepEqual(readJson(path.join(source, 'package.json')), manifest)
})
