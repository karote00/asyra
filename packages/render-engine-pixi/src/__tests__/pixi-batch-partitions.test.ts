import { Container, Graphics, updateRenderGroupTransforms } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { PixiBatchPartitions } from '../pixi-batch-partitions.js'

const ordered = (parent: Container) =>
  parent.children.flatMap((child) =>
    child.isRenderGroup ? child.children : [child]
  )

describe('ordered native batch partitions', () => {
  it('preserves order and coordinates across insertion, removal, reorder and reparent', () => {
    const partitions = new PixiBatchPartitions()
    const parent = new Container({ x: 20, y: 30, scale: 2 })
    const children = Array.from(
      { length: 400 },
      (_, i) => new Container({ label: String(i), x: i, y: i })
    )
    const expected = [...children]

    children.forEach((child) => partitions.append(parent, child))
    expect(parent.children).toHaveLength(4)
    expect(ordered(parent).map((node) => node.label)).toEqual(
      expected.map((node) => node.label)
    )
    expect(children[200].getGlobalPosition()).toMatchObject({ x: 420, y: 430 })
    for (const [from, to] of [
      [10, 350],
      [200, 0],
      [399, 128],
      [0, 399],
      [3, 250]
    ]) {
      const child = expected[from]

      expected.splice(from, 1)
      expected.splice(to, 0, child)
      partitions.setIndex(parent, child, to)
      expect(ordered(parent).map((node) => node.label)).toEqual(
        expected.map((node) => node.label)
      )
      expect(
        parent.children.every((block) => block.children.length <= 128)
      ).toBe(true)
    }

    const untouchedTail = parent.children[parent.children.length - 1]
    const child = expected.shift()

    if (!child) {
      throw new Error('Missing first child')
    }

    partitions.remove(parent, child)
    expect(ordered(parent).map((node) => node.label)).toEqual(
      expected.map((node) => node.label)
    )
    expect(parent.children[parent.children.length - 1] === untouchedTail).toBe(
      true
    )
    const other = new Container()

    partitions.append(other, expected[130])
    expected.splice(130, 1)
    expect(ordered(parent).map((node) => node.label)).toEqual(
      expected.map((node) => node.label)
    )
    expect(other.children).toHaveLength(1)
    expect(() => partitions.setIndex(parent, expected[0], -1)).toThrow()
    partitions.dispose(parent)
    expect(parent.children).toHaveLength(0)
    expect(
      expected.every((node) => !node.destroyed && node.parent === null)
    ).toBe(true)
    expected.forEach((node) => node.destroy())
    child.destroy()
    other.destroy({ children: true })
    parent.destroy()
  })
  it('retains declared transform containers with independent and partially moved children', () => {
    const partitions = new PixiBatchPartitions()
    const parent = new Graphics({ isRenderGroup: true, x: 40, y: 10 })
    const items = Array.from(
      { length: 260 },
      (_, i) => new Container({ x: i - 45, y: 10 })
    )

    items.forEach((item) => partitions.append(parent, item))
    const selected = items.slice(1)
    const changes = {
      x: Float64Array.from(selected, (o) => o.x + 25),
      y: Float64Array.from(selected, (o) => o.y - 5)
    }
    const unchanged = vi.spyOn(items[180].position, 'set')

    partitions.setPositions(selected, changes)
    expect(items[0].getGlobalPosition()).toMatchObject({ x: -5, y: 20 })
    expect(items[180].getGlobalPosition()).toMatchObject({ x: 200, y: 15 })
    expect(unchanged).not.toHaveBeenCalled()
    expect(ordered(parent)).toEqual(items)
    partitions.setIndex(parent, items[180], 0)
    expect(items[180].getGlobalPosition()).toMatchObject({ x: 200, y: 15 })
    expect(ordered(parent)[0]).toBe(items[180])
    partitions.dispose(parent)
    items.forEach((item) => item.destroy())
    parent.destroy()
  })

  it('keeps small and graphics-owned child hierarchies direct', () => {
    const partitions = new PixiBatchPartitions()
    const parent = new Graphics()

    for (let i = 0; i < 150; i++) {
      partitions.append(parent, new Container())
    }

    expect(parent.children).toHaveLength(150)
    expect(parent.children.every((node) => !node.isRenderGroup)).toBe(true)
    partitions.dispose(parent)
    parent.destroy({ children: true })
  })
})

describe('semantic container reparent work', () => {
  it('updates an edited descendant after reparent without updating its unchanged sibling', () => {
    const scene = new Container({ isRenderGroup: true })
    const source = new Graphics({ isRenderGroup: true })
    const target = new Graphics({ isRenderGroup: true, x: 100 })
    const group = new Graphics({ isRenderGroup: true, x: 20 })
    const changed = new Container({ x: 10 })
    const stable = new Container({ x: 40 })

    scene.addChild(source, target)
    source.addChild(group)
    group.addChild(changed, stable)
    const root = scene.renderGroup

    if (!root) {
      throw new Error('Missing root render group')
    }

    updateRenderGroupTransforms(root, true)
    const changedUpdates = vi.spyOn(changed, 'updateLocalTransform')
    const stableUpdates = vi.spyOn(stable, 'updateLocalTransform')

    try {
      target.addChild(group)
      group.x = -80
      updateRenderGroupTransforms(root, true)
      expect(changedUpdates).not.toHaveBeenCalled()
      expect(stableUpdates).not.toHaveBeenCalled()
      changed.x = 15
      changed.alpha = 0.5
      changed.visible = false
      updateRenderGroupTransforms(root, true)
      expect(changedUpdates).toHaveBeenCalledOnce()
      expect(stableUpdates).not.toHaveBeenCalled()
      expect(changed.localTransform.tx).toBe(15)
      expect(changed.groupAlpha).toBe(0.5)
      expect(changed.globalDisplayStatus).not.toBe(7)
      expect(changed.parentRenderGroup).toBe(group.renderGroup)
      changed.visible = true
      group.setChildIndex(changed, 1)
      updateRenderGroupTransforms(root, true)
      expect(changed.globalDisplayStatus).toBe(7)
      expect(group.children).toEqual([stable, changed])
      expect(changed.getGlobalPosition().x).toBe(35)
      expect(stable.getGlobalPosition().x).toBe(60)
      changedUpdates.mockClear()
      stableUpdates.mockClear()
      target.x = 150
      target.alpha = 0.5
      updateRenderGroupTransforms(root, true)
      expect(changedUpdates).not.toHaveBeenCalled()
      expect(stableUpdates).not.toHaveBeenCalled()
      expect(group.renderGroup?.worldAlpha).toBe(0.5)
      expect(changed.getGlobalPosition().x).toBe(85)
      expect(stable.getGlobalPosition().x).toBe(110)
    } finally {
      changedUpdates.mockRestore()
      stableUpdates.mockRestore()
      scene.destroy({ children: true })
    }
  })

  it('retains the recorded subtree transforms while avoiding descendant render membership rebuilds', () => {
    const measure = (isolated: boolean) => {
      const source = new Container({ isRenderGroup: true })
      const target = new Container({ isRenderGroup: true, x: 40, y: 60 })
      const counts = [6150, 9400, 1189, 8800]
      const roots = counts.map((count) => {
        const root = new Graphics({ isRenderGroup: isolated })

        for (let i = 0; i < count; i++) {
          root.addChild(new Container({ x: i, y: i % 30 }))
        }

        source.addChild(root)

        return root
      })
      const leaf = roots[1].children[128]
      const before = leaf.getGlobalPosition().clone()
      const renderGroup = target.renderGroup

      if (!renderGroup) {
        throw new Error('Missing target render group')
      }

      const calls = vi.spyOn(renderGroup, 'addChild')

      if (!source.renderGroup) {
        throw new Error('Missing source render group')
      }

      updateRenderGroupTransforms(source.renderGroup, true)
      const descendants = new Set(roots.flatMap((root) => root.children))
      const originalUpdate = Container.prototype.updateLocalTransform
      let descendantTransforms = 0
      const updates = vi
        .spyOn(Container.prototype, 'updateLocalTransform')
        .mockImplementation(function (this: Container) {
          if (descendants.has(this)) {
            descendantTransforms++
          }

          return originalUpdate.call(this)
        })

      roots.forEach((root) => {
        target.addChild(root)
        root.position.set(-40, -60)
      })
      updateRenderGroupTransforms(renderGroup, true)
      const count = calls.mock.calls.length

      updates.mockRestore()

      expect(leaf.getGlobalPosition()).toEqual(before)
      expect(target.children).toEqual(roots)
      expect(roots.map((root) => root.children.length)).toEqual(counts)
      calls.mockRestore()
      source.destroy({ children: true })
      target.destroy({ children: true })

      return { membership: count, descendantTransforms }
    }

    expect(measure(false)).toEqual({
      membership: 25543,
      descendantTransforms: 25539
    })
    expect(measure(true)).toEqual({ membership: 4, descendantTransforms: 0 })
  })
})

describe('partition translation', () => {
  const row = (x: number, y: number) => ({
    changes: [
      { key: 'y', after: y },
      { key: 'x', after: x }
    ]
  })

  it('moves complete blocks without rewriting descendants and restores logical coordinates before edits', () => {
    const partitions = new PixiBatchPartitions()
    const scene = new Container({ x: 5, scale: 2 })
    const children = Array.from(
      { length: 257 },
      (_, i) => new Container({ x: i })
    )

    for (const child of children) {
      partitions.append(scene, child)
    }

    const order = [...children].reverse()
    const writes = vi.fn()

    for (const child of children) {
      const set = child.position.set.bind(child.position)

      child.position.set = (...args) => {
        writes()

        return set(...args)
      }
    }

    for (const distance of [30, -10, 3.5]) {
      partitions.setPositions(
        order,
        distance === -10
          ? {
              x: Float64Array.from(order, (_, i) => 256 - i + distance),
              y: new Float64Array(order.length).fill(4)
            }
          : order.map((_, i) => row(256 - i + distance, 4))
      )
      expect(writes).not.toHaveBeenCalled()
      for (const [i, child] of children.entries()) {
        expect(child.getGlobalPosition()).toMatchObject({
          x: 5 + 2 * (i + distance),
          y: 8
        })
      }
    }

    partitions.setPositions([children[0]], [row(50, 10)])
    expect(children[0].getGlobalPosition()).toMatchObject({ x: 105, y: 20 })
    expect(children[1].getGlobalPosition()).toMatchObject({ x: 14, y: 8 })
    const extra = new Container({ x: 7 })

    partitions.append(scene, extra)
    expect(extra.getGlobalPosition()).toMatchObject({ x: 19, y: 0 })
    partitions.setIndex(scene, children[1], 180)
    expect(children[1].getGlobalPosition()).toMatchObject({ x: 14, y: 8 })
    for (let i = 128; i < 257; i++) {
      expect(children[i].getGlobalPosition()).toMatchObject({
        x: 12 + 2 * i,
        y: 8
      })
    }

    partitions.dispose(scene)
    expect(children[200].x).toBe(203.5)
    scene.destroy()
  })

  it('reuses local positions only for unchanged blocks across independent edits', () => {
    const partitions = new PixiBatchPartitions()
    const parent = new Container()
    const children = Object.freeze(
      Array.from({ length: 256 }, (_, i) => new Container({ x: i, y: -i }))
    )

    children.forEach((child) => partitions.append(parent, child))
    const x = Float64Array.from(children, (_, i) => i + 5)
    const y = Float64Array.from(children, (_, i) => 7 - i)
    const read = vi.spyOn(children[210], 'x', 'get')

    try {
      partitions.setPositions(children, { x, y })
      read.mockClear()
      for (let i = 0; i < children.length; i++) {
        x[i] -= 9
        y[i] += 8
      }

      partitions.setPositions(children, { x, y })
      expect(read).not.toHaveBeenCalled()
      expect(children[210].getGlobalPosition()).toMatchObject({
        x: 206,
        y: -195
      })

      partitions.setPositions([children[18]], [row(99, 100)])
      read.mockClear()
      partitions.setPositions(children, { x, y })
      expect(read).not.toHaveBeenCalled()
      expect(children[18].getGlobalPosition()).toMatchObject({ x: 14, y: -3 })
      expect(children[210].getGlobalPosition()).toMatchObject({
        x: 206,
        y: -195
      })

      // An individual command restores a translated block before changing one axis.
      partitions.restorePosition(children[210])
      children[210].y = 42
      partitions.setPositions(children, { x, y })
      expect(children[210].getGlobalPosition()).toMatchObject({
        x: 206,
        y: -195
      })
    } finally {
      read.mockRestore()
      partitions.dispose(parent)
      parent.destroy({ children: true })
    }
  })

  it('writes each child once when a complete translation becomes nonuniform', () => {
    const partitions = new PixiBatchPartitions()
    const parent = new Container()
    const children = Array.from(
      { length: 256 },
      (_, i) => new Container({ x: i })
    )

    children.forEach((child) => partitions.append(parent, child))
    const write = vi.spyOn(children[15].position, 'set')

    try {
      partitions.setPositions(
        children,
        children.map((_, i) => row(i + 8, 5))
      )
      expect(write).not.toHaveBeenCalled()

      const target = (i: number) => (i === 15 ? 15.0000001 : i)

      partitions.setPositions(
        children,
        children.map((_, i) => row(target(i), 12))
      )
      expect(write).toHaveBeenCalledExactlyOnceWith(target(15), 12)
      expect(children[15].getGlobalPosition().x).toBe(target(15))
      partitions.setPositions(
        children,
        children.map((_, i) => row(i, 12))
      )
      expect(children[15].getGlobalPosition()).toMatchObject({ x: 15, y: 12 })
    } finally {
      write.mockRestore()
      partitions.dispose(parent)
      parent.destroy({ children: true })
    }
  })

  it('does not infer complete membership from counts or round unequal deltas', () => {
    const partitions = new PixiBatchPartitions()
    const scene = new Container()
    const children = Array.from({ length: 256 }, () => new Container())

    for (const child of children) {
      partitions.append(scene, child)
    }

    const members = [...children]

    members[7] = children[1]
    partitions.setPositions(
      members,
      members.map((_, i) => row(i === 230 ? 2.0000001 : 2, 5))
    )
    expect(children[7].getGlobalPosition()).toMatchObject({ x: 0, y: 0 })
    expect(children[230].getGlobalPosition()).toMatchObject({
      x: 2.0000001,
      y: 5
    })
    expect(children[231].getGlobalPosition()).toMatchObject({ x: 2, y: 5 })
    partitions.setPositions(
      children,
      children.map((child) => row(child.x + 1, child.y + 1))
    )
    partitions.remove(scene, children[9])
    expect(children[9].getGlobalPosition()).toMatchObject({ x: 3, y: 6 })
    partitions.dispose(scene)
    scene.destroy()
  })
})

it('reuses membership across position rows while reevaluating deltas and structural changes', () => {
  const partitions = new PixiBatchPartitions()
  const parent = new Container()
  const objects = Array.from({ length: 256 }, () => new Container())

  for (const child of objects) {
    partitions.append(parent, child)
  }

  const move = (x: number, y: number) => ({
    changes: [
      { key: 'x', after: x },
      { key: 'y', after: y }
    ]
  })

  const block = parent.children[0]
  const enumerate = vi.spyOn(block.children, Symbol.iterator)

  try {
    partitions.setPositions(
      objects,
      objects.map(() => move(40, 6))
    )
    enumerate.mockClear()
    partitions.setPositions(
      [...objects],
      objects.map(() => move(50, 7))
    )
    expect(enumerate).not.toHaveBeenCalled()
    expect(block.x).toBe(50)
    partitions.setPositions(
      objects,
      objects.map((_, i) => move(i === 17 ? 25 : 1, 4))
    )
    expect(objects[17].getGlobalPosition()).toMatchObject({ x: 25, y: 4 })
    expect(objects[18].getGlobalPosition()).toMatchObject({ x: 1, y: 4 })
    partitions.setIndex(parent, objects[17], 230)
    partitions.setPositions(
      objects,
      objects.map(() => move(0, 0))
    )
    for (const child of objects) {
      expect(child.getGlobalPosition()).toMatchObject({ x: 0, y: 0 })
    }

    partitions.setPositions(
      [...objects].reverse(),
      objects.map((_, i) => move(i, 0))
    )
    expect(objects[17].getGlobalPosition()).toMatchObject({ x: 238, y: 0 })
  } finally {
    enumerate.mockRestore()
    partitions.dispose(parent)
    parent.destroy()
  }
})
