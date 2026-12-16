import path from 'node:path'

export function validateWorkspace(workspace, packageName) {
  if (
    !workspace ||
    !path.isAbsolute(workspace.root ?? '') ||
    workspace.packageName !== packageName ||
    !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(workspace.runtime ?? '') ||
    !/^[-a-z0-9]+\.tsx?$/.test(workspace.entry ?? '') ||
    !Array.isArray(workspace.types?.files) ||
    !workspace.types.files.length ||
    workspace.types.files.some(
      (file) =>
        typeof file !== 'string' ||
        path.isAbsolute(file) ||
        file.split(/[\\/]/).includes('..') ||
        !/\.tsx?$/.test(file)
    ) ||
    !/^[-a-z0-9]+\.d\.ts$/.test(workspace.types.filename ?? '') ||
    typeof workspace.types.prepare !== 'function' ||
    typeof workspace.validate !== 'function'
  ) {
    throw new Error('Invalid workspace configuration for ' + packageName)
  }
}
