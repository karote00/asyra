import { createSelectionView } from '../projections/selection'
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

interface Targets {
  elementIds: readonly string[]
  authored: readonly Float64Array[]
  presented: readonly Float64Array[]
  parents: ParentBasis[]
  selection?: ReadonlySet<string>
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

export function movementTargets(
  core: Core,
  board: BoardGeometry,
  ids: readonly string[]
): Targets {
  const workspace = core.getCurrentWorkspaceId()
  const selection = createSelectionView(core)
  const authored = core.readElementPropertyValues(ids, PropertyTypes.POSITION, [
    'x',
    'y'
  ])
  const presented = authored.slice()
  const parents: ParentBasis[] = []
  const basis = parentBases(board, workspace)
  const [xs, ys] = authored
  const origin = ids.length ? { x: xs[0], y: ys[0] } : undefined
  let rootShapes = true
  let bounds = board.frameIds.size
    ? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
    : undefined

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    const node = board.nodes.reader(id)

    if (!node) {
      throw new Error('Missing move target position')
    }

    if (rootShapes && !board.nodes.isRootShape(id, workspace, node)) {
      rootShapes = false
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

    const shownX = presentedValue(node.get('x')),
      shownY = presentedValue(node.get('y'))

    if (shownX !== xs[i]) {
      if (presented[0] === xs) {
        presented[0] = xs.slice()
      }

      presented[0][i] = shownX
    }

    if (shownY !== ys[i]) {
      if (presented[1] === ys) {
        presented[1] = ys.slice()
      }

      presented[1][i] = shownY
    }
  }

  const membership =
    selection.getValue() === ids ? selection.membership() : undefined

  if (rootShapes && membership) {
    board.rootSelection = {
      selection: membership,
      workspace,
      revision: board.revision
    }
  }

  return {
    elementIds: ids.slice(),
    authored,
    presented,
    parents,
    selection: membership,
    workspace,
    origin,
    bounds
  }
}

export function moved(targets: Targets, dx: number, dy: number) {
  const [xs, ys] = targets.authored

  return targets.elementIds.map((id, i) => {
    const { cosine, sine } = targets.parents[i]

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
  targets: Targets,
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
  const { elementIds, parents, authored, presented } = targets
  const batch = (targets.batch ??= {
    elementIds,
    fields: ['x', 'y'].map((key) => ({
      key,
      values: new Float64Array(elementIds.length)
    }))
  })
  const [xs, ys] = batch.fields
  const movement = (targets.movement ??= {
    edits: [],
    destinations: new Map<string, string>()
  } as Movement)
  let accepted = 0

  movement.destinations.clear()
  if (invalidated) {
    targets.drop = undefined
  }

  const index =
    board.frameIds.size && targets.workspace
      ? (targets.drop ??= frameDrop(
          board,
          targets.workspace,
          targets.selection ?? batch.elementIds,
          invalidated ? undefined : targets.bounds
        ))
      : undefined
  const drop = index?.intersects(dx, dy) ? index.consider : undefined
  let changeX = false,
    changeY = false

  const [originX, originY] = authored
  const [initialX, initialY] = presented
  const refresh = invalidated
    ? parentBases(board, targets.workspace)
    : undefined
  const beforeX = !refresh && previous === start ? initialX : xs.values
  const beforeY = !refresh && previous === start ? initialY : ys.values

  for (let i = 0; i < elementIds.length; i++) {
    const id = elementIds[i]

    if (refresh) {
      const current = board.nodes.reader(id)

      if (!current) {
        throw new Error('Unknown board object')
      }

      parents[i] = refresh(current.parentId)
      xs.values[i] = presentedValue(current.get('x'))
      ys.values[i] = presentedValue(current.get('y'))
    }

    const { cosine, sine, parentId } = parents[i]
    const x = originX[i] + cosine * dx + sine * dy,
      y = originY[i] - sine * dx + cosine * dy
    const editX = x !== originX[i],
      editY = y !== originY[i]
    const shownX = editX ? x : initialX[i],
      shownY = editY ? y : initialY[i]

    if (!changeX) {
      changeX = shownX !== beforeX[i]
    }

    if (!changeY) {
      changeY = shownY !== beforeY[i]
    }

    xs.values[i] = shownX
    ys.values[i] = shownY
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
      drop(edit, x, y, parentId, movement)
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
