// @vitest-environment node
import { RecordingRenderEngine } from '@asyra/render-engine/testing'
import { afterEach, expect, it, vi } from 'vitest'
import {
  RenderContainer,
  RenderGraphics,
  RenderPoint,
  RenderObjectRuntime
} from '../types/render-object.js'
import {
  setElementGeometryLocalBounds,
  subscribeToDiagnosticCounters
} from '@asyra/utils'
import { RegionIndex } from '../queries/region-index.js'
import { SceneRegionQuery } from '../queries/scene-region-query.js'

afterEach(() => {
  vi.restoreAllMocks()
})

function drawing() {
  const engine = new RecordingRenderEngine({
    name: 'region-invalidation',
    capabilities: ['objects', 'graphics', 'local-content-bounds']
  })
  const { root } = engine.initialize({ host: {}, width: 300, height: 200 })
  const runtime = new RenderObjectRuntime(engine, root)
  const view = new RenderContainer()
  const workspace = view.addChild(new RenderContainer())

  runtime.attachRoot(view)
  const query = vi.fn(() => ({
    type: 'bounds' as const,
    bounds: { x: 0, y: 0, width: 5, height: 5 }
  }))

  engine.query = query
  runtime.engine.updateObjectPositions = () => true

  return { workspace, runtime, query }
}

const point = (x: number) => ({
  x,
  y: 1,
  width: 0,
  height: 0,
  purpose: 'interaction' as const
})

it('invalidates each affected ancestor once even with interleaved siblings and a directly moved parent', () => {
  const { workspace } = drawing()
  const parent = workspace.addChild(new RenderGraphics())
  const left = parent.addChild(new RenderGraphics())
  const right = parent.addChild(new RenderGraphics())
  const a = left.addChild(new RenderGraphics())
  const b = right.addChild(new RenderGraphics())
  const c = left.addChild(new RenderGraphics())

  for (const node of [parent, left, right, a, b, c]) {
    node.regionMember = true
  }

  expect(workspace.queryRegion(point(1))).toHaveLength(6)
  const shared = vi.spyOn(parent, 'hasOwnInteractionGeometry', 'get')
  const siblings = vi.spyOn(left, 'hasOwnInteractionGeometry', 'get')
  const rows = [10, 20, 30, 50].map((x) => ({
    changes: [
      { key: 'x', after: x },
      { key: 'y', after: 0 }
    ]
  }))

  expect(RenderGraphics.updatePositions([a, b, c, left], rows)).toBe(true)
  expect(shared).toHaveBeenCalledOnce()
  expect(siblings).toHaveBeenCalledOnce()
  expect(workspace.queryRegion(point(51))).toEqual([left])
  expect(workspace.queryRegion(point(61))).toEqual([a])
  expect(workspace.queryRegion(point(81))).toEqual([c])
  expect(workspace.queryRegion(point(21))).toEqual([b])
  expect(workspace.queryRegion(point(1))).toEqual([right, parent])
})

it('evicts local content between repeated position writes even without an intervening region read', () => {
  const { workspace, runtime, query } = drawing()
  const parent = workspace.addChild(new RenderContainer())
  const a = parent.addChild(new RenderGraphics())
  const b = parent.addChild(new RenderGraphics())
  const nodes = Object.freeze([a, b])

  workspace.queryRegion(point(1))
  const visits = vi.spyOn(SceneRegionQuery.prototype, 'change')

  for (let i = 0; i < 3; i++) {
    visits.mockClear()
    runtime.invalidatePositions(nodes)
    query.mockClear()
    parent.getPresentationLocalBounds()
    parent.getPresentationLocalBounds()
    expect(query).toHaveBeenCalledOnce()
    expect(visits).toHaveBeenCalledTimes(i === 1 ? 0 : 2)
    if (i === 1) {
      workspace.queryRegion(point(1))
    }
  }
})

it('does not visit cleared local ancestors again until there is new content to evict', () => {
  const { workspace, runtime, query } = drawing()
  const parent = workspace.addChild(new RenderContainer())
  const child = parent.addChild(new RenderGraphics())
  const nodes = Object.freeze([child])
  const read = vi.fn(() => parent)

  Object.defineProperty(child, 'parent', { get: read, configurable: true })
  parent.getPresentationLocalBounds()
  runtime.invalidatePositions(nodes)
  expect(read).toHaveBeenCalledOnce()
  runtime.invalidatePositions(nodes)
  expect(read).toHaveBeenCalledOnce()
  parent.getPresentationLocalBounds()
  runtime.invalidatePositions(nodes)
  expect(read).toHaveBeenCalledTimes(2)
  parent.getPresentationLocalBounds()
  expect(query).toHaveBeenCalledTimes(3)
})

it('refreshes a new parent after reattachment and keeps mutable inputs independent', () => {
  const { workspace, runtime, query } = drawing()
  const first = workspace.addChild(new RenderContainer())
  const next = workspace.addChild(new RenderContainer())
  const a = first.addChild(new RenderGraphics())
  const b = first.addChild(new RenderGraphics())
  const fixed = Object.freeze([a])

  runtime.invalidatePositions(fixed)
  next.addChild(a)
  next.getPresentationLocalBounds()
  runtime.invalidatePositions(fixed)
  next.getPresentationLocalBounds()
  expect(query).toHaveBeenCalledTimes(2)

  const moving = [b]

  first.getPresentationLocalBounds()
  moving[0] = a
  runtime.invalidatePositions(moving)
  moving[0] = b
  runtime.invalidatePositions(moving)
  query.mockClear()
  next.getPresentationLocalBounds()
  first.getPresentationLocalBounds()
  expect(query).toHaveBeenCalledTimes(2)
})

it('keeps accepted coordinates without constructing an unrequested point and updates exposed points in place', () => {
  const { workspace, runtime } = drawing()
  const a = workspace.addChild(new RenderGraphics())
  const b = workspace.addChild(new RenderGraphics())
  const retained = b.position

  const points = () =>
    Object.values(Object.getOwnPropertyDescriptors(a)).filter(
      (slot) =>
        slot.value instanceof RenderPoint &&
        slot.value !== a.scale &&
        slot.value !== a.skew
    )

  const nodes = Object.freeze([a, b])
  const order = {}

  const move = (x: number) =>
    RenderGraphics.updatePositions(
      nodes,
      nodes.map((_, i) => ({ changes: [{ key: 'x', after: x + i }] })),
      { keys: ['x'], after: [Float64Array.of(x, x + 1)], order }
    )

  const fields = Object.keys(a)

  expect(fields).toContain('position')
  expect.soft(points()).toHaveLength(0)
  a.x = 1
  a.y = 3
  retained.set(5, 7)
  expect(move(9)).toBe(true)
  expect(move(11)).toBe(true)
  expect.soft(points()).toHaveLength(0)
  expect([a.x, a.y, b.x, b.y]).toEqual([11, 3, 12, 7])
  expect(b.position).toBe(retained)
  expect(retained).toMatchObject({ x: 12, y: 7 })
  const first = a.position

  expect(Object.keys(a)).toEqual(fields)
  expect({ ...a }.position).toBe(first)
  expect(first).toMatchObject({ x: 11, y: 3 })
  expect(move(14)).toBe(true)
  expect(first).toMatchObject({ x: 14, y: 3 })
  runtime.engine.updateObjectPositions = () => false
  expect(move(20)).toBe(false)
  expect(first).toMatchObject({ x: 14, y: 3 })
  expect(retained).toMatchObject({ x: 15, y: 7 })
  workspace.removeChild(a)
  first.set(19, 17)
  expect([a.x, a.y]).toEqual([19, 17])
  workspace.addChild(a)
  a.x = 21
  a.y = 25
  expect(a.position).toBe(first)
  expect(first).toMatchObject({ x: 21, y: 25 })
})

it('settles the final absolute placement once and skips a reversed batch entirely', () => {
  const { workspace } = drawing()
  const nodes = Object.freeze([
    workspace.addChild(new RenderGraphics()),
    workspace.addChild(new RenderGraphics())
  ])

  const position = (x: number) =>
    RenderGraphics.updatePositions(
      nodes,
      nodes.map(() => ({
        changes: [
          { key: 'x', after: x },
          { key: 'y', after: 0 }
        ]
      }))
    )

  expect(workspace.queryRegion(point(1))).toEqual(nodes)
  const writes = vi.spyOn(RegionIndex.prototype, 'set')
  const bounds = vi.spyOn(nodes[0], 'getInteractionBounds')
  const linear = vi.spyOn(nodes[1], 'localTransform', 'get')

  expect(position(25)).toBe(true)
  expect(position(0)).toBe(true)
  expect(workspace.queryRegion(point(1))).toEqual(nodes)
  expect.soft(writes).not.toHaveBeenCalled()
  expect.soft(bounds).not.toHaveBeenCalled()
  expect.soft(linear).not.toHaveBeenCalled()
  writes.mockClear()
  expect(position(20)).toBe(true)
  expect(position(-10)).toBe(true)
  expect(workspace.queryRegion(point(-9))).toEqual(nodes)
  expect(workspace.queryRegion(point(1))).toEqual([])
  expect(writes).toHaveBeenCalledTimes(2)
  expect(bounds).not.toHaveBeenCalled()
  expect(linear).not.toHaveBeenCalled()
})

it.each([true, false])(
  'keeps the last observed projection independent per purpose (interaction first %s)',
  (interactionFirst) => {
    const { workspace } = drawing()
    const node = workspace.addChild(new RenderGraphics())

    setElementGeometryLocalBounds(node, { x: 0, y: 0, width: 2, height: 2 })

    const read = (x: number, interaction: boolean) =>
      workspace.queryRegion({
        ...point(x),
        purpose: interaction ? ('interaction' as const) : undefined
      })

    expect(read(1, true)).toEqual([node])
    expect(read(4, false)).toEqual([node])
    const local = vi.spyOn(node, 'getInteractionBounds')
    const content = vi.spyOn(node, 'getPresentationLocalBounds')
    const write = vi.spyOn(RegionIndex.prototype, 'set')

    node.x = 100
    expect(read(101, interactionFirst)).toEqual([node])
    node.x = 0
    expect(read(1, !interactionFirst)).toEqual([node])
    expect(read(101, interactionFirst)).toEqual([])
    expect(read(4, true)).toEqual([])
    expect(read(4, false)).toEqual([node])
    expect(write).toHaveBeenCalledTimes(2)
    expect(local).not.toHaveBeenCalled()
    expect(content).not.toHaveBeenCalled()
  }
)

it('retains independent geometry damage when a translation is reversed before a query', () => {
  const { workspace } = drawing()
  const node = workspace.addChild(new RenderGraphics())

  setElementGeometryLocalBounds(node, { x: 0, y: 0, width: 2, height: 2 })
  expect(workspace.queryRegion(point(4))).toEqual([])
  node.x = 20
  setElementGeometryLocalBounds(node, { x: 0, y: 0, width: 5, height: 2 })
  node.clear().rect(0, 0, 5, 2)
  node.x = 0
  expect(workspace.queryRegion(point(4))).toEqual([node])
})

it('projects absolute endpoints without accumulating floating-point drift through a transformed parent', () => {
  const { workspace } = drawing()
  const parent = workspace.addChild(new RenderContainer())
  const leaf = parent.addChild(new RenderGraphics())

  const include = (node: unknown) => node === leaf

  const local = { x: -3.2, y: 0.1, width: 12.347, height: 3.917 }

  setElementGeometryLocalBounds(leaf, local)
  parent.scale.set(-1.25, 1.7)
  parent.rotation = 0.37
  leaf.skew.set(0.13, -0.5)

  const sample = () => {
    const b = leaf.getBoundsRelativeTo(workspace, undefined, local)

    for (const x of [b.x, b.x + b.width]) {
      const y = b.y + b.height

      expect(workspace.queryRegion({ ...point(x), y }, include)).toEqual([leaf])
    }

    expect(
      workspace.queryRegion({ ...point(b.x + b.width + 1e-6), y: b.y }, include)
    ).toEqual([])
  }

  sample()
  const read = vi.spyOn(leaf, 'getInteractionBounds')

  for (const x of [1e8, 0.12345, -53120.15, 0.019, 0]) {
    leaf.position.set(x, 3 * x)
    parent.position.set(-x, x / 7)
    sample()
  }

  expect(read).not.toHaveBeenCalled()
  parent.scale.set(3, -2)
  sample()
})

it('settles a pending translation before a newly attached child and forgets detached placements', () => {
  const { workspace } = drawing()
  const parent = workspace.addChild(new RenderGraphics())
  const child = workspace.addChild(new RenderGraphics())

  parent.regionMember = child.regionMember = true
  expect(workspace.queryRegion(point(1))).toEqual([parent, child])
  parent.x = 50
  child.x = 20
  parent.addChild(child)
  expect(workspace.queryRegion(point(71))).toEqual([child])
  child.x = 80
  parent.removeChild(child)
  expect(workspace.queryRegion(point(131))).toEqual([])
  workspace.addChild(child)
  expect(workspace.queryRegion(point(81))).toEqual([child])
})

it('settles pending placements only once across simultaneous sibling, ancestor and linear changes', () => {
  const { workspace } = drawing()
  const parent = workspace.addChild(new RenderContainer())
  const leaf = parent.addChild(new RenderGraphics())
  const other = parent.addChild(new RenderGraphics())

  const include = (node: unknown) => node === leaf || node === other

  workspace.queryRegion(point(1), include)
  const writes = vi.spyOn(RegionIndex.prototype, 'set')

  leaf.x = 10
  other.x = -3
  parent.x = 70
  leaf.scale.set(2, 2)
  expect(workspace.queryRegion(point(89), include)).toEqual([leaf])
  expect(workspace.queryRegion(point(69), include)).toEqual([other])
  expect(writes).toHaveBeenCalledTimes(2)
})

it('reports the measurement count for every lookup including unchanged and translated placements', () => {
  const { workspace } = drawing()
  const leaf = workspace.addChild(new RenderGraphics())
  const counts: number[] = []
  const release = subscribeToDiagnosticCounters((key, count) => {
    if (key === 'region-query:bounds-read') {
      counts.push(count)
    }
  })

  try {
    expect(workspace.queryRegion(point(1))).toEqual([leaf])
    expect(workspace.queryRegion(point(1))).toEqual([leaf])
    leaf.x = 10
    expect(workspace.queryRegion(point(11))).toEqual([leaf])
    leaf.clear().rect(0, 0, 5, 2)
    expect(workspace.queryRegion(point(11))).toEqual([leaf])
    expect(counts).toEqual([1, 0, 0, 1])
  } finally {
    release()
  }
})

it('scans changed edges only and matches fresh region queries after edits and reversals', () => {
  const { workspace } = drawing()
  const children = Array.from({ length: 100 }, (_, i) => {
    const item = workspace.addChild(new RenderGraphics())

    item.label = 'item-' + i
    item.x = i * 256
    setElementGeometryLocalBounds(item, { x: 0, y: 0, width: 15, height: 10 })

    return item
  })
  const sequence = {}

  const enclose = (id: string) => id === 'item-40'

  const sample = (x: number, width: number, y = 0, height = 12) => {
    const region = {
      x,
      width,
      y,
      height,
      purpose: 'interaction' as const,
      enclose
    }
    const result = workspace.queryRegion({ ...region, sequence })

    expect(result.map((n) => n.label)).toEqual(
      workspace.queryRegion(region).map((n) => n.label)
    )
  }

  const base = {
    x: 0,
    y: 0,
    width: 20000,
    height: 12,
    sequence,
    enclose,
    purpose: 'interaction' as const
  }

  const initial = workspace.queryRegion(base)
  const overlay = workspace.parent?.addChild(new RenderGraphics())

  if (!overlay) {
    throw new Error('Expected a workspace sibling')
  }

  overlay.x = 12
  let checks = 0
  const stop = subscribeToDiagnosticCounters((key, value) => {
    if (key === 'region-query:candidate-check') {
      checks += value
    }
  })

  try {
    expect(workspace.queryRegion({ ...base, width: 20100 })).toBe(initial)
    expect(checks).toBeLessThan(20)
  } finally {
    stop()
  }

  sample(12, 10240)
  sample(0, 10255)
  sample(10240, 15)
  sample(10240, 0)
  sample(0, 20000)
  workspace.setChildIndex(children[7], 1)
  sample(0, 20000)
  children[7].renderable = false
  sample(0, 20000)
  children[4].visible = false
  sample(0, 20000)
  children[5].x += 50000
  sample(0, 20000)
  workspace.removeChild(children[9])
  sample(0, 20000)
  sample(-4, 8100, 10, 0)
  sample(1, 12000, -10, 15)
  sample(19000, 10000, -3, 21)
})

it('delivers only changed document ranks and resets after invalidation', () => {
  const { workspace } = drawing()
  const items = Array.from({ length: 40 }, (_, i) => {
    const leaf = workspace.addChild(new RenderGraphics())

    leaf.label = String(i)
    leaf.x = i * 20
    setElementGeometryLocalBounds(leaf, { x: 0, y: 0, width: 8, height: 8 })

    return leaf
  })
  const sequence = {}

  const sample = (width: number) =>
    workspace.queryRegionChanges({
      x: 0,
      y: 0,
      width,
      height: 10,
      sequence,
      purpose: 'interaction'
    })

  const initial = sample(760)

  expect(initial.reset).toBe(true)
  expect(
    initial.added.toSorted((a, b) => a.rank - b.rank).map((item) => item.id)
  ).toEqual(items.slice(0, 39).map((item) => item.label))
  const retained = vi.spyOn(items[10], 'label', 'get')

  expect(sample(780)).toEqual({
    reset: false,
    added: [{ rank: 39, id: '39' }],
    removed: []
  })
  expect(sample(785)).toEqual({ reset: false, added: [], removed: [] })
  expect(sample(760).removed).toEqual([39])
  expect(retained).not.toHaveBeenCalled()
  items[8].visible = false
  const next = sample(760)

  expect(next.reset).toBe(true)
  expect(next.added.some((item) => item.id === '8')).toBe(false)
  expect(initial.added).toHaveLength(39)
})
