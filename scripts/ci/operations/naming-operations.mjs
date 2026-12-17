import { posix as path } from 'node:path'
import { identityManifest, identifierSource } from '../naming/identity.mjs'
import { requiredCopy } from '../naming/copy.mjs'
import { snapshotBoundary } from './boundary.mjs'

const manifestName = 'package.json'

function namingContext(files, json) {
  const rootManifest = { name: json(manifestName).name }
  const referenceAppManifest = {
    name: json('apps/asyra-design/package.json').name
  }
  const publicNames = new Set()

  for (const file of files.filter(identityManifest)) {
    const manifest = json(file)

    if (manifest.name) {
      publicNames.add(manifest.name)
    }

    for (const name of Object.keys(manifest.bin ?? {})) {
      publicNames.add(name)
    }
  }

  return {
    rootManifest,
    referenceAppManifest,
    manifests: [...publicNames].sort().map((name) => ({ name }))
  }
}

export function owningManifest(file, names) {
  for (let dir = path.dirname(file); dir !== '.'; dir = path.dirname(dir)) {
    const candidate = dir + '/package.json'

    if (names.has(candidate)) {
      return candidate
    }
  }
}

export function* namingOperations({
  files,
  read,
  forbidden = snapshotBoundary(files, read),
  names = new Set(files)
}) {
  const cache = new Map()

  function json(file) {
    if (!cache.has(file)) {
      cache.set(file, JSON.parse(read(file)))
    }

    return cache.get(file)
  }

  const eligible = files.filter(
    (file) => path.basename(file) !== '.gitignore' && !forbidden(file)
  )
  const identity = namingContext(eligible, json)
  const subjects = new Set(eligible)

  for (const file of requiredCopy) {
    if (!subjects.has(file)) {
      throw new Error('Missing required public surface - ' + file)
    }
  }

  for (const file of eligible) {
    const manifest = owningManifest(file, names)
    const namingInputs = [
      'scripts/ci/naming/text.mjs',
      'scripts/ci/naming/identity.mjs',
      'scripts/ci/naming/copy.mjs',
      'scripts/ci/naming/display.mjs',
      'scripts/ci/operations/check-name.mjs'
    ]
    const naming = identifierSource(file)
      ? { ...identity }
      : {
          rootManifest: identity.rootManifest,
          referenceAppManifest: identity.referenceAppManifest,
          manifests: []
        }

    if (/^fixtures\/app-update-text-[^/]+\/evidence\//.test(file)) {
      const pinned =
        'scripts/__tests__/fixtures/retained-app-update-evidence.json'

      naming.retained = json(pinned)[file] ?? null
    }

    yield {
      id: 'naming:' + file,
      owner: manifest ? path.dirname(manifest) : '.',
      runner: 'naming',
      events: ['local', 'pr', 'main', 'weekly'],
      args: [file],
      context: naming,
      inputs: [...new Set([file, ...namingInputs])],
      tools: [],
      cwd: '.'
    }
  }
}
