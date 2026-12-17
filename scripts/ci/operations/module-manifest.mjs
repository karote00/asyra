import { buildTaskFor, sourceExports } from '../../workspace-catalog.mjs'

// Only package resolution reads this view. Script consumers retain the
// original file. Preserve insertion order because export conditions are ordered.
export function moduleManifest(text) {
  const manifest = JSON.parse(text)

  // A check-only workspace is mounted directly from typed source.
  if (manifest.name && sourceExports(manifest).length) {
    const task = buildTaskFor(manifest)

    manifest.scripts = { [task]: manifest.scripts[task] }
  } else {
    delete manifest.scripts
  }

  return JSON.stringify(manifest)
}
