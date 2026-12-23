import { buildTaskFor, sourceExports } from '../../workspace-catalog.mjs'

export function bundleView(operation) {
  return operation.runner === 'build' && operation.tool !== 'tsc'
}

// Only package resolution reads this view. Script consumers retain the
// original file. Preserve insertion order because export conditions are ordered.
export function moduleManifest(text, build = false) {
  const manifest = JSON.parse(text)

  // A bundler can observe the build command and its lifecycle hooks.
  // Only use this view when no user code reads the manifest directly.
  if (build) {
    if (manifest.scripts) {
      manifest.scripts = Object.fromEntries(
        Object.entries(manifest.scripts).filter(
          ([key]) => !/^test(?::|$)/.test(key)
        )
      )
    }

    return JSON.stringify(manifest)
  }

  // A check-only workspace is mounted directly from typed source.
  if (manifest.name && sourceExports(manifest).length) {
    const task = buildTaskFor(manifest)

    manifest.scripts = { [task]: manifest.scripts[task] }
  } else {
    delete manifest.scripts
  }

  return JSON.stringify(manifest)
}
