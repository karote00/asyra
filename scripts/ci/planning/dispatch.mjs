import { digest, serialize, isDigest } from './identity.mjs'

export function dispatch(execute, operations) {
  // Co-locate dependencies with their consumers. Only independent components
  // may be assigned to separate runners. Group IDs are the entire matrix.
  const parent = new Map(execute.map((id) => [id, id]))

  function root(id) {
    let cursor = id

    while (cursor !== parent.get(cursor)) {
      cursor = parent.get(cursor)
    }

    while (id !== cursor) {
      const next = parent.get(id)

      parent.set(id, cursor)
      id = next
    }

    return cursor
  }

  const resourceOwner = new Map()

  for (const id of execute) {
    const { operation } = operations[id]
    const members = operation.mounts ?? operation.needs

    for (const dependency of members) {
      if (parent.has(dependency)) {
        parent.set(root(id), root(dependency))
      }
    }

    const restored = members.flatMap((other) =>
      operations[other]?.status === 'restore' ? operations[other].resources : []
    )

    const { runner, owner, needs } = operations[id].operation
    const affinity = []

    if (!needs.length) {
      if (
        ['eslint', 'dependency', 'naming'].includes(runner) ||
        (runner === 'node' && !operations[id].resources.length)
      ) {
        affinity.push('file checks')
      } else if (!operations[id].resources.length) {
        affinity.push(runner + ' ' + owner)
      }
    }

    for (const key of [...operations[id].resources, ...restored, ...affinity]) {
      if (resourceOwner.has(key)) {
        parent.set(root(id), root(resourceOwner.get(key)))
      }

      resourceOwner.set(key, id)
    }
  }

  const components = new Map()

  for (const id of execute) {
    const key = root(id)

    if (!components.has(key)) {
      components.set(key, components.size % 256)
    }
  }

  const groups = Array.from(
    { length: Math.min(components.size, 256) },
    (_, n) => ({ id: 'g' + n, operations: [] })
  )

  for (const id of execute) {
    groups[components.get(root(id))].operations.push(id)
  }

  return groups
}

export function packPlan(plan) {
  const content = serialize(plan)
  const hash = digest(plan)

  return {
    content,
    output: {
      artifact: 'plan-' + hash,
      digest: hash,
      groups: plan.groups.map((g) => g.id)
    }
  }
}

export function unpackPlan(content, output) {
  const plan = JSON.parse(content)

  if (
    !isDigest(output.digest) ||
    digest(plan) !== output.digest ||
    content !== serialize(plan) ||
    output.artifact !== 'plan-' + output.digest ||
    plan.groups.length > 256 ||
    serialize(output.groups) !== serialize(plan.groups.map((group) => group.id))
  ) {
    throw new Error('Invalid execution plan')
  }

  return plan
}
