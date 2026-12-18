import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readJSON = (relativePath) =>
  JSON.parse(fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8'))

const getBuildTask = (manifest) => {
  const packageBuildTask = `build:${manifest.name.split('/').pop()}`
  const task = [packageBuildTask, 'react:build', 'build'].find(
    (candidate) => manifest.scripts?.[candidate]
  )

  assert.ok(task, `${manifest.name} must declare a canonical build task`)

  return task
}

const getWorkspaceManifests = () => {
  const rootManifest = readJSON('package.json')
  const manifests = new Map()

  for (const pattern of rootManifest.workspaces) {
    if (pattern === 'create-app/*') {
      continue
    }

    if (!pattern.endsWith('/*')) {
      const manifest = readJSON(`${pattern}/package.json`)

      manifests.set(manifest.name, manifest)
      continue
    }

    const baseDirectory = path.join(repositoryRoot, pattern.replace('/*', ''))

    for (const entry of fs.readdirSync(baseDirectory, {
      withFileTypes: true
    })) {
      if (!entry.isDirectory()) {
        continue
      }

      const manifestPath = path.join(baseDirectory, entry.name, 'package.json')

      if (!fs.existsSync(manifestPath)) {
        continue
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))

      manifests.set(manifest.name, manifest)
    }
  }

  return manifests
}

test('Turbo uses exact workspace task relationships generated from manifests', () => {
  const manifests = getWorkspaceManifests()
  const turbo = readJSON('turbo.json')

  assert.deepEqual(turbo.globalEnv, [
    'APP_URL',
    'COLLABORATION_WS_HOST',
    'COLLABORATION_WS_PORT',
    'VITE_COLLABORATION_WS_URL'
  ])

  for (const [packageName, manifest] of manifests) {
    if (manifest.contentOnly) {
      assert.equal(manifest.scripts, undefined)
      assert.ok(
        !Object.keys(turbo.tasks).some((key) =>
          key.startsWith(`${packageName}#`)
        )
      )
      continue
    }

    const buildTask = getBuildTask(manifest)
    const taskName = `${packageName}#${buildTask}`
    const internalDependencies = Object.keys({
      ...(manifest.dependencies ?? {}),
      ...(manifest.devDependencies ?? {}),
      ...(manifest.peerDependencies ?? {}),
      ...(manifest.optionalDependencies ?? {})
    }).filter((dependency) => manifests.has(dependency))
    const expectedDependencies = internalDependencies.flatMap((dependency) => {
      const dependencyManifest = manifests.get(dependency)

      return dependencyManifest.contentOnly
        ? []
        : [`${dependency}#${getBuildTask(dependencyManifest)}`]
    })

    assert.ok(turbo.tasks[taskName], `${taskName} must exist`)
    if (manifest.scripts[buildTask] === 'tsc --noEmit') {
      assert.deepEqual(turbo.tasks[taskName].outputs, [])
    }

    assert.deepEqual(
      turbo.tasks[taskName]?.dependsOn ?? [],
      expectedDependencies,
      `${taskName} must depend on the exact build task of each workspace dependency`
    )
  }
})

test('root scripts address every application, experiment, SDK and local generator', () => {
  const { scripts } = readJSON('package.json')

  for (const group of ['apps', 'experiments', 'sdk', 'create-app']) {
    const tasks = []

    for (const item of fs.readdirSync(path.join(repositoryRoot, group), {
      withFileTypes: true
    })) {
      if (!item.isDirectory()) {
        continue
      }

      const slug = item.name
      const dir = group + '/' + slug

      if (!fs.existsSync(path.join(repositoryRoot, dir, 'package.json'))) {
        continue
      }

      const manifest = readJSON(dir + '/package.json')

      if (group === 'create-app') {
        assert.equal(
          scripts['release:full:' + slug],
          'node scripts/release-full.js --prod=' + slug
        )
        assert.equal(
          scripts['release:create-app:' + slug],
          'node scripts/release-create-app.js --prod=' + slug
        )
        assert.equal(scripts['create:' + slug], 'node ' + dir + '/bin/index.js')
        assert.ok(fs.existsSync(path.join(repositoryRoot, dir, 'bin/index.js')))
        continue
      }

      const qualified = manifest.name + '#' + getBuildTask(manifest)

      tasks.push(qualified)
      const target = (group === 'sdk' ? 'sdk:' : '') + slug

      assert.equal(
        scripts['build:' + target],
        'yarn gen:turbo:check && turbo run ' + qualified
      )
      const owner = 'yarn workspace ' + manifest.name + ' '

      if (group === 'sdk') {
        if (!manifest.private) {
          assert.ok(
            readJSON('release-configs/sdk/' + slug + '.json').packages[
              manifest.name
            ]
          )
          assert.equal(
            scripts['release:sdk:' + slug],
            'node scripts/release-sdk.mjs ' + slug
          )
        } else {
          assert.equal(scripts['release:sdk:' + slug], undefined)
        }

        for (const [key, task] of [
          ['test:e2e:sdk:' + slug, 'test:e2e:consumer'],
          ['test:sdk:' + slug, 'test:local'],
          ['test:sdk:' + slug + ':ci', 'test:ci'],
          ['typecheck:sdk:' + slug, 'typecheck'],
          ['lint:sdk:' + slug, 'lint']
        ]) {
          assert.equal(
            scripts[key],
            manifest.scripts[task] ? owner + task : undefined
          )
        }

        continue
      }

      for (const [key, task] of Object.entries({
        ['start:' + slug]: manifest.scripts.dev ? 'dev' : 'start',
        ['typecheck:' + slug]: 'typecheck',
        ['test:' + slug]: 'test:local',
        ['test:' + slug + ':ci']: 'test:ci',
        ['test:e2e:' + slug]: 'test:e2e',
        ...(manifest.scripts['test:e2e:ci']
          ? { ['test:e2e:' + slug + ':ci']: 'test:e2e:ci' }
          : {})
      })) {
        assert.ok(manifest.scripts[task], dir + ' ' + task)
        assert.equal(scripts[key], owner + task)
      }

      assert.equal(
        scripts['lint:' + slug],
        manifest.scripts.lint ? owner + 'lint' : 'yarn eslint ' + dir
      )
    }

    if (group === 'experiments') {
      const products = scripts['react:build'].split(' ')

      for (const task of tasks) {
        assert.ok(!products.includes(task), task)
      }

      continue
    }

    if (tasks.length) {
      const command = scripts[group === 'apps' ? 'react:build' : 'build:sdk']

      assert.deepEqual(
        command.split('turbo run ')[1].split(' ').sort(),
        tasks.sort()
      )
    }
  }
})

test('typed SDK entries resolve for every workspace including source-only modules', () => {
  const sdks = fs
    .readdirSync(path.join(repositoryRoot, 'sdk'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())

  assert.ok(sdks.length)
  for (const { name } of sdks) {
    const dir = 'sdk/' + name
    const manifest = readJSON(dir + '/package.json')
    const targets = Object.values(manifest.exports)

    assert.ok(targets.length)
    const declared = []

    for (const target of targets) {
      if (typeof target === 'string') {
        assert.match(target, /^\.\/src\/(?:[\w-]+\/)*[\w-]+\.ts$/)
        assert.ok(fs.existsSync(path.join(repositoryRoot, dir, target)), target)
        if (!target.slice(6).includes('/')) {
          declared.push(target.slice(6))
        }
      } else if (target.types) {
        declared.push(
          target.types.replace(/^\.\/dist\//, '').replace(/\.d\.ts$/, '.ts')
        )
      }
    }

    if (manifest.private) {
      // Source workspaces can also keep implementation modules beside their entry.
      assert.ok(declared.includes('index.ts'))
      continue
    }

    const sources = fs
      .readdirSync(path.join(repositoryRoot, dir, 'src'), {
        withFileTypes: true
      })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      .map((entry) => entry.name)

    assert.deepEqual(sources.sort(), declared.sort(), name)
  }
})
