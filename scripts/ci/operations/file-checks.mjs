import { posix as path } from 'node:path'
import { workspaceProviders } from './providers.mjs'
import { snapshotBoundary } from './boundary.mjs'
import { lintSource, consumers } from '../lint-files.mjs'
import { identityManifest, identifierSource } from '../naming/identity.mjs'
import { requiredCopy } from '../naming/copy.mjs'
import {
  extractInternalImports,
  resolveWorkspaceImport
} from '../dependency-source.mjs'

const events = ['local', 'pr', 'main', 'weekly']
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

function dependencyContext(file, manifest, workspaces, imports) {
  const {
    name: workspaceName,
    dependencies,
    peerDependencies,
    devDependencies,
    files = []
  } = manifest

  if (path.basename(file) === manifestName) {
    return {
      workspaceName,
      self: [dependencies, peerDependencies, devDependencies].some((group) =>
        Object.hasOwn(group ?? {}, workspaceName)
      )
    }
  }

  const relatives = imports(file)
  const imported = new Set(
    relatives
      .map((specifier) => resolveWorkspaceImport(specifier, workspaces.keys()))
      .filter(Boolean)
  )

  const used = (group) =>
    Object.keys(group ?? {})
      .filter((name) => imported.has(name))
      .sort()

  return {
    workspaceName,
    workspaceNames: [...imported].sort(),
    dependencies: used({ ...dependencies, ...peerDependencies }),
    devDependencies: used(devDependencies),
    packedFiles: files
  }
}

function owningManifest(file, names) {
  for (let dir = path.dirname(file); dir !== '.'; dir = path.dirname(dir)) {
    const candidate = dir + '/package.json'

    if (names.has(candidate)) {
      return candidate
    }
  }
}

function lintInputs(file) {
  const dir = consumers.find((owner) => file.startsWith(owner + '/'))
  const rules = dir
    ? ['scripts/eslint-readability.mjs', dir + '/.prettierrc']
    : ['scripts/eslint-readability.mjs', '.prettierrc']

  return [
    'scripts/ci/lint-rules.mjs',
    'scripts/ci/lint-files.mjs',
    '.editorconfig',
    ...rules
  ]
}

export function dependencySubjects(files, providers, forbidden) {
  const names = new Set(files)
  const manifests = new Set([...providers.values()].map((w) => w.manifest))
  const subjects = new Map()

  for (const file of files) {
    if (forbidden(file)) {
      continue
    }

    const manifest = owningManifest(file, names)

    if (!manifests.has(manifest)) {
      continue
    }

    if (
      file !== manifest &&
      (!/\.[cm]?[jt]sx?$/.test(file) ||
        file
          .split('/')
          .some(
            (part) =>
              part.startsWith('.') || ['node_modules', 'dist'].includes(part)
          ))
    ) {
      continue
    }

    subjects.set(file, manifest)
  }

  return subjects
}

export function fileChecks({
  files,
  read,
  forbidden = snapshotBoundary(files, read),
  imports = (file) => extractInternalImports(read(file), file),
  providers = workspaceProviders(new Set(files), read),
  subjects = dependencySubjects(files, providers, forbidden)
}) {
  const names = new Set(files)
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
  const result = []

  for (const file of requiredCopy) {
    if (!names.has(file)) {
      throw new Error('Missing required public surface - ' + file)
    }
  }

  for (const file of eligible) {
    const manifest = owningManifest(file, names)
    const owner = manifest ? path.dirname(manifest) : '.'

    function add(runner, context, inputs, tools = []) {
      result.push({
        id: runner + ':' + file,
        owner,
        runner,
        events,
        args: [file],
        context,
        inputs: [...new Set([file, ...inputs])],
        tools,
        cwd: '.'
      })
    }

    if (lintSource(file)) {
      add('eslint', {}, lintInputs(file), [
        'eslint',
        'typescript-eslint',
        'typescript',
        '@eslint/js',
        'eslint-plugin-prettier',
        'prettier',
        'eslint-config-prettier',
        '@stylistic/eslint-plugin'
      ])
    }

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

    add('naming', naming, namingInputs)
    if (!subjects.has(file)) {
      continue
    }

    add(
      'dependency',
      dependencyContext(file, json(manifest), providers, imports),
      [
        'scripts/ci/dependency-source.mjs',
        'scripts/ci/operations/check-file.mjs'
      ],
      ['typescript']
    )
  }

  return result
}
