import { posix as path } from 'node:path'
import { workspaceProviders } from './providers.mjs'
import { snapshotBoundary } from './boundary.mjs'
import { lintSource, consumers } from '../lint-files.mjs'
import { namingOperations, owningManifest } from './naming-operations.mjs'
import {
  extractInternalImports,
  resolveWorkspaceImport
} from '../dependency-source.mjs'

const events = ['local', 'pr', 'main', 'weekly']
const manifestName = 'package.json'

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

  const result = []

  for (const naming of namingOperations({ files, read, forbidden, names })) {
    const [file] = naming.args

    result.push(naming)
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
