import yaml from 'js-yaml'
import { digest } from './identity.mjs'

export const protocol = (range) =>
  range.includes(':') ? range : 'npm:' + range

const permitted = /^(?:npm:|workspace:|patch:)/

export function lockedPackages(text, resolutions) {
  const data = yaml.safeLoad(text)
  const index = new Map()
  const hashes = new Map()

  for (const [group, entry] of Object.entries(data)) {
    if (group === '__metadata') {
      continue
    }

    if (!entry?.resolution) {
      throw new Error('Invalid lock row - ' + group)
    }

    for (const descriptor of group.split(', ')) {
      if (index.has(descriptor)) {
        throw new Error('Duplicate lock descriptor - ' + descriptor)
      }

      index.set(descriptor, entry)
    }

    hashes.set(entry, digest(entry))
  }

  function resolve(name, range) {
    const override = resolutions[name + '@' + range] ?? resolutions[name]
    const effective = override ? protocol(override) : range

    if (!permitted.test(effective)) {
      throw new Error('Unsupported installation protocol - ' + effective)
    }

    const descriptor = name + '@' + effective
    const patch =
      name +
      '@patch:' +
      name +
      '@' +
      encodeURIComponent(effective) +
      '#optional!builtin<compat/' +
      name +
      '>'
    const entry = index.get(descriptor)

    if (!entry) {
      throw new Error('Missing lock descriptor - ' + descriptor)
    }

    return { descriptor, entry, patch: index.get(patch), override }
  }

  function project(roots, peer) {
    const seen = new Map()
    const replacements = {}
    const patches = new Set()
    const peers = {}

    function visit(name, range) {
      const { descriptor, entry, patch, override } = resolve(name, range)

      if (override) {
        replacements[name + '@' + range] = override
      }

      if (seen.has(descriptor)) {
        return
      }

      seen.set(descriptor, hashes.get(entry))
      if (patch) {
        seen.set(patch.resolution, hashes.get(patch))
      }

      if (range.startsWith('patch:')) {
        const [base, file] = range.slice(6).split('#')

        if (
          !base.startsWith(name + '@') ||
          !/^~\u002f\.yarn\/patches\/[\w.-]+\.patch$/.test(file)
        ) {
          throw new Error('Invalid source patch - ' + range)
        }

        patches.add(file.slice(2))
        visit(name, decodeURIComponent(base.slice(name.length + 1)))
      }

      for (const [child, spec] of Object.entries(entry.dependencies ?? {})) {
        visit(child, spec)
      }

      // Descendant peers are supplied by their enclosing package. Only
      // peers of direct members can add a root to the focused project.
      if (!roots[name] && !peers[name]) {
        return
      }

      for (const child of Object.keys(entry.peerDependencies ?? {})) {
        if (roots[child] || peers[child]) {
          continue
        }

        const spec = peer(
          child,
          Boolean(entry.peerDependenciesMeta?.[child]?.optional)
        )

        if (!spec) {
          continue
        }

        peers[child] = spec
        visit(child, spec)
      }
    }

    for (const key of Object.keys(roots).sort()) {
      visit(key, roots[key])
    }

    return {
      dependencies: { ...roots, ...peers },
      resolutions: replacements,
      patches: [...patches].sort(),
      lock: digest([
        data.__metadata,
        [...seen].sort(([a], [b]) => a.localeCompare(b))
      ])
    }
  }

  return { resolve, project }
}
