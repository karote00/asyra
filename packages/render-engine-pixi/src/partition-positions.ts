import type { PositionBatch, ObjectPositionRow } from '@asyra/render-engine'
import type { Container } from 'pixi.js'

interface Group {
  block: Container
  indices: number[]
  // Only the engine can change a child's local coordinates. Moving its block
  // leaves them unchanged. Individual writes and membership edits invalidate them.
  local?: Float64Array
}

interface Layout {
  objects: readonly Container[]
  groups: Map<Container, Group>
  direct: number[]
}

function reuseLayout(layout: Layout, objects: readonly Container[]) {
  const previous = layout.objects

  if (previous === objects) {
    return true
  }

  if (previous.length !== objects.length) {
    return false
  }

  const last = objects.length - 1
  const reverse = previous[0] !== objects[0]

  for (let i = 0; i < objects.length; i++) {
    if (previous[reverse ? last - i : i] !== objects[i]) {
      return false
    }
  }

  if (reverse) {
    // Local coordinates follow block child order. Only the row addresses
    // change. Direct writes still run in caller order, including repeats.
    for (const { indices } of layout.groups.values()) {
      for (let i = 0; i < indices.length; i++) {
        indices[i] = last - indices[i]
      }
    }

    const direct = layout.direct.reverse()

    for (let i = 0; i < direct.length; i++) {
      direct[i] = last - direct[i]
    }
  }

  if (Object.isFrozen(objects)) {
    layout.objects = objects
  } else if (reverse) {
    layout.objects = objects.slice()
  }

  return true
}

function completeIndices(
  block: Container,
  targets: ReadonlyMap<Container, number>
): number[] | undefined {
  const indices: number[] = []

  for (const child of block.children) {
    const index = targets.get(child)

    if (index === undefined) {
      return
    }

    indices.push(index)
  }

  return indices
}

function setPosition(
  object: Container,
  rows: readonly ObjectPositionRow[] | PositionBatch,
  index: number
) {
  if ('x' in rows) {
    object.position.set(rows.x[index], rows.y[index])

    return
  }

  const row = rows[index]
  const fields = row.changes
  const axis = fields[0].key === 'x' ? 0 : 1

  object.position.set(
    fields[axis].after as number,
    fields[1 - axis].after as number
  )
}

// Subtraction rounds too. A common displacement can exist even when none
// of the individual differences reproduces all targets. Addition is monotone:
// each miss rules out one side of the current candidate, including itself.
function sharedOffset(
  local: Float64Array,
  indices: readonly number[],
  rows: readonly ObjectPositionRow[] | PositionBatch,
  axis: 'x' | 'y',
  candidate: number
) {
  const values = 'x' in rows ? rows[axis] : undefined
  const offset = axis === 'x' ? 0 : 1
  let lower = -Infinity
  let upper = Infinity

  for (let i = 0; i < indices.length; i++) {
    const index = indices[i]
    const origin = local[2 * i + offset]
    let target: number

    if (values) {
      target = values[index]
    } else {
      const fields = (rows as readonly ObjectPositionRow[])[index].changes

      target = fields[fields[0].key === axis ? 0 : 1].after as number
    }

    const actual = origin + candidate

    if (actual === target) {
      continue
    }

    if (actual < target) {
      lower = candidate
    } else {
      upper = candidate
    }

    if (origin + lower > target || origin + upper < target) {
      return
    }

    const difference = target - origin

    candidate =
      difference > lower && difference < upper
        ? difference
        : lower / 2 + upper / 2
    if (!(candidate > lower && candidate < upper)) {
      return
    }

    // Check the new candidate against every earlier coordinate as well.
    i = -1
  }

  return candidate
}

function translate(
  group: Group,
  objects: readonly Container[],
  rows: readonly ObjectPositionRow[] | PositionBatch,
  previous?: Container
) {
  const { block, indices } = group
  const local = group.local ?? new Float64Array(indices.length * 2)

  if (!group.local) {
    for (let i = 0; i < indices.length; i++) {
      const child = objects[indices[i]]

      local[2 * i] = child.x
      local[2 * i + 1] = child.y
    }
  }

  const dx = sharedOffset(local, indices, rows, 'x', previous?.x ?? 0)

  if (dx === undefined) {
    return false
  }

  const dy = sharedOffset(local, indices, rows, 'y', previous?.y ?? 0)

  if (dy === undefined) {
    return false
  }

  group.local = local
  block.position.set(dx, dy)

  return true
}

export function restoreBlock(block: Container) {
  const { x, y } = block

  if (!x && !y) {
    return
  }

  for (const child of block.children) {
    child.position.set(child.x + x, child.y + y)
  }

  block.position.set(0, 0)
}

/** One ordered layout, independent of caller-owned row buffers. */
export class PartitionPositions {
  private layout?: Layout

  constructor(private readonly parents: WeakMap<Container, Container>) {}

  invalidate() {
    this.layout = undefined
  }

  restore(child: Container) {
    const block = child.parent

    if (block && this.parents.has(block)) {
      const group = this.layout?.groups.get(block)

      if (group) {
        group.local = undefined
      }

      restoreBlock(block)
    }
  }

  set(
    objects: readonly Container[],
    rows: readonly ObjectPositionRow[] | PositionBatch,
    group: boolean
  ) {
    if (!group) {
      for (let i = 0; i < objects.length; i++) {
        this.restore(objects[i])
        setPosition(objects[i], rows, i)
      }

      return
    }

    if (!this.layout || !reuseLayout(this.layout, objects)) {
      this.layout = this.prepare(objects)
    }

    const { groups, direct } = this.layout

    let previous: Container | undefined

    for (const candidate of groups.values()) {
      if (translate(candidate, objects, rows, previous)) {
        previous = candidate.block
      } else {
        // This block is complete. Every child receives its absolute target
        // below, so applying the old translation to each child first is redundant.
        candidate.local = undefined
        candidate.block.position.set(0, 0)
        for (const i of candidate.indices) {
          setPosition(objects[i], rows, i)
        }
      }
    }

    for (const i of direct) {
      setPosition(objects[i], rows, i)
    }
  }

  private prepare(objects: readonly Container[]): Layout {
    const targets = new Map<Container, number>()

    for (let i = 0; i < objects.length; i++) {
      targets.set(objects[i], i)
    }

    const groups = new Map<Container, Group>()
    const direct: number[] = []
    const independent = new Set<Container>()

    // Resolve a block on the first encounter, even for interleaved inputs.
    // A partial block needs its previous translation restored only once.
    for (let i = 0; i < objects.length; i++) {
      const block = objects[i].parent

      if (block && groups.has(block)) {
        continue
      }

      if (block && !independent.has(block)) {
        if (this.parents.has(block)) {
          const indices =
            targets.size === objects.length
              ? completeIndices(block, targets)
              : undefined

          if (indices) {
            groups.set(block, { block, indices })
            continue
          }

          restoreBlock(block)
        }

        independent.add(block)
      }

      direct.push(i)
    }

    return {
      objects: Object.isFrozen(objects) ? objects : objects.slice(),
      groups,
      direct
    }
  }
}
