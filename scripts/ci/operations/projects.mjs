import { posix as path } from 'node:path'
import ts from 'typescript'
import { snapshotBoundary } from './boundary.mjs'

// Only file names and project configurations may participate in discovery.
// Reading ts.sys here would silently use the new checkout for the old tree.
export function projectFiles(
  files,
  read,
  forbidden = snapshotBoundary(files, read)
) {
  const names = new Set(files)
  const tree = new Map()
  const cached = new Map()

  const normalize = (file) => path.relative('/', path.resolve('/', file))

  for (const file of files) {
    if (
      file.includes('\\') ||
      file.includes('\0') ||
      file.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      throw new Error('Invalid path - ' + file)
    }

    let current = file

    while (current !== '.') {
      const parent = path.dirname(current)
      const key = parent === '.' ? '' : parent

      if (!tree.has(key)) {
        tree.set(key, { files: [], directories: [] })
      }

      const entry = tree.get(key)
      const folder = current !== file

      if (folder && entry.directories.includes(path.basename(current))) {
        break
      }

      entry[folder ? 'directories' : 'files'].push(path.basename(current))
      current = parent
    }
  }

  return function resolve(config) {
    if (cached.has(config)) {
      return cached.get(config)
    }

    if (!names.has(config) || forbidden(config)) {
      throw new Error('Missing project - ' + config)
    }

    const configs = new Set()

    const fail = (err) => {
      throw new Error(
        'Invalid project - ' +
          config +
          ' - ' +
          ts.flattenDiagnosticMessageText(err.messageText, ' ')
      )
    }

    const host = {
      useCaseSensitiveFileNames: true,

      getCurrentDirectory: () => '/',

      onUnRecoverableConfigFileDiagnostic: fail,

      fileExists: (f) => names.has(normalize(f)),

      directoryExists: (f) => tree.has(normalize(f)),

      readFile(f) {
        const file = normalize(f)

        if (!names.has(file)) {
          return
        }

        if (forbidden(file)) {
          throw new Error('Forbidden project config - ' + file)
        }

        configs.add(file)

        return read(file)
      },

      readDirectory: (root, extensions, exclude, include, depth) =>
        ts.matchFiles(
          root,
          extensions,
          exclude,
          include,
          true,
          '/',
          depth,
          (dir) => tree.get(normalize(dir)) ?? { files: [], directories: [] },
          (f) => f
        )
    }
    const result = ts.getParsedCommandLineOfConfigFile('/' + config, {}, host)

    if (result.errors.length) {
      fail(result.errors[0])
    }

    const roots = result.fileNames.map(normalize).sort()

    for (const file of roots) {
      if (forbidden(file) || /\.(?:manual|profile)\.test\./.test(file)) {
        throw new Error('Forbidden project input - ' + file)
      }

      if (!names.has(file)) {
        throw new Error('Missing project input - ' + file)
      }
    }

    if (
      !roots.length ||
      new Set(roots).size !== roots.length ||
      result.projectReferences?.length
    ) {
      throw new Error('Unresolved project - ' + config)
    }

    const project = Object.freeze({
      roots: Object.freeze(roots),
      configs: Object.freeze([...configs].sort()),
      emit: !result.options.noEmit,
      outDir: result.options.outDir && normalize(result.options.outDir)
    })

    cached.set(config, project)

    return project
  }
}
