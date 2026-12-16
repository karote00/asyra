import fs from 'node:fs'
import path from 'node:path'

export const dependencyFields = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies'
]

export function buildTaskFor(manifest) {
  return [
    'build:' + manifest.name.split('/').pop(),
    'react:build',
    'build'
  ].find((task) => manifest.scripts?.[task])
}

// A typed source export has no output archive. Require both the compiler
// contract and direct exports so an emitting build cannot silently disappear.
export function sourceExports(manifest) {
  const command = manifest.scripts?.[buildTaskFor(manifest)]

  if (!/^tsc(?: -p tsconfig(?:\.[a-z-]+)?\.json)? --noEmit$/.test(command)) {
    return []
  }

  const targets = Object.values(manifest.exports ?? {})

  if (
    !targets.length ||
    !targets.every(
      (target) =>
        typeof target === 'string' &&
        /^\.\/src\/(?:[\w-]+\/)*[\w-]+\.[cm]?tsx?$/.test(target)
    )
  ) {
    throw new Error(
      'A check-only workspace must expose typed source modules - ' +
        manifest.name
    )
  }

  return [...new Set(targets.map((target) => target.slice(2)))]
}

export function dependencySpecs(manifest) {
  return Object.assign({}, ...dependencyFields.map((field) => manifest[field]))
}

// Enumerate only Yarn workspaces. Standalone tools, release templates and test
// fixtures can have manifests without participating in the build.
export function workspaceCatalog(root) {
  const read = (file) =>
    JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))

  return collect(read, (group) =>
    fs
      .readdirSync(path.join(root, group), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => group + '/' + entry.name)
      .filter((dir) => fs.existsSync(path.join(root, dir, 'package.json')))
  )
}

export function catalogForFiles(files, read) {
  const dirs = files
    .filter((f) => /^[^/]+\/[^/]+\/package\.json$/.test(f))
    .map((f) => path.posix.dirname(f))

  return collect(
    (file) => JSON.parse(read(file)),
    (group) => dirs.filter((dir) => path.posix.dirname(dir) === group)
  )
}

function collect(read, children) {
  const manifest = read('package.json')
  const entries = []
  const names = new Set()

  for (const pattern of manifest.workspaces) {
    if (!/^[a-z0-9-]+(?:\/\*)?$/.test(pattern)) {
      throw new Error('Unsupported workspace pattern ' + pattern)
    }

    const group = pattern.split('/')[0]
    const directories = pattern.endsWith('/*') ? children(group) : [group]

    for (const dir of directories) {
      const data = read(dir + '/package.json')
      const { name, scripts = {}, contentOnly = false } = data
      const slug = dir.split('/').at(-1)

      if (
        !/^(?:@[a-z0-9-]+\/)?[a-z0-9-]+$/.test(name ?? '') ||
        !/^[a-z0-9-]+$/.test(slug) ||
        names.has(name)
      ) {
        throw new Error('Invalid or duplicate workspace ' + dir)
      }

      names.add(name)
      const buildTask = buildTaskFor(data)

      if (group !== 'create-app' && !contentOnly && !buildTask) {
        throw new Error(name + ' must declare a canonical build task')
      }

      entries.push({
        dir,
        group,
        slug,
        name,
        manifest: data,
        scripts,
        contentOnly,
        sourceExports: sourceExports(data),
        buildTask
      })
    }
  }

  for (const entry of entries) {
    entry.dependencies = Object.keys(dependencySpecs(entry.manifest)).filter(
      (name) => names.has(name) || name.startsWith('@asyra/')
    )
    if (
      entry.contentOnly &&
      (Object.keys(entry.scripts).length || entry.dependencies.length)
    ) {
      throw new Error(
        entry.name +
          ' content-only workspace cannot declare scripts or workspace dependencies'
      )
    }

    for (const name of entry.dependencies) {
      if (!names.has(name)) {
        throw new Error(entry.name + ' references unknown workspace ' + name)
      }
    }
  }

  return entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))
}

// These namespaces belong to the generated root script block. Product jobs
// invoke the qualified leaf tasks directly.
export function isWorkspaceShortcut(command, owners) {
  if (
    [
      'react:build',
      'build:sdk',
      'workspaces:sync',
      'workspaces:check'
    ].includes(command)
  ) {
    return true
  }

  const release = /^release:(create-app|full|sdk):([\w-]+)$/.exec(command)

  if (release) {
    return owners.has((release[1] === 'sdk' ? 'sdk/' : 'apps/') + release[2])
  }

  const match =
    /^(start|typecheck|create|lint|test(?::e2e)?|build):(sdk:)?([\w-]+)(?::ci)?$/.exec(
      command
    )

  if (!match) {
    return false
  }

  const [, action, sdk, slug] = match

  if (sdk) {
    return (
      ['build', 'typecheck', 'test', 'test:e2e', 'lint'].includes(action) &&
      owners.has('sdk/' + slug)
    )
  }

  return owners.has('apps/' + slug)
}
