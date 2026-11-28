import fs from 'node:fs'
import path from 'node:path'
import { resolveWorkspaceDependencyRange } from './workspace-versions.js'

export const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

export function sdkDirectory(root, name) {
  if (!/^@asyra\/[a-z][a-z0-9-]*$/.test(name)) {
    throw new Error('Invalid SDK package name: ' + name)
  }

  return path.join(root, 'sdk', name.slice('@asyra/'.length))
}

export function stageSdkPackage(source, destination, versions) {
  const manifest = readJson(path.join(source, 'package.json'))

  const resolveVersion = (name) => {
    const version = versions[name]

    if (!version) {
      throw new Error('Missing release version for ' + name)
    }

    return resolveWorkspaceDependencyRange({
      environment: 'release',
      dependencyVersion: version
    })
  }

  manifest.version = resolveVersion(manifest.name)
  delete manifest.devDependencies
  delete manifest.scripts
  for (const field of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies'
  ]) {
    const dependencies = manifest[field] ?? {}

    for (const [name, range] of Object.entries(dependencies)) {
      if (name.startsWith('@asyra/') || range.startsWith('workspace:')) {
        dependencies[name] = resolveVersion(name)
      }
    }
  }

  fs.mkdirSync(destination, { recursive: true })
  for (const file of new Set([...manifest.files, 'LICENSE', 'README.md'])) {
    const target = path.join(destination, file)

    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.cpSync(path.join(source, file), target, { recursive: true })
  }

  fs.writeFileSync(
    path.join(destination, 'package.json'),
    JSON.stringify(manifest, null, 2) + '\n'
  )

  return manifest
}
