import { point, xRoads, yRoads, fault, sites, type Damage } from './district'

export const nodes = yRoads.flatMap((y) => xRoads.map((x) => point(x, y)))
export const shelters = [21, 32]
const edges = nodes.flatMap((p, i) => {
  const next: number[] = []

  if (i % xRoads.length < xRoads.length - 1) {
    next.push(i + 1)
  }

  if (i + xRoads.length < nodes.length) {
    next.push(i + xRoads.length)
  }

  return next.map((j) => {
    const q = nodes[j]
    const crossing = (p.x - fault(p.y)) * (q.x - fault(q.y)) < 0
    const aftershock = [22, 18, 0, 24].includes(i) ? 2 : Infinity
    const blockedAt = crossing || (i === 15 && j === 22) ? 1 : aftershock

    return { i, j, blockedAt }
  })
})

export const closedRoads = (stage: number) =>
  edges.filter((e) => stage >= e.blockedAt)

const graphs = [0, 1, 2].map((stage) => {
  const graph = nodes.map(() => [] as number[])

  for (const { i, j, blockedAt } of edges) {
    if (stage < blockedAt) {
      graph[i].push(j)
      graph[j].push(i)
    }
  }

  return graph
})

export type Destination = 'auto' | 'west' | 'east'

export function walk(from: number, stage: number, goal: Destination) {
  const stops = goal === 'auto' ? shelters : [shelters[goal === 'west' ? 0 : 1]]
  const parents = new Map([[from, -1]])
  const queue = [from]

  for (const node of queue) {
    if (stops.includes(node)) {
      const path: number[] = []

      for (let n = node; n !== -1; n = parents.get(n) ?? -1) {
        path.unshift(n)
      }

      return path
    }

    for (const next of graphs[stage][node]) {
      if (!parents.has(next)) {
        queue.push(next)
        parents.set(next, node)
      }
    }
  }

  return []
}

export interface Selection extends Record<string, unknown> {
  site: number
  floor: number
  room: number
  retrofit: boolean
  terminal: boolean
  destination: Destination
}

export function planPath(choice: Selection, stage: number, status: Damage) {
  const site = sites[choice.site]
  const blocked = [
    status === 'collapsed' ||
      status === 'partial' ||
      (status === 'cracked' && choice.floor >= 4),
    status === 'collapsed'
  ]
  const west = choice.room % 2 === 0
  const candidates = blocked
    .flatMap((closed, i) => {
      if (closed) {
        return []
      }

      const side = i === 0 ? -1 : 1
      const gate = point(site.x + side * 25, site.y + 18)
      const intersection = nodes.findIndex(
        (p) => p.x === site.x + side * 50 && p.y === site.y + 50
      )
      const path = walk(intersection, stage, choice.destination)

      if (!path.length) {
        return []
      }

      const street = [
        gate,
        point(gate.x, site.y + 50),
        ...path.map((n) => nodes[n])
      ]
      const length = street
        .slice(1)
        .reduce(
          (sum, p, k) => sum + Math.hypot(p.x - street[k].x, p.y - street[k].y),
          0
        )

      return [
        {
          street,
          length,
          exit: i,
          score: length + (west === (i === 0) ? 0 : 28),
          meeting: path.at(-1) === shelters[0] ? 'west' : 'east'
        }
      ]
    })
    .sort((a, b) => a.score - b.score)

  return {
    blocked,
    route: candidates[0] as (typeof candidates)[number] | undefined
  }
}

export type Paths = ReturnType<typeof planPath>
