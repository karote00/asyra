import { PartitionPositions } from '../partition-positions.js'
import { Container } from 'pixi.js'
import { expect, it, vi } from 'vitest'
import { PixiBatchPartitions } from '../pixi-batch-partitions.js'

function expectPositions(
  children: Container[],
  x: Float64Array,
  y: Float64Array
) {
  for (const [i, child] of children.entries()) {
    const block = child.parent

    if (!block) {
      throw new Error('Position write detached a partition member')
    }

    expect(child.x + block.x).toBe(x[i])
    expect(child.y + block.y).toBe(y[i])
  }
}

it('retains complete blocks when no single subtracted displacement reproduces all absolute coordinates', () => {
  const partitions = new PixiBatchPartitions()
  const scene = new Container()
  const origins = [6.28, 6 * 4.15, 6.7]
  const children = Array.from({ length: 256 }, (_, i) => {
    const x = origins[i % origins.length]
    const child = new Container({ x, y: -x })

    partitions.append(scene, child)

    return child
  })
  const writes = vi.spyOn(children[0].position, 'set')

  try {
    const targets = origins.map((x) => x + 0.1)

    for (const [index, x] of origins.entries()) {
      const difference = targets[index] - x

      expect(origins.map((value) => value + difference)).not.toEqual(targets)
    }

    for (const delta of [0.1, -0.3, 1 / 3, 0, 0.1]) {
      const x = Float64Array.from(children, (_, i) => origins[i % 3] + delta)
      const y = Float64Array.from(x, (value) => -value)

      partitions.setPositions(children, { x, y })
      expectPositions(children, x, y)
      expect(writes).not.toHaveBeenCalled()
    }
  } finally {
    writes.mockRestore()
    partitions.dispose(scene)
    scene.destroy({ children: true })
  }
})

it('keeps exact individual coordinates when a previous common displacement no longer exists', () => {
  const partitions = new PixiBatchPartitions()
  const scene = new Container()
  const children = Array.from(
    { length: 256 },
    () => new Container({ x: 1, y: -2 })
  )

  children.forEach((child) => partitions.append(scene, child))
  try {
    const x = new Float64Array(children.length).fill(1.1)
    const y = new Float64Array(children.length).fill(-1.9)

    partitions.setPositions(children, { x, y })
    x[71] += Number.EPSILON
    y[128] = 0.25
    partitions.setPositions(children, { x, y })
    expectPositions(children, x, y)
  } finally {
    partitions.dispose(scene)
    scene.destroy({ children: true })
  }
})

it('resolves complete and partial blocks once and reuses the inverse order without rebinding children', () => {
  const scene = new Container()
  const full = scene.addChild(new Container())
  const partial = scene.addChild(new Container())
  const parents = new WeakMap([
    [full, scene],
    [partial, scene]
  ])
  const positions = new PartitionPositions(parents)
  const a = full.addChild(new Container({ x: 1 }))
  const b = full.addChild(new Container({ x: 2 }))
  const c = partial.addChild(new Container({ x: 3 }))
  const d = partial.addChild(new Container({ x: 4 }))
  const fixed = partial.addChild(new Container({ x: 5 }))

  partial.position.set(10, 12)
  const belongs = vi.spyOn(parents, 'has')

  const send = (members: Container[], coords: number[]) =>
    positions.set(
      members,
      { x: Float64Array.from(coords), y: new Float64Array(members.length) },
      true
    )

  try {
    const members = [a, c, b, d]

    send(members, [21, 32, 22, 34])
    expect
      .soft(belongs.mock.calls.filter(([owner]) => owner === partial))
      .toHaveLength(1)
    expect([full.x, partial.x, c.x, d.x, fixed.x, fixed.y]).toEqual([
      20, 0, 32, 34, 15, 12
    ])
    belongs.mockClear()
    const children = vi.spyOn(full.children, Symbol.iterator)

    send(members.reverse(), [4, 2, 3, 1])
    expect([a.x + full.x, b.x + full.x, c.x, d.x]).toEqual([1, 2, 3, 4])
    send(members.reverse(), [41, 53, 42, 54])
    expect([full.x, c.x, d.x, fixed.x, fixed.y]).toEqual([40, 53, 54, 15, 12])
    expect.soft(belongs).not.toHaveBeenCalled()
    expect.soft(children).not.toHaveBeenCalled()
    children.mockRestore()
    positions.restore(b)
    b.position.set(100, 0)
    send(members.reverse(), [7, 21, 9, 13])
    expect([a.x + full.x, b.x + full.x, c.x, d.x]).toEqual([13, 21, 9, 7])
    positions.invalidate()
    send([b, d, a, c], [22, 4, 14, 3])
    expect(belongs).toHaveBeenCalled()
    expect([a.x + full.x, b.x + full.x, c.x, d.x]).toEqual([14, 22, 3, 4])
    send([a, c, a, d], [3, 8, 7, 9])
    expect([a.x + full.x, b.x + full.x, c.x, d.x]).toEqual([7, 22, 8, 9])
    send([d, a, c, a], [2, 4, 8, 12])
    expect([a.x + full.x, b.x + full.x, c.x, d.x]).toEqual([12, 22, 8, 2])
  } finally {
    belongs.mockRestore()
    scene.destroy({ children: true })
  }
})
