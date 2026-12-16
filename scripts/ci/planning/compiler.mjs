import { sourceOperations } from '../operations/catalog.mjs'
import { snapshotBoundary } from '../operations/boundary.mjs'
import { resourceIndex } from './resources.mjs'
import { syntaxIndex } from './syntax-index.mjs'

export function compiler(input) {
  const index = syntaxIndex(input)
  const registry = new Map()
  const boundaries = new Map()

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

    const forbidden = snapshotBoundary(files, read)

    boundaries.set(snapshot, forbidden)
    const controls = files.filter(
      (file) =>
        !forbidden(file) &&
        (/(?:^|\/)(?:package|tsconfig(?:\.[\w.-]+)?)\.json$/.test(file) ||
          file === 'yarn.lock')
    )

    access.prefetch(controls)
    const source = {
      files,
      read,
      prepare: access.prepare,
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

  return { compile, disposition, tools, save: index.save }
}
