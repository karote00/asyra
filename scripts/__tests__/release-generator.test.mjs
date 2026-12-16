import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  readdirSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('template generation pins the selected Framework set and detects fixture drift', () => {
  mkdirSync(path.join(repositoryRoot, 'tmp'), { recursive: true })
  const fixtureRoot = mkdtempSync(
    path.join(repositoryRoot, 'tmp', 'release-template-generator-fixture-')
  )
  const appName = 'fixture-app'
  const appSource = path.join(fixtureRoot, 'apps', appName)
  const template = path.join(fixtureRoot, 'create-app', appName, 'template')
  const generatorPath = path.join(repositoryRoot, 'scripts/release-template.js')

  try {
    writeFileSync(
      path.join(fixtureRoot, 'package.json'),
      JSON.stringify({ devDependencies: { prettier: '3.2.5' } })
    )
    mkdirSync(path.join(fixtureRoot, 'release-configs'), { recursive: true })
    writeFileSync(
      path.join(fixtureRoot, 'release-configs', `${appName}.json`),
      JSON.stringify({
        src: `apps/${appName}`,
        dest: `create-app/${appName}/template`
      })
    )
    mkdirSync(path.join(fixtureRoot, 'packages', 'core'), { recursive: true })
    writeFileSync(
      path.join(fixtureRoot, 'packages', 'core', 'package.json'),
      JSON.stringify({ name: '@asyra/core', version: '1.2.4' })
    )
    mkdirSync(appSource, { recursive: true })
    writeFileSync(
      path.join(appSource, 'package.json'),
      JSON.stringify({
        name: appName,
        dependencies: { '@asyra/core': 'workspace:*' },
        scripts: { start: 'vite dev' }
      })
    )
    writeFileSync(path.join(appSource, 'README.md'), '# Fixture app\n')
    writeFileSync(
      path.join(appSource, '.env.example'),
      'APP_URL=http://localhost\n'
    )

    const runGenerator = (check = false) => {
      const run = spawnSync(
        process.execPath,
        [generatorPath, `--prod=${appName}`, ...(check ? ['--check'] : [])],
        { cwd: fixtureRoot, encoding: 'utf8' }
      )

      if (check) {
        assert.deepEqual(
          readdirSync(path.join(fixtureRoot, 'tmp')),
          [],
          'Check output must be removed after success or failure'
        )
      }

      return run
    }

    const generated = runGenerator()

    assert.equal(generated.status, 0, generated.stderr || generated.stdout)

    const manifestPath = path.join(template, 'package.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    assert.equal(manifest.dependencies['@asyra/core'], '1.2.4')
    assert.deepEqual(manifest.engines, { node: '24.x' })
    assert.equal(manifest.packageManager, 'yarn@4.3.1')
    assert.equal(manifest.scripts.start, 'vite dev')
    assert.doesNotMatch(
      JSON.stringify(manifest),
      /workspace:|(?:link|portal):/u
    )

    const frameworkManifestPath = path.join(
      fixtureRoot,
      'packages',
      'core',
      'package.json'
    )
    const frameworkManifest = JSON.parse(
      readFileSync(frameworkManifestPath, 'utf8')
    )

    frameworkManifest.version = '1.2.5'
    writeFileSync(
      frameworkManifestPath,
      `${JSON.stringify(frameworkManifest, null, 2)}\n`
    )
    const priorStageManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    assert.equal(priorStageManifest.dependencies['@asyra/core'], '1.2.4')
    assert.match(
      priorStageManifest.dependencies['@asyra/core'],
      /^\d+\.\d+\.\d+$/u
    )
    assert.deepEqual(priorStageManifest.engines, { node: '24.x' })
    assert.equal(priorStageManifest.packageManager, 'yarn@4.3.1')
    assert.equal(priorStageManifest.scripts.start, 'vite dev')
    assert.doesNotMatch(
      JSON.stringify(priorStageManifest),
      /workspace:|(?:link|portal):/u
    )

    const priorStageCheck = runGenerator(true)

    assert.notEqual(priorStageCheck.status, 0)
    assert.match(
      priorStageCheck.stderr + priorStageCheck.stdout,
      /Generated template is stale/u
    )

    const synchronized = runGenerator()

    assert.equal(
      synchronized.status,
      0,
      synchronized.stderr || synchronized.stdout
    )
    assert.equal(
      JSON.parse(readFileSync(manifestPath, 'utf8')).dependencies[
        '@asyra/core'
      ],
      '1.2.5'
    )
    const synchronizedCheck = runGenerator(true)

    assert.equal(
      synchronizedCheck.status,
      0,
      synchronizedCheck.stderr || synchronizedCheck.stdout
    )

    manifest.dependencies['@asyra/core'] = '1.2.3'
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    const stale = runGenerator(true)

    assert.notEqual(stale.status, 0)
    assert.match(stale.stderr + stale.stdout, /Generated template is stale/u)
  } finally {
    rmSync(fixtureRoot, { recursive: true, force: true })
  }
})
