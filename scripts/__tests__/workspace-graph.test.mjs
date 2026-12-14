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
      ...(manifest.devDependencies ?? {})
    }).filter((dependency) => manifests.has(dependency))
    const expectedDependencies = internalDependencies.flatMap((dependency) => {
      const dependencyManifest = manifests.get(dependency)

      return dependencyManifest.contentOnly
        ? []
        : [`${dependency}#${getBuildTask(dependencyManifest)}`]
    })

    assert.ok(turbo.tasks[taskName], `${taskName} must exist`)
    assert.deepEqual(
      turbo.tasks[taskName]?.dependsOn ?? [],
      expectedDependencies,
      `${taskName} must depend on the exact build task of each workspace dependency`
    )
  }
})
