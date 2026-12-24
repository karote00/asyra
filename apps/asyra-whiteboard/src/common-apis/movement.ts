import type { Core } from '@asyra/core'
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
import { PropertyTypes } from '@asyra/utils'
import type { Point } from '../domain/model'
import type { BoardGeometry } from '../projections/board'

interface Target {
  id: string
  x: number
  y: number
  sample?: Point
  presented?: Point
  cosine: number
  sine: number
}

type Targets = Target[] & { batch?: ComputedUpdateBatch }

export function movementTargets(
  core: Core,
  board: BoardGeometry,
  ids: readonly string[]
) {
  const targets: Targets = []
  let parentId: string | undefined
  let cosine = 1,
    sine = 0

  if (!ids.length) {
    return targets
  }

  parentId = core.getCurrentWorkspaceId()
  const [xs, ys] = core.readElementPropertyValues(ids, PropertyTypes.POSITION, [
    'x',
    'y'
  ])

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    const x = xs[i],
      y = ys[i]
    const node = board.nodes.reader(id)

    if (!node || typeof x !== 'number' || typeof y !== 'number') {
      throw new Error('Missing move target position')
    }

    if (parentId !== node.parentId) {
      parentId = node.parentId
      const angle =
        parentId === core.getCurrentWorkspaceId()
          ? 0
          : (board.worldNodes.get(parentId)?.rotation ?? 0)

      cosine = Math.cos(angle)
      sine = Math.sin(angle)
    }

    const shownX = node.get('x'),
      shownY = node.get('y')

    if (typeof shownX !== 'number' || typeof shownY !== 'number') {
      throw new Error('Missing presented position')
    }

    targets.push({
      id,
      x,
      y,
      cosine,
      sine,
      sample: undefined,
      presented:
        shownX === x && shownY === y ? undefined : { x: shownX, y: shownY }
    })
  }

  return targets
}

// Only an independent projection change invalidates the parent transform.
// Retain the drag origin even if an intervening preview changed the local pose.
function refreshMovementTarget(board: BoardGeometry, target: Target) {
  const node = board.get(target.id)

  if (!node) {
    throw new Error('Unknown board object')
  }

  const angle = board.worldNodes.get(node.parentId)?.rotation ?? 0

  target.cosine = Math.cos(angle)
  target.sine = Math.sin(angle)

  return node
}

function snap(value: number, base: number) {
  return value === base ? base : Math.round(value / 5) * 5
}

export function moved(
  target: Target,
  dx: number,
  dy: number,
  mode: 'preview' | 'commit' | 'nudge' = 'preview'
): Point {
  const { cosine, sine } = target
  const x = target.x + cosine * dx + sine * dy
  const y = target.y - sine * dx + cosine * dy

  if (mode === 'nudge') {
    return { x, y }
  }

  if (mode === 'commit') {
    return {
      x: snap(x, target.x),
      y: snap(y, target.y)
    }
  }

  return {
    x: x === target.x && target.presented ? target.presented.x : x,
    y: y === target.y && target.presented ? target.presented.y : y
  }
}

export function movementPreview(
  board: BoardGeometry,
  targets: Targets,
  start: Point,
  previous: Point,
  next: Point,
  invalidated: boolean
) {
  const updates: { id: string; values: Partial<Point> }[] = []

  if (!invalidated && previous.x === next.x && previous.y === next.y) {
    return updates
  }

  const dx = next.x - start.x,
    dy = next.y - start.y
  const changeX = next.x !== previous.x
  const changeY = next.y !== previous.y

  // Only an unchanged, axis-aligned gesture can supply both absolute lanes.
  // Partial moves and rotated parents retain independent per-field updates.
  if (!invalidated && changeX && changeY && targets.length) {
    const n = targets.length
    const batch = (targets.batch ??= {
      elementIds: targets.map((t) => t.id),
      fields: [
        { key: 'x', values: new Float64Array(n) },
        { key: 'y', values: new Float64Array(n) }
      ]
    })
    const [xs, ys] = batch.fields

    for (let i = 0; i < n; i++) {
      const t = targets[i]

      if (t.sine !== 0 || t.cosine !== 1 || t.presented) {
        break
      }

      xs.values[i] = t.x + dx
      ys.values[i] = t.y + dy
      t.sample = undefined
      if (i + 1 === n) {
        return batch
      }
    }
  }

  for (const target of targets) {
    // Compare in pointer space only when the parent's axes match the canvas.
    // A single world direction can change both coordinates in a rotated frame.
    let current: Pick<Point, 'x' | 'y'> | undefined

    if (invalidated) {
      current = refreshMovementTarget(board, target)
    } else if (target.sine !== 0) {
      current = moved(target, previous.x - start.x, previous.y - start.y)
    }

    const values = moved(target, dx, dy)

    target.sample = values
    const sendX = current ? values.x !== current.x : changeX
    const sendY = current ? values.y !== current.y : changeY

    if (!sendX && !sendY) {
      continue
    }

    if (sendX && sendY) {
      updates.push({ id: target.id, values })
    } else {
      updates.push({
        id: target.id,
        values: sendX ? { x: values.x } : { y: values.y }
      })
    }
  }

  return updates
}

export function movementCommit(
  board: BoardGeometry,
  targets: Targets,
  start: Point,
  latest: Point | undefined,
  revision: number | undefined,
  dx: number,
  dy: number
) {
  const updates: { id: string; x?: number; y?: number }[] = []
  const returned: { id: string; values: Partial<Point> }[] = []

  const invalidated = revision !== board.revision
  const matches =
    !invalidated &&
    latest &&
    latest.x - start.x === dx &&
    latest.y - start.y === dy
  const fields = targets.batch?.fields

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]
    const { id } = target

    if (invalidated) {
      refreshMovementTarget(board, target)
    }

    let values: Point

    if (matches && !target.presented && target.sample) {
      values = {
        x: snap(target.sample.x, target.x),
        y: snap(target.sample.y, target.y)
      }
    } else if (matches && !target.presented && fields) {
      values = {
        x: snap(fields[0].values[i], target.x),
        y: snap(fields[1].values[i], target.y)
      }
    } else {
      values = moved(target, dx, dy, 'commit')
    }

    const both = board.frameIds.size > 0 || invalidated
    const changeX = both || values.x !== target.x
    const changeY = both || values.y !== target.y

    if (changeX && changeY) {
      updates.push({ id, x: values.x, y: values.y })
    } else if (changeX) {
      updates.push({ id, x: values.x })
    } else if (changeY) {
      updates.push({ id, y: values.y })
    }

    // As in Design, an axis returning to its authored value won't
    // produce a publication. Correct only those local preview rows.
    if (latest && (values.x === target.x || values.y === target.y)) {
      const previous =
        target.sample ?? moved(target, latest.x - start.x, latest.y - start.y)
      const base = target.presented ?? target
      const restoreX = values.x === target.x && previous.x !== base.x
      const restoreY = values.y === target.y && previous.y !== base.y

      if (restoreX || restoreY) {
        returned.push({
          id,
          values: {
            ...(restoreX ? { x: base.x } : {}),
            ...(restoreY ? { y: base.y } : {})
          }
        })
      }
    }
  }

  return { updates, returned }
}
