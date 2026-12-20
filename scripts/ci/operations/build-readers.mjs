import { editorRead } from './editor-inputs.mjs'

export function manifestReaders({
  sources,
  inputs,
  imports,
  tool,
  parse,
  bindings,
  dir
}) {
  const manifests = (files) =>
    [...files].filter((f) => f.endsWith('/package.json'))

  const read = new Set(manifests(sources))

  if (!['node', 'vite'].includes(tool)) {
    return [...read]
  }

  const roots = new Set(
    [...sources].filter((file) =>
      tool === 'vite'
        ? /\/(?:vite(?:\.[\w-]+)*|postcss|tailwind)\.config\.\w+$/.test(file)
        : file === dir + '/build.mjs' || file.startsWith(dir + '/build-inputs/')
    )
  )

  for (const file of roots) {
    for (const dep of imports.get(file) ?? []) {
      roots.add(dep)
    }

    if (!/\.[cm]?[jt]sx?$/.test(file)) {
      continue
    }

    const info = parse(file)

    if (
      [...info.reads, ...info.relative, ...(info.modules ?? [])].some(
        (name) => name === 'package.json' || name.endsWith('/package.json')
      )
    ) {
      return manifests(inputs)
    }

    for (const expression of info.computedReads) {
      const declared = bindings[file]

      if (declared?.runtime?.read?.[expression] === 'scratch') {
        continue
      }

      const known =
        tool === 'node' ? editorRead(file, expression, dir) : undefined

      if (!known) {
        return manifests(inputs)
      }

      for (const manifest of known) {
        read.add(manifest)
      }
    }
  }

  return [...read]
}
