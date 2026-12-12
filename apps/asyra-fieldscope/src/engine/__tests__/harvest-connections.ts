import {
  armLimits,
  updateHeldFruit,
  type ArmJoint,
  type Session
} from '../../domain/harvester-session'
import type { createHarvestClearance } from '../harvester-clearance'
interface Case {
  start: Session
  guard: ReturnType<typeof createHarvestClearance>
}

type Config = number[]
interface Vertex {
  q: Config
  parent?: Vertex
}
const joints = Object.keys(armLimits) as ArmJoint[]
const weights = [1, 1, 0.75, 0.55, 0.22, 0.12]

function distance(a: Config, b: Config) {
  let sum = 0

  for (let i = 0; i < 6; i++) {
    sum += ((a[i] - b[i]) * weights[i]) ** 2
  }

  return Math.sqrt(sum)
}

function blend(a: Config, b: Config, t: number) {
  return a.map((v, i) => v + (b[i] - v) * t)
}

function branch(v: Vertex | undefined) {
  const points = []

  for (; v; v = v.parent) {
    points.push(v.q)
  }

  return points
}

function read(s: Session, i: number) {
  return joints.map((k) => s.arms[i][k])
}

function set(s: Session, i: number, q: Config) {
  const next = structuredClone(s)

  joints.forEach((key, j) => {
    next.arms[i][key] = q[j]
  })
  updateHeldFruit(next)

  return next
}

/** Bounded bidirectional teaching search. Proposals require independent swept validation. */
export function search(
  c: Case,
  arm: number,
  from: Session,
  to: Session,
  seed = 17,
  limit = 1200
) {
  const start = read(from, arm),
    goal = read(to, arm)
  const left: Vertex[] = [{ q: start }],
    right: Vertex[] = [{ q: goal }]

  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

  function random() {
    return joints.map((key) => (2 * rand() - 1) * armLimits[key])
  }

  function clear(q: Config, margin = 0.00012) {
    return !c.guard.inspectPose(c.start, set(from, arm, q), [arm], margin)
  }

  function edge(a: Config, b: Config, spacing = 1.5) {
    const n = Math.ceil(distance(a, b) / spacing)

    for (let j = 1; j < n; j++) {
      if (!clear(blend(a, b, j / n))) {
        return false
      }
    }

    return true
  }

  function extend(tree: Vertex[], target: Config, max: number) {
    let best = Infinity,
      vertex = tree[0]

    for (const v of tree) {
      const d = distance(v.q, target)

      if (d < best) {
        best = d
        vertex = v
      }
    }

    if (best < 0.000001) {
      return vertex
    }

    const q = best > max ? blend(vertex.q, target, max / best) : target

    if (!clear(q) || !edge(vertex.q, q)) {
      return
    }

    const next = { parent: vertex, q }

    tree.push(next)

    return next
  }

  function shorten(path: Config[]) {
    const points = [path[0]]
    let i = 0

    while (i < path.length - 1) {
      let j = path.length - 1

      while (j > i + 1 && !edge(path[i], path[j], 0.55)) {
        j--
      }

      points.push(path[j])
      i = j
    }

    return points
  }

  if (!clear(start, 0) || !clear(goal, 0)) {
    return
  }

  if (edge(start, goal, 0.55)) {
    return [start, goal]
  }

  for (let i = 0; i < limit; i++) {
    const [a, b] = i % 5 ? [left, right] : [right, left]
    const local = i % 3 !== 0
    const coarse = i % 7 === 5 ? 2 : 10
    const step = local ? [0.6, 1.5, 4, 8, 14][i % 5] : coarse
    const trial = random()
    const bias =
      arm === 1
        ? [
            70 + trial[0] * 0.14,
            25 + trial[1] * 0.3,
            -50 + trial[2] * 0.3,
            40 + trial[3] * 0.3,
            trial[4] * 0.5,
            -90 + trial[5] * 0.45
          ]
        : [
            60 + trial[0] * 0.25,
            40 + trial[1] * 0.32,
            -100 + trial[2] * 0.3,
            60 + trial[3] * 0.3,
            40 + trial[4] * 0.5,
            trial[5] * 0.45
          ]
    const source = a[Math.floor(rand() * a.length)].q
    const single = Math.floor(rand() * 6)
    let globalTarget = i % 2 ? bias : trial

    if (i % 7 === 1) {
      globalTarget = b[0].q
    }

    const target = local
      ? source.map((v, j) => {
          const limit = armLimits[joints[j]]
          const off =
            i % 2 === 0 && j !== single
              ? 0
              : ((rand() - 0.5) * 2 * step) / weights[j]

          return Math.min(limit, Math.max(-limit, v + off))
        })
      : globalTarget
    const v = extend(a, target, step)

    if (!v || (local && i % 4 !== 0)) {
      continue
    }

    for (let j = 0; j < 60; j++) {
      const next = extend(b, v.q, j === 0 && b.length < 10 ? 2 : 8)

      if (!next) {
        break
      }

      if (distance(next.q, v.q) < 0.00001) {
        const path = branch(v).reverse().concat(branch(next.parent))

        if (a === right) {
          path.reverse()
        }

        const result = shorten(path)

        return result
      }
    }
  }
}
