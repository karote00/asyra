import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { FRAMEWORK_RELEASE_PACKAGE_NAMES } from '../framework-release-packages.js'
import { validateFrameworkReleaseRecords } from '../release-records.js'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readManifest = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8'))

const versionFamilyOf = (version) => version.split('.').slice(0, 2).join('.')

const identityOf = ({ name, version }) => ({ name, version })

const inventoryFixture = (t) => {
  const parent = path.join(repositoryRoot, 'tmp')

  fs.mkdirSync(parent, { recursive: true })
  const fixture = fs.mkdtempSync(path.join(parent, 'release-records-'))

  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }))
  const files = [
    'package.json',
    'apps/asyra-design/package.json',
    'create-app/asyra-design/package.json',
    '.changeset/config.json',
    ...FRAMEWORK_RELEASE_PACKAGE_NAMES.map(
      (name) => 'packages/' + name.slice('@asyra/'.length) + '/package.json'
    )
  ]

  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(fixture, file)), { recursive: true })
    fs.writeFileSync(
      path.join(fixture, file),
      fs.readFileSync(path.join(repositoryRoot, file))
    )
  }

  return fixture
}

test('release inventory does not require documentation or completed plans', (t) => {
  const fixture = inventoryFixture(t)

  assert.equal(
    validateFrameworkReleaseRecords({ repositoryRoot: fixture }).status,
    'PASS'
  )
})

test('release inventory rejects patch drift even for an independent Framework package', (t) => {
  const fixture = inventoryFixture(t)
  const file = path.join(fixture, 'packages/ai-agent-runtime/package.json')
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  const [major, minor, patch] = readManifest(
    'packages/core/package.json'
  ).version.split('.')

  manifest.version = [major, minor, Number(patch) + 1].join('.')
  fs.writeFileSync(file, JSON.stringify(manifest))
  assert.throws(
    () => validateFrameworkReleaseRecords({ repositoryRoot: fixture }),
    /Framework packages must share one exact version/
  )
})

test('release records derive Framework and excluded-owner versions from manifests', () => {
  const result = validateFrameworkReleaseRecords({ repositoryRoot })
  const pendingChangesets = fs
    .readdirSync(path.join(repositoryRoot, '.changeset'))
    .filter((entry) => entry.endsWith('.md') && entry !== 'README.md')
    .sort()

  assert.equal(result.status, 'PASS')
  assert.equal(result.packages.length, 19)
  assert.deepEqual(
    result.packageVersions,
    Object.fromEntries(
      result.packages.map((record) => [
        record.name,
        readManifest(
          `packages/${record.name.slice('@asyra/'.length)}/package.json`
        ).version
      ])
    )
  )
  assert.deepEqual(
    new Set(result.packages.map((record) => versionFamilyOf(record.version))),
    new Set([result.releaseFamily])
  )
  assert.deepEqual(result.releaseVersions, [result.packages[0].version])
  assert.deepEqual(result.excludedVersions, {
    root: identityOf(readManifest('package.json')),
    privateApp: identityOf(readManifest('apps/asyra-design/package.json')),
    createApp: identityOf(readManifest('create-app/asyra-design/package.json'))
  })
  assert.deepEqual(result.pendingChangesets, pendingChangesets)
  assert.equal(result.releaseDecision, 'PENDING')
  assert.equal(result.publicationAuthorized, false)
})
