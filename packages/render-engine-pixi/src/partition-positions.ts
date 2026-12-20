import type { PositionBatch, ObjectPositionRow } from '@asyra/render-engine'
import type { Container } from 'pixi.js'

interface Group {
  block: Container
  indices: number[]
}

interface Layout {
  objects: readonly Container[]
  groups: Group[]
  direct: number[]
}

function matches(
  previous: readonly Container[],
  objects: readonly Container[]
) {
  if (previous.length !== objects.length) {
    return false
  }

  for (let i = 0; i < objects.length; i++) {
    if (previous[i] !== objects[i]) {
      return false
    }
  }

  return true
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

// Compare every new absolute target with its child's native coordinate.
// Never accumulate deltas or round unequal movements into one translation.
function translate(
  { block, indices }: Group,
  objects: readonly Container[],
  rows: readonly ObjectPositionRow[] | PositionBatch
) {
  let dx = 0,
    dy = 0

  for (let i = 0; i < indices.length; i++) {
    const index = indices[i]
    const child = objects[index]
    let x: number, y: number

    if ('x' in rows) {
      x = rows.x[index]
      y = rows.y[index]
    } else {
      const fields = rows[index].changes
      const axis = fields[0].key === 'x' ? 0 : 1

      x = fields[axis].after as number
      y = fields[1 - axis].after as number
    }

    if (i === 0) {
      dx = x - child.x
      dy = y - child.y
    }

    if (child.x + dx !== x || child.y + dy !== y) {
      return false
    }
  }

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

/** Retain one ordered membership plan, never row values or native geometry. */
export class PartitionPositions {
  private layout?: Layout

  constructor(private readonly parents: WeakMap<Container, Container>) {}

  invalidate() {
    this.layout = undefined
  }

  restore(child: Container) {
    const block = child.parent

    if (block && this.parents.has(block)) {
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

    if (!this.layout || !matches(this.layout.objects, objects)) {
      this.layout = this.prepare(objects)
    }

    const { groups, direct } = this.layout

    for (const candidate of groups) {
      if (!translate(candidate, objects, rows)) {
        restoreBlock(candidate.block)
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

    const groups: Group[] = []
    const direct: number[] = []
    const complete = new Set<Container>()

    if (targets.size === objects.length) {
      for (const object of objects) {
        const block = object.parent

        if (
          !block ||
          block.children[0] !== object ||
          !this.parents.has(block)
        ) {
          continue
        }

        const indices: number[] = []

        for (const child of block.children) {
          const index = targets.get(child)

          if (index === undefined) {
            break
          }

          indices.push(index)
        }

        if (indices.length === block.children.length) {
          complete.add(block)
          groups.push({ block, indices })
        }
      }
    }

    for (let i = 0; i < objects.length; i++) {
      const object = objects[i]

      if (!object.parent || !complete.has(object.parent)) {
        this.restore(object)
        direct.push(i)
      }
    }

    return { objects: objects.slice(), groups, direct }
  }
}
