import { RecordingRenderEngine } from '@asyra/render-engine/testing'
import { expect, it, vi } from 'vitest'
import core, { runTransaction } from '@asyra/core'
import { RenderGraphics, RenderMesh } from '@asyra/render'
import {
  registerSpatialMesh,
  SPATIAL_MESH_COMPONENT,
  SpatialMeshPropertyOwners,
  SpatialMeshDefaults,
  SPATIAL_MESH_RENDER_STRATEGY,
  SPATIAL_MESH_SCHEMAS
} from '../spatial.js'
const SPATIAL_MESH_PROPERTY = SpatialMeshPropertyOwners.scale.type

it('keeps raw scene visibility out of property projection', () => {
  const dispose = registerSpatialMesh(core)

  try {
    const Constructor = core.getPropertyComponent(SPATIAL_MESH_PROPERTY)

    if (!Constructor) {
      throw new Error('Missing spatial property definition')
    }

    const property = new Constructor({
      id: 'spatial-owner',
      type: SPATIAL_MESH_PROPERTY
    })

    expect(property.getValue()).not.toHaveProperty('visible')
    expect(property.save()).not.toHaveProperty('visible')
  } finally {
    dispose()
  }
})
it('registers only on explicit request, rejects duplicate installation and cleans ordinary Core relations', () => {
  expect(core.getPropertySchema(SPATIAL_MESH_PROPERTY)).toBeUndefined()
  const dispose = registerSpatialMesh(core)

  expect(core.getPropertySchema(SPATIAL_MESH_PROPERTY)).toBeDefined()
  expect(
    core.getRegistration({ kind: 'component', key: SPATIAL_MESH_COMPONENT })
  ).toBeDefined()
  expect(() => registerSpatialMesh(core)).toThrow()
  dispose()
  dispose()
  expect(core.getPropertySchema(SPATIAL_MESH_PROPERTY)).toBeUndefined()
  expect(
    core.getRegistration({
      kind: 'render-strategy',
      key: SPATIAL_MESH_COMPONENT
    })
  ).toBeUndefined()
})
it('rolls back completed registrations after a strategy failure without retaining partial definitions', () => {
  const register = core.registerRenderStrategy

  core.registerRenderStrategy = vi.fn(() => {
    throw new Error('Rejected strategy')
  })
  try {
    expect(() => registerSpatialMesh(core)).toThrow('Rejected strategy')
  } finally {
    core.registerRenderStrategy = register
  }

  expect(core.getPropertySchema(SPATIAL_MESH_PROPERTY)).toBeUndefined()
  expect(
    core.getRegistration({ kind: 'component', key: SPATIAL_MESH_COMPONENT })
  ).toBeUndefined()
})
it('retains a native mesh while independent properties update through the standard strategy', () => {
  const graphic = new RenderGraphics()
  const data = {
    id: 'entity',
    ...SpatialMeshDefaults,
    visible: true
  } as Parameters<typeof SPATIAL_MESH_RENDER_STRATEGY>[1]
  const scale = SPATIAL_MESH_SCHEMAS.find(
    (schema) => schema.type === SpatialMeshPropertyOwners.scale.type
  )?.fields[0]

  if (!scale) {
    throw new Error('Missing scale schema')
  }

  expect(scale.validate?.([1, 1, 1])).toBe(true)
  expect(scale.validate?.([0, 1, 1])).toBe(false)
  SPATIAL_MESH_RENDER_STRATEGY(graphic, data)
  const mesh = graphic.children[0]

  expect(mesh).toBeInstanceOf(RenderMesh)
  expect(mesh.projectionIdentity).toEqual({
    visualId: 'entity',
    elementId: 'entity'
  })
  const update = vi.spyOn(mesh as RenderMesh, 'update')

  for (let i = 0; i < 5; i++) {
    SPATIAL_MESH_RENDER_STRATEGY(graphic, { ...data, visible: false })
  }

  expect(graphic.children).toHaveLength(1)
  expect(graphic.visible).toBe(false)
  expect(update).not.toHaveBeenCalled()
  SPATIAL_MESH_RENDER_STRATEGY(graphic, { ...data, position: [1, 0, 0] })
  expect(update).toHaveBeenCalledTimes(1)
  graphic.destroy()
})

it('rejects invalid runtime property writes and restores defaults on invalid load', () => {
  const cleanup = registerSpatialMesh(core)

  try {
    const Constructor = core.getPropertyComponent(SPATIAL_MESH_PROPERTY)

    if (!Constructor) {
      throw new Error('Missing property component')
    }

    const instance = new Constructor({
      id: 'spatial-prop',
      type: SPATIAL_MESH_PROPERTY
    })
    const before = instance.get('scale')

    instance.set('scale', [0, 1, 1])
    expect(instance.get('scale')).toEqual(before)
    instance.load({
      id: 'spatial-prop',
      type: SPATIAL_MESH_PROPERTY,
      scale: [0, 1, 1]
    } as never)
    expect(instance.get('scale')).toEqual(before)
    expect(instance.getValue()).not.toHaveProperty('visible')
  } finally {
    cleanup()
  }
})

it('hands successful definition cleanup to the ordinary Core lifetime', async () => {
  const { getPropertyComponent } = await import('@asyra/core')

  registerSpatialMesh(core)
  expect(getPropertyComponent(SPATIAL_MESH_PROPERTY)).toBeDefined()
  core.setRenderEngineProvider(() => {
    const engine = new RecordingRenderEngine({ name: 'spatial-model-lifetime' })
    const initialize = engine.initialize.bind(engine)

    engine.initialize = (options) => ({
      ...initialize(options),
      surface: document.createElement('canvas')
    })

    return engine
  })
  core.load({
    version: '1.0.0',
    sceneTree: { workspace: '', workspaceList: [], elements: {} },
    props: {}
  })
  await core.start(document.createElement('div'), { width: 100, height: 100 })
  const id = runTransaction(() =>
    core.createElement({ type: SPATIAL_MESH_COMPONENT, name: 'Mesh test' })
  )

  expect(core.getElementData(id)?.type).toBe(SPATIAL_MESH_COMPONENT)
  const saved = await core.save()

  expect(saved.sceneTree.elements[id].type).toBe(SPATIAL_MESH_COMPONENT)
  await core.resetRuntime()
  expect(getPropertyComponent(SPATIAL_MESH_PROPERTY)).toBeUndefined()
})

it('keeps mesh field delivery independent of caller snapshots and clears removed optional fields', () => {
  const graphic = new RenderGraphics()
  const data = {
    id: 'entity',
    ...SpatialMeshDefaults,
    visible: true,
    appearance: { ...SpatialMeshDefaults.appearance, metalness: 0.8 }
  } as Parameters<typeof SPATIAL_MESH_RENDER_STRATEGY>[1]

  SPATIAL_MESH_RENDER_STRATEGY(graphic, data)
  const mesh = graphic.children[0] as RenderMesh
  const update = vi.spyOn(mesh, 'update')

  try {
    SPATIAL_MESH_RENDER_STRATEGY(graphic, structuredClone(data))
    expect(update).not.toHaveBeenCalled()
    SPATIAL_MESH_RENDER_STRATEGY.updateProperty?.(
      graphic,
      'appearance',
      data.appearance as never,
      { ...SpatialMeshDefaults.appearance, opacity: 0.4 } as never
    )
    expect(update).toHaveBeenCalledExactlyOnceWith({
      'spatialV0.opacity': 0.4,
      'spatialV0.metalness': undefined
    })
    update.mockClear()
    const shape = { kind: 'sphere', radius: 4 }

    SPATIAL_MESH_RENDER_STRATEGY.updateProperty?.(
      graphic,
      'geometry',
      data.geometry as never,
      { shape } as never
    )
    expect(update).toHaveBeenCalledExactlyOnceWith({ 'spatialV0.shape': shape })
  } finally {
    graphic.destroy()
  }
})
