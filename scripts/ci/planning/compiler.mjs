import { comparisonFor, comparisonFrom } from './comparison.mjs'
import { initialComparison } from './transition.mjs'
import { digest } from './identity.mjs'
import { sourceOperations } from '../operations/catalog.mjs'
import { snapshotBoundary } from '../operations/boundary.mjs'
import { resourceIndex } from './resources.mjs'
import { syntaxIndex } from './syntax-index.mjs'

export function compiler(input) {
  const index = syntaxIndex(input)
  let current
  const registry = new Map()
  const boundaries = new Map()
  const readers = new Map()

  const readInput = (snapshot, file) => readers.get(snapshot)(file)

  function compile(snapshot) {
    const files = [...snapshot.entries.keys()].sort()
    const contents = new Map()
    const access = index.forTree(snapshot)

    function read(file) {
      if (!contents.has(file)) {
        contents.set(file, access.read(file))
      }

      return contents.get(file)
    }

    access.prefetch(
      [
        'scripts/ci/test-cadence.json',
        'scripts/ci/design-journeys.json'
      ].filter((f) => snapshot.entries.has(f))
    )
    const forbidden = snapshotBoundary(files, read)

    readers.set(snapshot, read)
    boundaries.set(snapshot, forbidden)
    // Some tsconfigs belong to manual fixtures. With a warm index, leave
    // that speculative subset to actual readers rather than hydrating it.
    const controls = files.filter(
      (file) =>
        !forbidden(file) &&
        (/(?:^|\/)package\.json$/.test(file) ||
          (!access.warm &&
            /(?:^|\/)tsconfig(?:\.[\w.-]+)?\.json$/.test(file)) ||
          file === 'yarn.lock' ||
          file === '.yarnrc.yml')
    )

    access.prefetch(controls)
    const source = {
      files,
      boundary: forbidden,
      read,
      prepare: access.prepare,
      prefetch: access.prefetch,
      syntax: access.syntax
    }
    const graph = sourceOperations(source)

    registry.set(
      snapshot,
      resourceIndex({ files, read, platform: input.identity.platform })
    )

    return graph
  }

  function disposition(file, { base, current }) {
    const owners = [base, current].filter((s) => s.entries.has(file))

    return (
      owners.every((s) => boundaries.get(s)(file)) ||
      input.disposition?.(file, { base, current }) === true
    )
  }

  function tools(row, snapshot) {
    return registry.get(snapshot).resources(row)
  }

  function initial(state, graph) {
    const { base, current } = state
    const first = initialComparison(
      input.identity,
      state,
      boundaries.get(current)
    )

    if (!first) {
      return null
    }

    // The initial inventory has no separate classification schema.
    // The admitted graph owns both sides of the reviewed transition.
    boundaries.set(base, boundaries.get(current))
    const access = index.forTree(base)

    readers.set(base, access.read)
    const files = [...base.entries.keys()]
    const previous = resourceIndex({
      files,
      read: access.read,
      prefetch: access.prefetch,
      platform: input.identity.platform
    })
    const flags = new Map()

    function changed(id) {
      if (!flags.has(id)) {
        const operation = graph.operation(id)

        const keys = (items) => items.map((r) => r.key)

        const selected =
          first.affects(operation, readInput) ||
          operation.needs.some(changed) ||
          (operation.tools.length > 0 &&
            digest(keys(tools(operation, current))) !==
              digest(keys(previous.resources(operation))))

        flags.set(id, selected)
      }

      return flags.get(id)
    }

    return { removed: first.removed, changed }
  }

  return {
    compile,
    disposition,
    tools,
    initial,
    read: readInput,

    previous(snapshot, candidate) {
      const result = comparisonFrom(index.comparison, snapshot, candidate)

      if (result) {
        const access = index.forTree(snapshot)

        boundaries.set(
          snapshot,
          snapshotBoundary([...snapshot.entries.keys()], access.read)
        )
      }

      return result
    },

    capture(snapshot, graph) {
      if (
        input.saveIndex &&
        input.identity.event === 'pr' &&
        !input.identity.fork
      ) {
        current = { snapshot, graph }
      }
    },

    save: () =>
      index.save(current && comparisonFor(current.snapshot, current.graph))
  }
}
