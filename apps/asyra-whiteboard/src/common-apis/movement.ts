import { frameDrop, type Movement } from './frame-drop'
import { transformPoint } from '../domain/geometry'
import type { Core, ComputedUpdateBatch } from '@asyra/core'
import { PropertyTypes } from '@asyra/utils'
import type { Point } from '../domain/model'
import type { BoardGeometry } from '../projections/board'

interface ParentBasis {
  parentId: string
  cosine: number
  sine: number
}

interface MovementOrigins {
  elementIds: readonly string[]
  authored: readonly Float64Array[]
  parents?: ParentBasis[]
  workspace: string
  origin?: Point
  bounds?: { minX: number; minY: number; maxX: number; maxY: number }
  batch?: ComputedUpdateBatch
  movement?: Movement
  drop?: ReturnType<typeof frameDrop>
}

// Share only the basis of a parent within one admission. Descendant
// positions remain independent even when they share a transform.
function parentBases(board: BoardGeometry, workspace: string) {
  const bases = new Map<string, ParentBasis>()
  const root = { parentId: workspace, cosine: 1, sine: 0 }

  return (parentId: string, origin?: Point) => {
    if (parentId === workspace) {
      return root
    }

    let basis = bases.get(parentId)

    if (!basis) {
      const parent = board.worldNodes.read(parentId)
      const angle = parent?.rotation ?? 0

      basis = { parentId, cosine: Math.cos(angle), sine: Math.sin(angle) }
      bases.set(parentId, basis)
      if (parent && origin) {
        Object.assign(origin, transformPoint(parent, origin))
      }
    }

    return basis
  }
}

function presentedValue(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Missing presented position')
  }

  return value
}

export function movementOrigins(
  core: Core,
  board: BoardGeometry,
  ids: readonly string[]
): MovementOrigins {
  const workspace = core.getCurrentWorkspaceId()
  const authored = core.readElementPropertyValues(ids, PropertyTypes.POSITION, [
    'x',
    'y'
  ])
  const [xs, ys] = authored
  const origin = ids.length ? { x: xs[0], y: ys[0] } : undefined
  const result: MovementOrigins = {
    elementIds: ids,
    authored,
    workspace,
    origin
  }

  if (!board.hasContainers) {
    return result
  }

  const basis = parentBases(board, workspace)
  const parents: ParentBasis[] = []
  let bounds = board.frameIds.size
    ? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    : undefined

  for (let i = 0; i < ids.length; i++) {
    const node = core.getElementMetadata(ids[i])

    if (!node) {
      throw Error('Missing move target position')
    }

    parents.push(basis(node.parentId, i === 0 ? origin : undefined))
    if (node.parentId !== workspace) {
      bounds = undefined
    }

    if (bounds) {
      bounds.minX = Math.min(bounds.minX, xs[i])
      bounds.minY = Math.min(bounds.minY, ys[i])
      bounds.maxX = Math.max(bounds.maxX, xs[i])
      bounds.maxY = Math.max(bounds.maxY, ys[i])
    }
  }

  result.parents = parents
  result.bounds = bounds

  return result
}

export function moved(origins: MovementOrigins, dx: number, dy: number) {
  const [xs, ys] = origins.authored

  return origins.elementIds.map((id, i) => {
    const parent = origins.parents?.[i]

    if (!parent) {
      return { id, x: xs[i] + dx, y: ys[i] + dy }
    }

    const { cosine, sine } = parent

    return {
      id,
      x: xs[i] + cosine * dx + sine * dy,
      y: ys[i] - sine * dx + cosine * dy
    }
  })
}

// Sampled fields describe the change since presentation. The edit list
// describes the net change since gesture start. A reversal can have both a
// real preview and an empty edit list.
export function movementPreview(
  board: BoardGeometry,
  origins: MovementOrigins,
  start: Point,
  previous: Point,
  next: Point,
  invalidated: boolean
): ComputedUpdateBatch | [] {
  if (!invalidated && next.x === previous.x && next.y === previous.y) {
    return []
  }

  const dx = next.x - start.x,
    dy = next.y - start.y
  const { elementIds, authored } = origins

  if (invalidated) {
    origins.parents = []
  }

  const parents = origins.parents
  const batch = (origins.batch ??= {
    elementIds,
    fields: ['x', 'y'].map((key) => ({
      key,
      values: new Float64Array(elementIds.length)
    }))
  })
  const [xs, ys] = batch.fields
  const movement = (origins.movement ??= {
    edits: [],
    destinations: new Map<string, string>()
  } as Movement)
  let accepted = 0

  movement.destinations.clear()
  if (invalidated) {
    origins.drop = undefined
  }

  const index =
    board.frameIds.size && origins.workspace
      ? (origins.drop ??= frameDrop(
          board,
          origins.workspace,
          batch.elementIds,
          invalidated ? undefined : origins.bounds
        ))
      : undefined
  const drop = index?.intersects(dx, dy) ? index.consider : undefined
  let changeX = false,
    changeY = false

  const [originX, originY] = authored
  const refresh = invalidated
    ? parentBases(board, origins.workspace)
    : undefined
  const beforeX = !refresh && previous === start ? originX : xs.values
  const beforeY = !refresh && previous === start ? originY : ys.values

  for (let i = 0; i < elementIds.length; i++) {
    const id = elementIds[i]

    if (refresh && parents) {
      const current = board.nodes.reader(id)

      if (!current) {
        throw new Error('Unknown board object')
      }

      parents[i] = refresh(current.parentId)
      xs.values[i] = presentedValue(current.get('x'))
      ys.values[i] = presentedValue(current.get('y'))
    }

    const parent = parents?.[i]
    const cosine = parent?.cosine ?? 1,
      sine = parent?.sine ?? 0
    const x = originX[i] + cosine * dx + sine * dy,
      y = originY[i] - sine * dx + cosine * dy
    const editX = x !== originX[i],
      editY = y !== originY[i]

    if (!changeX) {
      changeX = x !== beforeX[i]
    }

    if (!changeY) {
      changeY = y !== beforeY[i]
    }

    xs.values[i] = x
    ys.values[i] = y
    if (!editX && !editY) {
      continue
    }

    let edit = movement.edits[accepted]

    if (
      !edit ||
      edit.elementId !== id ||
      editX !== (edit.values.x !== undefined) ||
      editY !== (edit.values.y !== undefined) ||
      edit.values.rotation !== undefined
    ) {
      const values: Partial<Point> = {}

      if (editX) {
        values.x = x
      }

      if (editY) {
        values.y = y
      }

      edit = movement.edits[accepted] = { elementId: id, values }
    } else {
      if (editX) {
        edit.values.x = x
      }

      if (editY) {
        edit.values.y = y
      }
    }

    if (drop) {
      drop(edit, x, y, parent?.parentId ?? origins.workspace, movement)
    }

    accepted++
  }

  movement.edits.length = accepted
  if (!changeX && !changeY) {
    return []
  }

  return changeX && changeY
    ? batch
    : { elementIds: batch.elementIds, fields: [changeX ? xs : ys] }
}
