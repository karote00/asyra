export const resolveWorkspaceDependencyRange = ({
  environment,
  dependencyVersion
}) => {
  if (environment === 'dev') {
    return 'workspace:*'
  }

  if (environment === 'prod') {
    return `^${dependencyVersion}`
  }

  if (environment === 'release') {
    return dependencyVersion
  }

  throw new Error(`Unsupported workspace version environment: ${environment}`)
}

export const publicationOrder = ({ packages }) => {
  const byName = new Map(packages.map((record) => [record.name, record]))
  const ordered = []
  const visiting = new Set()
  const visited = new Set()

  const visit = (record) => {
    if (visited.has(record.name)) {
      return
    }

    if (visiting.has(record.name)) {
      throw new Error(`Framework release dependency cycle at ${record.name}`)
    }

    visiting.add(record.name)
    const dependencyNames = new Set([
      ...Object.keys(record.dependencies ?? {}),
      ...Object.keys(record.peerDependencies ?? {})
    ])

    for (const dependencyName of dependencyNames) {
      const dependency = byName.get(dependencyName)

      if (dependency) {
        visit(dependency)
      }
    }

    visiting.delete(record.name)
    visited.add(record.name)
    ordered.push(record)
  }

  packages.forEach(visit)

  return ordered
}
