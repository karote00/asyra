import { digest, serialize, isDigest } from './identity.mjs'

export function dispatch(execute, operations, offers) {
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
      if (['eslint', 'dependency', 'naming'].includes(runner)) {
        affinity.push('file checks')
      } else if (
        !['node', 'vitest', 'supervised'].includes(runner) &&
        !operations[id].resources.length
      ) {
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
      components.set(key, [])
    }

    components.get(key).push(id)
  }

  return place(execute, operations, [...components.values()], offers)
}

// Relative work units, not deadlines. A batched scanner pays for one launch
// per profile. Each distinct tool tree has a separate preparation cost.
export function demand(ids, operations, offers = {}) {
  let units = 0
  const scans = new Set()
  const tools = new Set()

  for (const id of ids) {
    const { operation, resources, key } = operations[id]

    // Restoring still costs work. Keep all resource and mount affinities in
    // dispatch even for a hit so a miss cannot require another worker.
    if (
      operation.runner === 'build' &&
      offers[key]?.kind === 'build' &&
      offers[key].id === id
    ) {
      units += 0.25
      continue
    }

    for (const tool of resources) {
      tools.add(tool)
    }

    const { runner } = operation

    if (['eslint', 'naming', 'dependency'].includes(runner)) {
      scans.add(JSON.stringify([runner, resources]))
    } else {
      units +=
        { build: 8, supervised: 8, vitest: 4, tsc: 4, audit: 4 }[runner] ?? 1
    }
  }

  for (const key of tools) {
    units += offers[key]?.kind === 'installation' ? 0.5 : 2
  }

  return units + scans.size
}

// A component must own all its mounts and installations. Pack the small
// components together, then schedule longest first on the bounded matrix.
function place(execute, operations, components, offers) {
  if (!components.length) {
    return []
  }

  const floor = 24
  const parts = components
    .map((ids) => ({ ids, cost: demand(ids, operations, offers) }))
    .sort((a, b) => b.cost - a.cost)
  const small = parts.reduce((sum, p) => sum + (p.cost < floor ? p.cost : 0), 0)
  const count = Math.min(
    4,
    parts.length,
    parts.filter((p) => p.cost >= floor).length + Math.ceil(small / floor)
  )
  const bins = Array.from({ length: count }, () => ({ cost: 0 }))
  const owners = new Map()

  for (const part of parts) {
    const bin = bins.reduce((a, b) => (b.cost < a.cost ? b : a))

    bin.cost += part.cost
    for (const id of part.ids) {
      owners.set(id, bin)
    }
  }

  const groups = bins
    .sort((a, b) => b.cost - a.cost)
    .map((bin, i) => {
      const group = { id: 'g' + i, operations: [] }

      bin.group = group

      return group
    })

  for (const id of execute) {
    owners.get(id).group.operations.push(id)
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
