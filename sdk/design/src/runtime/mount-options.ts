import type { WorkspaceOptions } from '../types/editor.js'

type Options = WorkspaceOptions<string>

// Option records are flat maps or lists. Callbacks, documents and extension
// definitions keep reference identity even when a host recreates their wrapper.
function sameEntries(a?: object, b?: object) {
  if (a === b) {
    return true
  }

  const entries = Object.entries(a ?? {})

  return (
    entries.length === Object.keys(b ?? {}).length &&
    entries.every(
      ([key, value]) =>
        b && Object.hasOwn(b, key) && Reflect.get(b, key) === value
    )
  )
}

export function sameCatalog(a?: Options, b?: Options) {
  return (
    sameEntries(a?.extensions, b?.extensions) &&
    sameEntries(a?.actions, b?.actions) &&
    sameEntries(a?.ui, b?.ui)
  )
}

export function sameMountOptions(a: Options, b: Options) {
  return (
    a.customization === b.customization &&
    a.factory === b.factory &&
    a.document === b.document &&
    a.storageKey === b.storageKey &&
    a.hideUI === b.hideUI &&
    sameEntries(a.collaboration, b.collaboration) &&
    sameEntries(a.panels, b.panels) &&
    sameEntries(a.moveUITo, b.moveUITo) &&
    sameEntries(a.disabledFeatures, b.disabledFeatures) &&
    (a.toolbar === b.toolbar ||
      (Array.isArray(a.toolbar) &&
        Array.isArray(b.toolbar) &&
        sameEntries(a.toolbar, b.toolbar))) &&
    sameCatalog(a, b)
  )
}
