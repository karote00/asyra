import { RegionIndex } from '../queries/region-index.js'
import { SceneRegionQuery } from '../queries/scene-region-query.js'
// @vitest-environment node
import {
  setElementGeometryLocalBounds,
  subscribeToDiagnosticCounters
} from '@asyra/utils'
import { describe, expect, it, vi } from 'vitest'
import { RecordingRenderEngine } from '@asyra/render-engine/testing'
import {
  RenderContainer,
  RenderGraphics,
  RenderObjectRuntime
} from '../types/render-object.js'

const setup = () => {
  const engine = new RecordingRenderEngine({
    name: 'region-query',
    capabilities: ['objects', 'graphics', 'local-content-bounds']
  })
  const { root } = engine.initialize({ host: {}, width: 640, height: 480 })
  const runtime = new RenderObjectRuntime(engine, root)
  const viewport = new RenderContainer()
  const workspace = new RenderContainer()

  viewport.addChild(workspace)
  runtime.attachRoot(viewport)
  const queries = vi.fn(() => ({
    type: 'bounds' as const,
    bounds: { x: 0, y: 0, width: 10, height: 10 }
  }))

  engine.query = queries

  return { viewport, workspace, runtime, queries }
}

describe('workspace region query lifetime', () => {
  it('keeps fixed geometry and negative children independent of content measurement and nonpainting parents', () => {
    const { workspace, queries } = setup()
    const frame = workspace.addChild(new RenderGraphics())
    const group = frame.addChild(new RenderGraphics())

    group.transformGroup = true
    const leaf = group.addChild(new RenderGraphics())
    const geometry = { x: 0, y: 0, width: 60, height: 45 }

    setElementGeometryLocalBounds(frame, geometry)
    setElementGeometryLocalBounds(leaf, { ...geometry, width: 5, height: 5 })
    leaf.x = -20
    const inside = {
      x: 44,
      y: 33,
      width: 2,
      height: 3,
      purpose: 'interaction' as const
    }
    const outside = { ...inside, x: -19, y: 2 }

    queries.mockClear()

    const enclose = (id: string) => id === 'fixed'

    frame.label = 'fixed'
    expect(workspace.queryRegion({ ...inside, enclose })).toEqual([])
    expect(workspace.queryRegion({ ...inside, ...geometry, enclose })).toEqual([
      frame
    ])
    expect(workspace.queryRegion(inside)).toEqual([frame])
    expect(workspace.queryRegion(outside)).toEqual([leaf])
    const measure = vi.spyOn(frame, 'getInteractionBounds')

    leaf.x = -40
    expect(workspace.queryRegion(outside)).toEqual([])
    expect(measure).not.toHaveBeenCalled()
    expect(workspace.queryRegion(inside)).toEqual([frame])
    expect(queries).not.toHaveBeenCalled()
    expect(workspace.queryRegion({ x: 2, y: 2, width: 2, height: 2 })).toEqual([
      group,
      frame
    ])
    expect(workspace.queryRegion(inside)).toEqual([frame])
    expect(workspace.queryRegion({ ...outside, x: -39 })).toEqual([leaf])
    measure.mockClear()
    queries.mockClear()
    leaf.x = -55
    expect(workspace.queryRegion({ ...outside, x: -54 })).toEqual([leaf])
    expect(measure).not.toHaveBeenCalled()
    expect(queries).not.toHaveBeenCalled()
    expect(workspace.queryRegion({ x: 2, y: 2, width: 2, height: 2 })).toEqual([
      group,
      frame
    ])
    expect(queries).toHaveBeenCalled()
    expect(measure).not.toHaveBeenCalled()
    leaf.x = -35
    expect(
      workspace.queryRegion({ x: -34, y: 2, width: 1, height: 1 })
    ).toEqual([leaf])
    expect(workspace.queryRegion({ ...outside, x: -34 })).toEqual([leaf])
    group.removeChild(leaf)
    expect(workspace.queryRegion({ ...outside, x: -34 })).toEqual([])
    expect(
      workspace.queryRegion({ x: -34, y: 2, width: 1, height: 1 })
    ).toEqual([])
    setElementGeometryLocalBounds(frame, { ...geometry, width: 30 })
    frame.clear().rect(0, 0, 30, 45)
    expect(workspace.queryRegion(inside)).toEqual([])
  })

  it('admits a stable invalidation once until measurement and invalidates again after a query', () => {
    const { workspace, runtime } = setup()
    const node = workspace.addChild(new RenderGraphics())
    const nodes = Object.freeze([node])
    const region = { x: 0, y: 0, width: 10, height: 10 }

    workspace.queryRegion(region)
    const parent = vi.spyOn(SceneRegionQuery.prototype, 'change')

    runtime.invalidatePositions(nodes)
    const initial = parent.mock.calls.length

    expect(initial).toBe(1)
    runtime.invalidatePositions(nodes)
    expect(parent.mock.calls.length).toBe(initial)
    workspace.queryRegion(region)
    parent.mockClear()
    runtime.invalidatePositions(nodes)
    expect(parent.mock.calls.length).toBe(initial)
    parent.mockRestore()
  })

  it('retains the native stroke envelope beyond the geometric path', () => {
    const { workspace, queries } = setup()
    const shape = workspace.addChild(new RenderGraphics())

    shape.regionMember = true
    setElementGeometryLocalBounds(shape, { x: 0, y: 0, width: 10, height: 10 })
    shape.rect(0, 0, 10, 10).stroke({ width: 4 })
    queries.mockReturnValue({
      type: 'bounds',
      bounds: { x: -2, y: -2, width: 14, height: 14 }
    })
    const point = {
      x: -1,
      y: 5,
      width: 0,
      height: 0,
      purpose: 'interaction' as const
    }

    expect(workspace.queryRegion(point)).toEqual([shape])
    shape.clear().rect(0, 0, 10, 10).fill(0)
    expect(workspace.queryRegion(point)).toEqual([])
    const child = shape.addChild(new RenderGraphics())

    child.rect(0, 0, 10, 10).stroke({ width: 4 })
    expect(workspace.queryRegion(point)).toEqual([shape])
    child.clear()
    expect(workspace.queryRegion(point)).toEqual([])
  })

  it('keeps internal drawing nodes out of the document interaction traversal', () => {
    const { workspace, queries } = setup()
    const shape = workspace.addChild(new RenderGraphics())
    const child = shape.addChild(new RenderGraphics())
    const transform = vi.spyOn(child, 'getTransformRelativeTo')
    const bounds = { x: 0, y: 0, width: 10, height: 8 }

    setElementGeometryLocalBounds(shape, bounds)
    shape.regionMember = true

    const include = (node: { regionMember: boolean }) => node.regionMember

    const region = { ...bounds, purpose: 'interaction' as const }

    expect(workspace.queryRegion(region, include)).toEqual([shape])
    expect(queries).not.toHaveBeenCalled()
    expect(transform).not.toHaveBeenCalled()
    child.clear().rect(-6, 0, 10, 8).fill(0)
    expect(workspace.queryRegion(region, include)).toEqual([shape])
    expect(transform).not.toHaveBeenCalled()
  })

  it('resolves each region transform once, including ancestor motion and local geometry edits', () => {
    const { workspace } = setup()
    const parent = workspace.addChild(new RenderContainer())
    const child = parent.addChild(new RenderGraphics())
    const transform = vi.spyOn(child, 'getTransformRelativeTo')

    const include = (node: unknown) => node === child

    const bounds = { x: 0, y: 0, width: 10, height: 10 }

    expect(workspace.queryRegion(bounds, include)).toEqual([child])
    expect(transform).toHaveBeenCalledTimes(1)
    parent.x = 30
    expect(workspace.queryRegion(bounds, include)).toEqual([])
    expect(transform).toHaveBeenCalledTimes(1)
    // Graphics can resize via their geometry bounds, so a redraw must
    // revalidate the transform even when the resulting matrix is identical.
    child.clear().rect(0, 0, 8, 8)
    expect(workspace.queryRegion({ ...bounds, x: 32 }, include)).toEqual([
      child
    ])
    expect(transform).toHaveBeenCalledTimes(2)
    expect(workspace.queryRegion(bounds, include)).toEqual([])
    expect(transform).toHaveBeenCalledTimes(2)
  })

  it('shares the parent transform across siblings and preserves transformed edges', () => {
    const { workspace } = setup()
    const parent = workspace.addChild(new RenderContainer({ x: 20, y: 10 }))

    parent.scale.set(-2, 3)
    parent.rotation = Math.PI / 2
    const [a, b] = [0, 20].map((x) =>
      parent.addChild(new RenderContainer({ x }))
    )
    const parentRead = vi.spyOn(parent, 'localTransform', 'get')

    const include = (node: unknown) => node === a || node === b

    expect(
      workspace.queryRegion({ x: -9, y: -10, width: 0, height: 2 }, include)
    ).toEqual([a])
    expect(
      workspace.queryRegion({ x: 10, y: -41, width: 0, height: 1 }, include)
    ).toEqual([b])
    expect(parentRead).toHaveBeenCalledOnce()
    parent.x = 100
    expect(
      workspace.queryRegion({ x: 90, y: -41, width: 0, height: 1 }, include)
    ).toEqual([b])
    expect(parentRead).toHaveBeenCalledOnce()
  })

  it('reuses stable ancestor transforms and resolves a later dirty ancestor before its children', () => {
    const { workspace } = setup()
    const parent = workspace.addChild(new RenderContainer({ x: 100 }))
    const nested = parent.addChild(new RenderContainer({ x: 10 }))
    const a = nested.addChild(new RenderGraphics())
    const b = nested.addChild(new RenderGraphics())

    const include = (node: unknown) => node === a || node === b

    const point = { x: 110, y: 1, width: 0, height: 0 }
    const parentRead = vi.spyOn(parent, 'localTransform', 'get')
    const nestedRead = vi.spyOn(nested, 'localTransform', 'get')

    expect(workspace.queryRegion(point, include)).toEqual([a, b])
    parentRead.mockClear()
    nestedRead.mockClear()
    a.x = -50
    b.x = 50
    expect(workspace.queryRegion({ ...point, x: 60 }, include)).toEqual([a])
    expect(workspace.queryRegion({ ...point, x: 160 }, include)).toEqual([b])
    expect(parentRead).not.toHaveBeenCalled()
    expect(nestedRead).not.toHaveBeenCalled()

    b.x = 60
    a.x = -60
    parent.x = 200
    expect(workspace.queryRegion({ ...point, x: 270 }, include)).toEqual([b])
    expect(workspace.queryRegion({ ...point, x: 150 }, include)).toEqual([a])
    expect(workspace.queryRegion({ ...point, x: 170 }, include)).toEqual([])
    expect(parentRead).not.toHaveBeenCalled()
    expect(nestedRead).not.toHaveBeenCalled()
  })

  it('submits current handle order and values to an independent engine after a permutation', () => {
    const { workspace, runtime } = setup()
    const a = workspace.addChild(new RenderGraphics())
    const b = workspace.addChild(new RenderGraphics())
    const graphics = [a, b]
    const after = [new Float64Array([3, 5]), new Float64Array([7, 9])] as const
    const rows = graphics.map((_, i) => ({
      changes: [
        { key: 'x', after: after[0][i] },
        { key: 'y', after: after[1][i] }
      ]
    }))
    const batch = { order: {}, keys: ['x', 'y'] as const, after }
    const submitted: unknown[] = []

    runtime.engine.updateObjectPositions = (handles, _rows, positions) => {
      submitted.push([handles.slice(), positions?.x[0], positions?.y[1]])

      return true
    }

    expect(RenderGraphics.updatePositions(graphics, rows, batch)).toBe(true)
    graphics.reverse()
    expect(RenderGraphics.updatePositions(graphics, rows, batch)).toBe(true)
    expect(submitted).toEqual([
      [[a.getEngineHandle(), b.getEngineHandle()], 3, 9],
      [[b.getEngineHandle(), a.getEngineHandle()], 3, 9]
    ])
    expect([a.x, b.x]).toEqual([5, 3])
  })

  it('retains accepted XY rows for reattachment and updates regions without measuring unchanged geometry', () => {
    const { workspace, runtime, queries } = setup()
    const a = workspace.addChild(new RenderGraphics())
    const b = workspace.addChild(new RenderGraphics())
    const nested = a.addChild(new RenderGraphics())
    const update = vi.fn(() => false)
    const region = { x: 48, y: 22, width: 10, height: 10 }
    const rows = [
      {
        changes: [
          { key: 'y', after: 22 },
          { key: 'x', after: 48 }
        ]
      },
      {
        changes: [
          { key: 'x', after: -60 },
          { key: 'y', after: 2 }
        ]
      }
    ]

    expect(workspace.queryRegion(region)).toEqual([])
    workspace.getPresentationLocalBounds()
    queries.mockClear()
    expect(RenderGraphics.updatePositions([a, b], rows)).toBe(false)
    runtime.engine.updateObjectPositions = update
    const foreign = setup().workspace.addChild(new RenderGraphics())

    expect(RenderGraphics.updatePositions([a, foreign], rows)).toBe(false)
    expect(update).not.toHaveBeenCalled()
    expect(RenderGraphics.updatePositions([a, b], rows)).toBe(false)
    expect(a.position).toMatchObject({ x: 0, y: 0 })
    workspace.getPresentationLocalBounds()
    expect(queries).not.toHaveBeenCalled()

    update.mockReturnValue(true)
    const scalar = vi.spyOn(runtime.engine, 'execute')

    expect(RenderGraphics.updatePositions([a, b], rows)).toBe(true)
    expect(update).toHaveBeenLastCalledWith(
      [a.getEngineHandle(), b.getEngineHandle()],
      rows
    )
    expect(scalar).not.toHaveBeenCalled()
    expect(a.position).toMatchObject({ x: 48, y: 22 })
    expect(b.getEngineProperties()).toMatchObject({ x: -60, y: 2 })
    const hits = workspace.queryRegion(region)

    expect(hits).toHaveLength(2)
    expect(hits[0]).toBe(nested)
    expect(hits[1]).toBe(a)
    expect(queries).not.toHaveBeenCalled()
    workspace.getPresentationLocalBounds()
    expect(queries).toHaveBeenCalledExactlyOnceWith({
      type: 'get-local-content-bounds',
      object: workspace.getEngineHandle()
    })
    runtime.destroyObject(b)
    scalar.mockClear()
    runtime.attachNode(b)
    expect(scalar).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'create-object',
        properties: expect.objectContaining({ x: -60, y: 2 })
      })
    )
  })

  it('retains workspace extents through pan/zoom and only measures changed content', () => {
    const { workspace, viewport, queries } = setup()
    const children = Array.from(
      { length: 2000 },
      (_, i) => new RenderContainer({ x: i * 50, label: String(i) })
    )

    children.forEach((child) => workspace.addChild(child))
    expect(
      workspace.queryRegion({ x: 500, y: 0, width: 10, height: 10 })
    ).toEqual([children[10]])
    expect(queries).toHaveBeenCalledTimes(2000)
    queries.mockClear()
    for (let i = 1; i <= 20; i++) {
      viewport.x = i * 100
      viewport.scale.set(i)
      expect(
        workspace.queryRegion({ x: 500, y: 0, width: 10, height: 10 })
      ).toEqual([children[10]])
    }

    expect(queries).not.toHaveBeenCalled()
    children[10].x = 600
    expect(
      workspace.queryRegion({ x: 500, y: 0, width: 10, height: 10 })
    ).toEqual([])
    expect(queries).not.toHaveBeenCalled()
    const bounds = vi.spyOn(children[100], 'getPresentationLocalBounds')

    children[10].width = 20
    workspace.queryRegion({ x: 600, y: 0, width: 10, height: 10 })
    expect(bounds).not.toHaveBeenCalled()
  })
  it('reuses descendant extents after a world-position-preserving reparent', () => {
    const { workspace } = setup()
    const group = new RenderContainer({ x: 100, label: 'group' })
    const child = new RenderContainer({ x: 20, label: 'child' })

    group.addChild(child)
    workspace.addChild(group)
    const region = { x: 120, y: 0, width: 10, height: 10 }

    expect(workspace.queryRegion(region)).toEqual([child])
    const reads = vi.spyOn(child, 'getPresentationLocalBounds')
    const writes = vi.spyOn(RegionIndex.prototype, 'set')
    const wrapper = new RenderContainer({ x: 50, label: 'wrapper' })

    workspace.addChild(wrapper)
    wrapper.addChild(group)
    group.x = 50
    expect(workspace.queryRegion(region)).toEqual([child])
    expect(reads).not.toHaveBeenCalled()
    expect(writes.mock.calls.some(([node]) => node === child)).toBe(false)
    child.x = 40
    expect(workspace.queryRegion(region)).toEqual([])
    expect(reads).not.toHaveBeenCalled()
    expect(writes.mock.calls.filter(([node]) => node === child)).toHaveLength(1)
    writes.mockRestore()
  })

  it('keeps independent descendant changes when an ancestor keeps its workspace transform', () => {
    const { workspace } = setup()
    const group = new RenderContainer({ x: 100 })
    const nested = new RenderContainer()
    const stable = new RenderContainer({ x: 20 })
    const changed = new RenderContainer({ x: 20 })

    nested.addChild(stable)
    nested.addChild(changed)
    group.addChild(nested)
    workspace.addChild(group)
    const region = { x: 120, y: 0, width: 10, height: 10 }

    expect(workspace.queryRegion(region)).toEqual([stable, changed])
    const stableReads = vi.spyOn(stable, 'getPresentationLocalBounds')
    const wrapper = new RenderContainer({ x: 50 })

    workspace.addChild(wrapper)
    wrapper.addChild(group)
    group.x = 50
    changed.x = 40
    const added = new RenderContainer({ x: 20 })

    nested.addChild(added)
    expect(workspace.queryRegion(region)).toEqual([stable, added])
    expect(stableReads).not.toHaveBeenCalled()
    nested.removeChild(added)
    expect(workspace.queryRegion(region)).toEqual([stable])
    nested.addChild(added)
    expect(workspace.queryRegion(region)).toEqual([stable, added])
  })

  it('matches a fresh index across nested geometry, visibility, reorder and membership changes', () => {
    const { workspace } = setup()
    const group = new RenderGraphics()
    const nested = new RenderContainer()
    const a = new RenderContainer({ x: 20, label: 'a' })
    const b = new RenderContainer({ x: 40, label: 'b' })

    group.addChild(nested)
    nested.addChild(a)
    nested.addChild(b)
    group.x = 100
    workspace.addChild(group)
    const regions = [
      { x: 0, y: 0, width: 500, height: 500 },
      { x: 120, y: 0, width: 10, height: 10 },
      { x: 140, y: 0, width: 10, height: 10 }
    ]

    const compare = () => {
      const retained = regions.map((region) =>
        workspace.queryRegion(region).map((node) => node.label)
      )

      workspace.releaseRegionQuery()
      const fresh = regions.map((region) =>
        workspace.queryRegion(region).map((node) => node.label)
      )

      expect(retained).toEqual(fresh)
    }

    compare()
    const wrapper = new RenderContainer({ x: 50 })

    workspace.addChild(wrapper)
    wrapper.addChild(group)
    group.x = 50
    a.x = 40
    nested.setChildIndex(a, 1)
    compare()
    setElementGeometryLocalBounds(group, { x: 0, y: 0, width: 10, height: 10 })
    group.width = 20
    group.clear().rect(0, 0, 10, 10)
    compare()
    group.visible = false
    compare()
    group.visible = true
    setElementGeometryLocalBounds(group, { x: 0, y: 0, width: 20, height: 10 })
    group.clear().rect(0, 0, 20, 10)
    compare()
    nested.removeChild(a)
    compare()
    nested.addChildAt(a, 0)
    compare()
    workspace.addChild(nested)
    group.destroy()
    compare()
  })

  it('updates transformed descendants, removal, reparent, order and visibility', () => {
    const { workspace } = setup()
    const group = new RenderContainer({ x: 100, label: 'group' })
    const a = new RenderContainer({ x: 20, label: 'a' })
    const b = new RenderContainer({ x: 20, label: 'b' })

    group.addChild(a)
    group.addChild(b)
    workspace.addChild(group)
    const region = { x: 120, y: 0, width: 10, height: 10 }

    expect(workspace.queryRegion(region)).toEqual([a, b])
    group.setChildIndex(b, 0)
    expect(workspace.queryRegion(region)).toEqual([b, a])
    group.rotation = Math.PI / 2
    expect(workspace.queryRegion(region)).toEqual([])
    expect(
      workspace.queryRegion({ x: 90, y: 20, width: 10, height: 10 })
    ).toEqual([b, a])
    group.visible = false
    expect(
      workspace.queryRegion({ x: 90, y: 20, width: 10, height: 10 })
    ).toEqual([])
    group.visible = true
    group.rotation = 0
    workspace.addChild(a)
    expect(workspace.queryRegion(region)).toEqual([b])
    b.destroy()
    expect(workspace.queryRegion(region)).toEqual([])
    workspace.removeChildren()
    expect(
      workspace.queryRegion({ x: -1000, y: -1000, width: 2000, height: 2000 })
    ).toEqual([])
  })
  it('indexes only requested document nodes while internal geometry invalidates their bounds', () => {
    const { workspace, queries } = setup()
    const element = new RenderContainer({ label: 'document' })
    const helper = new RenderContainer({ label: 'internal' })

    element.addChild(helper)
    workspace.addChild(element)

    const include = (node: import('../types/render-object.js').RenderNode) =>
      node === element

    const region = { x: 0, y: 0, width: 1, height: 1 }

    expect(workspace.queryRegion(region, include)).toEqual([element])
    expect(queries).toHaveBeenCalledTimes(1)
    queries.mockClear()
    helper.x = 10
    expect(workspace.queryRegion(region, include)).toEqual([element])
    expect(queries).toHaveBeenCalledTimes(1)
    queries.mockClear()
    workspace.queryRegion(region, include)
    expect(queries).not.toHaveBeenCalled()
    const counters: Record<string, number> = {}
    const dispose = subscribeToDiagnosticCounters((name, value) => {
      counters[name] = (counters[name] ?? 0) + value
    })

    try {
      element.addChild(new RenderContainer({ label: 'second-internal' }))
      workspace.queryRegion(region, include)
      expect(counters['region-query:order-visit'] ?? 0).toBe(0)
    } finally {
      dispose()
    }
  })
  it('retires the workspace index explicitly when document projection is cleared', () => {
    const { workspace } = setup()
    const child = new RenderContainer()

    workspace.addChild(child)
    const bounds = vi.spyOn(child, 'getPresentationLocalBounds')
    const region = { x: 0, y: 0, width: 1, height: 1 }

    workspace.queryRegion(region)
    workspace.queryRegion(region)
    expect(bounds).toHaveBeenCalledTimes(1)
    workspace.releaseRegionQuery()
    workspace.queryRegion(region)
    expect(bounds).toHaveBeenCalledTimes(2)
  })
  it('refreshes descendant extents when authored geometry changes dimension scaling', () => {
    const { workspace } = setup()
    const group = new RenderGraphics()
    const geometry = group as RenderGraphics & {
      __geometryLocalBounds: {
        x: number
        y: number
        width: number
        height: number
      }
    }

    geometry.__geometryLocalBounds = { x: 0, y: 0, width: 10, height: 10 }
    group.width = 20
    const child = new RenderContainer({ x: 10 })

    group.addChild(child)
    workspace.addChild(group)
    const region = { x: 25, y: 0, width: 1, height: 1 }

    expect(workspace.queryRegion(region)).toContain(child)
    setElementGeometryLocalBounds(group, { x: 0, y: 0, width: 20, height: 10 })
    group.clear().rect(0, 0, 20, 10)
    expect(workspace.queryRegion(region)).not.toContain(child)
  })
  it('uses the same document coordinates as elementLocalToWorkspace for translated workspaces', () => {
    const { workspace, viewport } = setup()
    const child = new RenderContainer({ x: 10 })

    workspace.addChild(child)
    workspace.x = 100
    const documentPoint = viewport.toLocal(child.toGlobal({ x: 1, y: 1 }))

    expect(
      workspace.queryRegion({ ...documentPoint, width: 1, height: 1 })
    ).toContain(child)
    workspace.x = 200
    expect(
      workspace.queryRegion({ ...documentPoint, width: 1, height: 1 })
    ).not.toContain(child)
    expect(
      workspace.queryRegion({ x: 211, y: 1, width: 1, height: 1 })
    ).toContain(child)
  })
  it('validates before measurement and shares a single range between intersection and enclosure', () => {
    const { workspace, queries } = setup()
    const first = workspace.addChild(new RenderContainer())
    const second = workspace.addChild(new RenderContainer({ x: 8 }))
    const query = new SceneRegionQuery(
      workspace,
      (node) => node === first || node === second
    )
    const enclose = vi.fn(() => true)
    const width = vi.fn(() => 10)
    const bounds = {
      x: 0,
      y: 0,

      get width() {
        return width()
      },

      height: 10,
      enclose
    }

    queries.mockClear()
    expect(() =>
      query.query({
        x: Number.MAX_VALUE,
        width: Number.MAX_VALUE,
        y: 0,
        height: 1
      })
    ).toThrow(/bounds/)
    expect(queries).not.toHaveBeenCalled()
    expect(query.query(bounds)).toEqual([first])
    expect(enclose).toHaveBeenCalledTimes(1)
    expect(width).toHaveBeenCalledTimes(1)
    width.mockReturnValue(18)
    expect(query.query(bounds)).toEqual([first, second])
    expect(enclose).toHaveBeenCalledTimes(1)
    expect(width).toHaveBeenCalledTimes(2)
  })

  it('rejects unavailable projection and malformed regions', () => {
    expect(() =>
      new RenderContainer().queryRegion({ x: 0, y: 0, width: 1, height: 1 })
    ).toThrow(/unavailable/)
    const { workspace } = setup()

    expect(() =>
      workspace.queryRegion({ x: 0, y: 0, width: -1, height: 1 })
    ).toThrow(/bounds/)
  })
})

it('reuses the axis-aligned transform for translations and still applies later rotation, scale and skew', () => {
  const graphic = new RenderGraphics()
  const cos = vi.spyOn(Math, 'cos')
  const sin = vi.spyOn(Math, 'sin')

  try {
    graphic.scale.set(-2, 3)
    graphic.position.set(5, 4)
    const a = graphic.localTransform

    graphic.position.set(7, 6)
    const b = graphic.localTransform
    const calls = cos.mock.calls.length + sin.mock.calls.length

    expect(a).toMatchObject({ a: -2, d: 3, tx: 5, ty: 4 })
    expect(b).toMatchObject({ a: -2, d: 3, tx: 7, ty: 6 })
    expect(calls).toBe(0)
    graphic.rotation = Math.PI / 2
    graphic.skew.set(Math.PI / 2, 0)
    expect(graphic.localTransform.b).toBeCloseTo(-2)
    expect(graphic.localTransform.d).toBeCloseTo(3)
  } finally {
    cos.mockRestore()
    sin.mockRestore()
  }
})

it('composes a partial position with the retained axis without creating a second change', () => {
  const { workspace, runtime } = setup()
  const g = workspace.addChild(new RenderGraphics())

  g.y = 91
  const rows = [{ changes: [{ key: 'x', after: 21 }] }]
  let submitted: number[] = []

  runtime.engine.updateObjectPositions = (_handles, changes, positions) => {
    expect(changes).toBe(rows)
    submitted = positions ? [positions.x[0], positions.y[0]] : []

    return !!positions
  }

  expect(
    RenderGraphics.updatePositions([g], rows, {
      order: {},
      keys: ['x'],
      after: [Float64Array.of(21)]
    })
  ).toBe(true)
  expect(submitted).toEqual([21, 91])
  expect([g.x, g.y]).toEqual(submitted)
  expect(rows[0].changes).toHaveLength(1)
})

it('reads each shared ancestor once within a region query and rechecks presentation in the next query', () => {
  const { workspace } = setup()
  const group = workspace.addChild(new RenderContainer())
  const left = group.addChild(new RenderContainer())
  const right = group.addChild(new RenderContainer())
  const leaves = [left, right, left, right].map((parent) =>
    parent.addChild(new RenderContainer())
  )
  const query = new SceneRegionQuery(workspace, (node) =>
    leaves.some((leaf) => leaf === node)
  )
  const bounds = { x: 0, y: 0, width: 20, height: 20 }
  const ordered = [leaves[0], leaves[2], leaves[1], leaves[3]]

  expect(query.query(bounds)).toEqual(ordered)
  const visible = vi.spyOn(group, 'visible', 'get')
  const renderable = vi.spyOn(left, 'renderable', 'get')

  expect(query.query(bounds)).toEqual(ordered)
  expect.soft(visible).toHaveBeenCalledTimes(1)
  expect.soft(renderable).toHaveBeenCalledTimes(1)
  group.visible = false
  visible.mockClear()
  expect(query.query(bounds)).toEqual([])
  expect.soft(visible).toHaveBeenCalledTimes(1)
  group.visible = true
  left.renderable = false
  expect(query.query(bounds)).toEqual(ordered.slice(2))
  const resume = right.suspendPresentation()

  expect(query.query(bounds)).toEqual([])
  resume()
  expect(query.query(bounds)).toEqual(ordered.slice(2))
  left.renderable = true
  expect(query.query(bounds)).toEqual(ordered)
})

it('rechecks ancestor visibility after calling an external enclosure predicate', () => {
  const { workspace } = setup()
  const group = workspace.addChild(new RenderContainer())
  const leaves = ['a', 'b', 'c'].map((label) =>
    group.addChild(new RenderContainer({ label }))
  )
  const query = new SceneRegionQuery(workspace, (node) =>
    leaves.some((leaf) => leaf === node)
  )
  let calls = 0

  expect(
    query.query({
      x: 1,
      y: 1,
      width: 1,
      height: 1,

      enclose: () => {
        group.visible = ++calls !== 2

        return false
      }
    })
  ).toHaveLength(2)
  expect(calls).toBe(3)
})

it('uses existing document order for dense queries without sorting ranks and keeps sparse results ordered', () => {
  const { workspace } = setup()
  const leaves = Array.from({ length: 99 }, (_, i) =>
    workspace.addChild(
      new RenderContainer({ x: i % 2 ? i * 10 : 1000 + i * 10 })
    )
  )
  const all = { x: 0, y: 0, width: 2000, height: 25 }
  const sort = vi.spyOn(Uint32Array.prototype, 'sort')

  try {
    const result = workspace.queryRegion(all)

    expect(
      result.map((node) => leaves.indexOf(node as RenderContainer))
    ).toEqual(leaves.map((_, i) => i))
    expect.soft(sort).not.toHaveBeenCalled()
    leaves[31].visible = false
    leaves[64].renderable = false
    workspace.addChildAt(leaves[97], 0)
    const expected = [
      leaves[97],
      ...leaves.filter((_, i) => i !== 31 && i !== 64 && i !== 97)
    ]

    expect(workspace.queryRegion(all)).toEqual(expected)
    expect.soft(sort).not.toHaveBeenCalled()
    expect(workspace.queryRegion({ ...all, x: 949, width: 28 })).toEqual([
      leaves[97],
      leaves[95]
    ])
  } finally {
    sort.mockRestore()
  }
})
