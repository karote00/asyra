// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { EntityTypes, setElementGeometryLocalBounds } from '@asyra/utils'
import { RenderGraphics, type RenderLayerRegistration } from '@asyra/core'
import { registerSelectionOverlayRenderLayer } from '../render-layers/selection-overlay-render-layer.js'
import { PresetSystemPropertyKeys } from '../system-property-keys.js'

interface OverlayGraphicsProbe {
  moveTo: (x: number, y: number) => unknown
  lineTo: (x: number, y: number) => unknown
}

interface OverlayProbeInput {
  renderElement: object
  sceneElement: object
  renderById?: (id: string) => object
  viewport?: { x: number; y: number; scale: number }
  getSelectionBounds?: () => {
    x: number
    y: number
    width: number
    height: number
  } | null
  selectedIds?: string[]
  hoveredElementId?: string | null
}

const createOverlayProbe = ({
  renderElement,
  sceneElement,
  renderById,
  getSelectionBounds,
  viewport = { x: 0, y: 0, scale: 1 },
  selectedIds = [],
  hoveredElementId = null
}: OverlayProbeInput) => {
  let registration: RenderLayerRegistration | undefined

  registerSelectionOverlayRenderLayer(
    (nextRegistration) => {
      registration = nextRegistration
    },
    {
      getSelectionBounds,
      renderSelectionStore: { elementSelection: new Set<string>() },
      render: {
        getElementById: vi.fn(renderById ?? (() => renderElement)),
        getViewportPosition: vi.fn(() => ({ x: viewport.x, y: viewport.y })),
        getViewportScale: vi.fn(() => viewport.scale)
      },
      sceneTree: {
        getElementById: vi.fn(() => sceneElement)
      },
      systemContext: {
        getManagedProperty: vi.fn((key: string) =>
          key === PresetSystemPropertyKeys.HOVERED_ELEMENT_ID
            ? hoveredElementId
            : null
        )
      },
      getSelection: vi.fn(() => ({
        getSelectedIds: () => selectedIds
      }))
    } as unknown as Parameters<typeof registerSelectionOverlayRenderLayer>[1]
  )

  if (!registration) {
    throw new Error('Selection overlay registration was not created')
  }

  const layer = registration.layer as
    { children?: OverlayGraphicsProbe[] } | undefined
  const graphics = layer?.children?.[0]

  if (!graphics) {
    throw new Error('Selection overlay graphics was not created')
  }

  return { registration, graphics }
}

describe('selection overlay render layer', () => {
  it.each([['a'], ['a', 'b']].map((ids) => ({ ids })))(
    'draws the shared workspace bounds for $ids without measuring presentation geometry',
    ({ ids }) => {
      const getBounds = vi.fn(() => {
        throw Error('Unexpected presentation read')
      })
      const getSelectionBounds = vi.fn(() => ({
        x: 25,
        y: 30,
        width: 80,
        height: 90
      }))
      const { registration, graphics } = createOverlayProbe({
        renderElement: { getBounds },
        sceneElement: { get: () => EntityTypes.GROUP },
        selectedIds: ids,
        viewport: { x: -10, y: 20, scale: 2 },
        getSelectionBounds
      })
      const move = vi.spyOn(graphics, 'moveTo')

      registration.update?.()
      expect(move).toHaveBeenCalledWith(40, 80)
      expect(move).toHaveBeenCalledWith(200, 260)
      expect(getBounds).not.toHaveBeenCalled()
      expect(getSelectionBounds).toHaveBeenCalledTimes(1)
    }
  )

  it('projects the visible union once without reading multi-selected vector topology', () => {
    const a = new RenderGraphics()
    const b = new RenderGraphics()
    const getAllComputedData = vi.fn(() => ({}))
    const ids = ['a', 'b']

    for (const element of [a, b]) {
      setElementGeometryLocalBounds(
        element as Parameters<typeof setElementGeometryLocalBounds>[0],
        { x: 0, y: 0, width: 20, height: 10 }
      )
      element.width = 20
      element.height = 10
    }

    b.position.set(70, 30)
    const renderById = vi.fn((id: string) => (id === 'a' ? a : b))
    const matrix = vi.spyOn(a, 'worldTransform', 'get')
    const { registration, graphics } = createOverlayProbe({
      renderElement: a,
      renderById,
      sceneElement: {
        get: () => 'vector',

        getAllComputedData
      },
      selectedIds: ids,
      hoveredElementId: 'a'
    })
    const line = vi.spyOn(graphics, 'lineTo')

    expect(registration.update?.()).toBe(true)
    expect(line.mock.calls).toEqual([
      [90, 0],
      [90, 40],
      [0, 40],
      [0, 0]
    ])
    expect(getAllComputedData).not.toHaveBeenCalled()
    expect(matrix).toHaveBeenCalledTimes(1)
    expect(registration.update?.()).toBe(false)
    b.position.set(80, 11)
    expect(registration.update?.()).toBe(true)
    expect(line.mock.calls.slice(-4)).toEqual([
      [100, 0],
      [100, 21],
      [0, 21],
      [0, 0]
    ])
    expect(getAllComputedData).not.toHaveBeenCalled()
    expect(matrix).toHaveBeenCalledTimes(3)
    expect(renderById.mock.calls.flat()).toEqual(['a', 'b', 'a', 'b', 'a', 'b'])
    b.rotation = Math.PI / 2
    expect(registration.update?.()).toBe(true)
    expect(line.mock.calls.at(-3)?.[0]).toBeCloseTo(80)
    expect(line.mock.calls.at(-3)?.[1]).toBeCloseTo(31)
    b.rotation = 0
    b.scale.set(-2, 1)
    b.position.set(30, 10)
    expect(registration.update?.()).toBe(true)
    expect(line.mock.calls.slice(-4)).toEqual([
      [30, 0],
      [30, 20],
      [-10, 20],
      [-10, 0]
    ])
    ids.pop()
    expect(registration.update?.()).toBe(true)
    expect(getAllComputedData).toHaveBeenCalled()
  })

  it('resolves a shared parent once per union and follows parent transforms and reparenting', () => {
    const parent = new RenderGraphics()
    const a = parent.addChild(new RenderGraphics())
    const b = parent.addChild(new RenderGraphics())
    const read = vi.fn(() => 'vector')
    const world = vi.spyOn(parent, 'worldTransform', 'get')

    for (const element of [a, b]) {
      setElementGeometryLocalBounds(
        element as Parameters<typeof setElementGeometryLocalBounds>[0],
        { x: 0, y: 0, width: 10, height: 5 }
      )
      element.width = 10
      element.height = 5
    }

    b.position.set(20, 10)
    parent.position.set(100, 30)
    parent.scale.set(-2, 3)
    const { registration, graphics } = createOverlayProbe({
      renderElement: a,

      renderById: (id) => (id === 'a' ? a : b),

      sceneElement: { get: read },
      selectedIds: ['a', 'b']
    })
    const line = vi.spyOn(graphics, 'lineTo')

    expect(registration.update?.()).toBe(true)
    expect(line.mock.calls).toEqual([
      [100, 30],
      [100, 75],
      [40, 75],
      [40, 30]
    ])
    expect(world).toHaveBeenCalledTimes(1)

    parent.rotation = Math.PI / 2
    b.rotation = -Math.PI / 2
    expect(registration.update?.()).toBe(true)
    expect(world).toHaveBeenCalledTimes(2)
    expect(line.mock.calls.at(-1)?.[0]).toBeCloseTo(70)
    expect(line.mock.calls.at(-1)?.[1]).toBeCloseTo(-20)
    expect(line.mock.calls.at(-3)?.[0]).toBeCloseTo(100)
    expect(line.mock.calls.at(-3)?.[1]).toBeCloseTo(30)

    parent.removeChild(b)
    b.rotation = 0
    expect(registration.update?.()).toBe(true)
    expect(line.mock.calls.at(-1)?.[0]).toBeCloseTo(20)
    expect(line.mock.calls.at(-1)?.[1]).toBeCloseTo(10)
    expect(world).toHaveBeenCalledTimes(3)
    expect(read).not.toHaveBeenCalled()
  })

  it('projects selected bounds with the current transform during frame-aligned geometry updates', () => {
    const renderElement = {
      __geometryLocalBounds: null,
      getBounds: vi.fn(() => ({ x: 40, y: 20, width: 240, height: 160 })),
      toGlobal: vi.fn((point: { x: number; y: number }) => ({
        x: point.x + 120,
        y: point.y + 80
      })),
      worldTransform: {
        a: 1,
        b: 0,
        c: 0,
        d: 1,
        tx: 40,
        ty: 20
      }
    }

    setElementGeometryLocalBounds(renderElement, {
      x: 0,
      y: 0,
      width: 240,
      height: 160
    })

    const sceneElement = {
      get: vi.fn((key: string) => (key === 'type' ? 'rect' : undefined)),
      getAllComputedData: vi.fn(() => ({
        x: 120,
        y: 80,
        width: 240,
        height: 160
      }))
    }
    let registration: RenderLayerRegistration | undefined

    registerSelectionOverlayRenderLayer(
      (nextRegistration) => {
        registration = nextRegistration
      },
      {
        renderSelectionStore: { elementSelection: new Set<string>() },
        render: {
          getElementById: vi.fn(() => renderElement),
          getViewportPosition: vi.fn(() => ({ x: 0, y: 0 })),
          getViewportScale: vi.fn(() => 1)
        },
        sceneTree: {
          getElementById: vi.fn(() => sceneElement)
        },
        systemContext: {
          getManagedProperty: vi.fn(() => null)
        },
        getSelection: vi.fn(() => ({
          getSelectedIds: () => ['rect-1']
        }))
      } as unknown as Parameters<typeof registerSelectionOverlayRenderLayer>[1]
    )

    const layer = registration?.layer as
      { children?: OverlayGraphicsProbe[] } | undefined
    const graphics = layer?.children?.[0]

    expect(graphics).toBeDefined()
    if (!graphics) {
      return
    }

    const moveToSpy = vi.spyOn(graphics, 'moveTo')
    const lineToSpy = vi.spyOn(graphics, 'lineTo')

    try {
      expect(registration?.update?.()).toBe(true)
      expect(moveToSpy.mock.calls.slice(-4)).toEqual([
        [120, 80],
        [360, 80],
        [360, 240],
        [120, 240]
      ])
      expect(lineToSpy.mock.calls.slice(-4)).toEqual([
        [360, 80],
        [360, 240],
        [120, 240],
        [120, 80]
      ])
      expect(renderElement.toGlobal).toHaveBeenCalled()
      expect(renderElement.getBounds).not.toHaveBeenCalled()
    } finally {
      moveToSpy.mockRestore()
      lineToSpy.mockRestore()
    }
  })

  it('projects one selected official Group from current presentation bounds without a duplicate hover outline', () => {
    const renderElement = {
      getBounds: vi.fn(() => ({ x: 125, y: 85, width: 250, height: 170 })),
      worldTransform: {
        a: 1,
        b: 0,
        c: 0,
        d: 1,
        tx: 120,
        ty: 80
      }
    }
    const sceneElement = {
      get: vi.fn((key: string) =>
        key === 'type' ? EntityTypes.GROUP : undefined
      ),
      getAllComputedData: vi.fn(() => ({
        x: 120,
        y: 80,
        width: 20,
        height: 20
      }))
    }
    const { registration, graphics } = createOverlayProbe({
      renderElement,
      sceneElement,
      selectedIds: ['group-1'],
      hoveredElementId: 'group-1'
    })
    const moveToSpy = vi.spyOn(graphics, 'moveTo')
    const lineToSpy = vi.spyOn(graphics, 'lineTo')

    try {
      expect(registration.update?.()).toBe(true)
      expect(moveToSpy.mock.calls).toEqual([
        [125, 85],
        [375, 85],
        [375, 255],
        [125, 255]
      ])
      expect(lineToSpy.mock.calls).toEqual([
        [375, 85],
        [375, 255],
        [125, 255],
        [125, 85]
      ])
      expect(renderElement.getBounds).toHaveBeenCalled()
      expect(sceneElement.getAllComputedData).not.toHaveBeenCalled()
    } finally {
      moveToSpy.mockRestore()
      lineToSpy.mockRestore()
    }
  })

  it('projects a hovered nested Group from current world presentation bounds', () => {
    const renderElement = {
      getBounds: vi.fn(() => ({ x: 150, y: 100, width: 50, height: 100 })),
      worldTransform: {
        a: 0,
        b: 1,
        c: -1,
        d: 0,
        tx: 200,
        ty: 100
      }
    }
    const sceneElement = {
      get: vi.fn((key: string) =>
        key === 'type' ? EntityTypes.GROUP : undefined
      ),
      getAllComputedData: vi.fn(() => ({
        x: 30,
        y: 20,
        width: 100,
        height: 50
      }))
    }
    const { registration, graphics } = createOverlayProbe({
      renderElement,
      sceneElement,
      hoveredElementId: 'nested-group'
    })
    const moveToSpy = vi.spyOn(graphics, 'moveTo')
    const lineToSpy = vi.spyOn(graphics, 'lineTo')

    try {
      expect(registration.update?.()).toBe(true)
      expect(moveToSpy.mock.calls).toEqual([
        [150, 100],
        [200, 100],
        [200, 200],
        [150, 200]
      ])
      expect(lineToSpy.mock.calls).toEqual([
        [200, 100],
        [200, 200],
        [150, 200],
        [150, 100]
      ])
      expect(renderElement.getBounds).toHaveBeenCalled()
      expect(sceneElement.getAllComputedData).not.toHaveBeenCalled()
    } finally {
      moveToSpy.mockRestore()
      lineToSpy.mockRestore()
    }
  })

  it('fails closed when current Group presentation bounds are invalid', () => {
    const renderElement = {
      getBounds: vi.fn(() => ({
        x: 10,
        y: 20,
        width: Number.NaN,
        height: 160
      })),
      worldTransform: {
        a: 1,
        b: 0,
        c: 0,
        d: 1,
        tx: 10,
        ty: 20
      }
    }
    const sceneElement = {
      get: vi.fn((key: string) =>
        key === 'type' ? EntityTypes.GROUP : undefined
      ),
      getAllComputedData: vi.fn(() => ({
        x: 10,
        y: 20,
        width: 240,
        height: 160
      }))
    }
    const { registration, graphics } = createOverlayProbe({
      renderElement,
      sceneElement,
      selectedIds: ['group-1']
    })
    const lineToSpy = vi.spyOn(graphics, 'lineTo')

    try {
      expect(registration.update?.()).toBe(true)
      expect(lineToSpy).not.toHaveBeenCalled()
      expect(sceneElement.getAllComputedData).not.toHaveBeenCalled()
    } finally {
      lineToSpy.mockRestore()
    }
  })
})

it('does not draw stale selection or hover outlines for a suspended presentation', () => {
  const { registration, graphics } = createOverlayProbe({
    renderElement: { presentationSuppressed: true },
    sceneElement: { get: () => 'text' },
    selectedIds: ['text'],
    hoveredElementId: 'text'
  })
  const move = vi.spyOn(graphics, 'moveTo')

  registration.update?.()
  expect(move).not.toHaveBeenCalled()
})
