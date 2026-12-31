import yaml from 'js-yaml'
import assert from 'node:assert/strict'
import { dedicatedSource } from '../operations/boundary.mjs'
import { digest } from './identity.mjs'

export const protocol = (range) =>
  range.includes(':') ? range : 'npm:' + range

const permitted = /^(?:npm:|workspace:|patch:)/

export function lockedPackages(text, resolutions) {
  const data = yaml.load(text)
  const index = new Map()
  const hashes = new Map()
  const builtins = new Map()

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
      const builtin =
        /^(.+?)@patch:\1@([^#]+)#optional!builtin<compat\/\1>$/.exec(descriptor)

      if (builtin) {
        const base = builtin[1] + '@' + decodeURIComponent(builtin[2])

        assert.ok(!builtins.has(base), 'Ambiguous builtin patch')
        builtins.set(base, descriptor)
      }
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
    const patch = builtins.get(descriptor)
    const entry = index.get(descriptor)

    if (!entry) {
      throw new Error('Missing lock descriptor - ' + descriptor)
    }

    return {
      descriptor,
      entry,
      patch: index.get(patch),
      patchName: patch,
      override
    }
  }

  function project(roots, peer, selected) {
    const seen = new Map()
    const replacements = {}
    const patches = new Set()
    const peers = {}

    function visit(name, range) {
      const { descriptor, entry, patch, patchName, override } = resolve(
        name,
        range
      )

      if (override) {
        replacements[name + '@' + range] = override
      }

      if (seen.has(descriptor)) {
        return
      }

      selected?.set(descriptor, entry)
      seen.set(descriptor, hashes.get(entry))
      if (patch) {
        selected?.set(patchName, patch)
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
          Boolean(entry.peerDependenciesMeta?.[child]?.optional),
          name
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

  function subset(expected) {
    const selected = new Map()
    const actual = project(expected.dependencies, () => undefined, selected)

    delete actual.patches
    assert.deepEqual(actual, expected, 'Installation lock diverged')
    for (const [descriptor, entry] of selected) {
      assert.ok(
        !dedicatedSource(descriptor.slice(0, descriptor.indexOf('@', 1))) &&
          !descriptor.includes('workspace:') &&
          entry.linkType === 'hard' &&
          /^(@[^/]+\/)?[^@/]+@(?:npm:|patch:)/.test(entry.resolution),
        'Unexpected installation row - ' + descriptor
      )
    }

    return selected
  }

  function focus(expected) {
    const rows = new Map()

    for (const [name, entry] of subset(expected)) {
      if (!rows.has(entry)) {
        rows.set(entry, [])
      }

      rows.get(entry).push(name)
    }

    const result = { __metadata: data.__metadata }

    for (const [entry, names] of rows) {
      result[names.sort().join(', ')] = entry
    }

    return yaml.dump(result, { noRefs: true, lineWidth: -1 })
  }

  function verify(expected) {
    const selected = subset(expected)

    for (const [descriptor, entry] of index) {
      if (descriptor === 'validation@workspace:.') {
        assert.deepEqual(
          entry.dependencies,
          expected.dependencies,
          'Unexpected installed roots'
        )
      } else {
        assert.ok(
          selected.has(descriptor),
          'Unexpected installed package - ' + descriptor
        )
      }
    }
  }

  return { resolve, project, focus, verify }
}
