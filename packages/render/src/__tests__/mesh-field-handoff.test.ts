// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { RecordingRenderEngine } from '@asyra/render-engine/testing'
import { RenderMesh, RenderObjectRuntime } from '../types/render-object.js'

it('applies repeated mesh fields without materializing JavaScript own-key arrays', () => {
  const mesh = new RenderMesh({ 'spatialV0.position': [0, 0, 0] })
  const keys = vi.spyOn(Reflect, 'ownKeys')
  const position = [128, 1, 2]

  try {
    for (let i = 0; i < 128; i++) {
      mesh.update({ 'spatialV0.position': position })
    }

    expect(keys.mock.calls.length).toBe(0)
    expect(mesh.getEngineProperties()['spatialV0.position']).toBe(position)
  } finally {
    keys.mockRestore()
    mesh.destroy()
  }
})

it('retains mesh fields without reading unrelated values and delivers both accepted pose changes', () => {
  const engine = new RecordingRenderEngine({ name: 'retained-mesh-fields' })
  const initialized = engine.initialize({ host: {}, width: 100, height: 100 })
  const runtime = new RenderObjectRuntime(engine, initialized.root)
  const initial = [0, 0, 0]
  const changed = [1, 2, 3]
  const shape = { kind: 'box', size: [1, 1, 1] }
  const mesh = new RenderMesh({
    'spatialV0.position': initial,
    'spatialV0.shape': shape
  })

  runtime.attachNode(mesh)
  const owner = mesh as unknown as { meshProperties: Record<string, unknown> }
  const retained = owner.meshProperties
  const shapeReads = vi.fn(() => shape)

  Object.defineProperty(retained, 'spatialV0.shape', {
    configurable: true,
    enumerable: true,
    get: shapeReads
  })
  const execute = engine.execute.bind(engine)

  engine.execute = vi.fn(execute)
  const define = vi.spyOn(Object, 'defineProperty')

  try {
    mesh.update({ 'spatialV0.position': changed })
    mesh.update({ 'spatialV0.position': initial })
    const updates = vi
      .mocked(engine.execute)
      .mock.calls.map(([command]) => command)
      .filter((command) => command.type === 'update-object')

    expect(updates).toHaveLength(2)
    expect(updates[0]).toMatchObject({
      properties: { 'spatialV0.position': changed }
    })
    expect(updates[1]).toMatchObject({
      properties: { 'spatialV0.position': initial }
    })
    expect(shapeReads).not.toHaveBeenCalled()
    expect(owner.meshProperties).toBe(retained)
    expect(define.mock.calls.filter(([target]) => target === retained)).toEqual(
      []
    )
  } finally {
    define.mockRestore()
    mesh.destroy()
    engine.destroy()
  }
})

it('retains only supplied enumerable own fields for subsequent engine attachment', () => {
  const symbol = Symbol('mesh-field')
  const initialShape = { kind: 'box', size: [1, 1, 1] }
  const mesh = new RenderMesh({ 'spatialV0.shape': initialShape })
  const fields = Object.create({ inherited: 42 }) as Record<string, unknown>
  const value = { visible: true }

  Object.defineProperties(fields, {
    hidden: { value: 7 },
    [symbol]: { value, enumerable: true }
  })
  Object.defineProperty(fields, '__proto__', { value, enumerable: true })
  mesh.update(fields)
  const properties = mesh.getEngineProperties()

  expect(Object.getPrototypeOf(properties)).toBe(Object.prototype)
  expect(Object.hasOwn(properties, '__proto__')).toBe(true)
  expect(properties.__proto__).toBe(value)
  expect(Reflect.get(properties, symbol)).toBe(value)
  expect(properties['spatialV0.shape']).toBe(initialShape)
  expect(Object.hasOwn(properties, 'inherited')).toBe(false)
  expect(Object.hasOwn(properties, 'hidden')).toBe(false)
  mesh.destroy()
})

it('forwards sparse fields on attached meshes without an own-key array or an empty command', () => {
  const engine = new RecordingRenderEngine({ name: 'mesh-admission' })
  const initialized = engine.initialize({ host: {}, width: 10, height: 10 })
  const runtime = new RenderObjectRuntime(engine, initialized.root)
  const mesh = new RenderMesh()

  runtime.attachNode(mesh)
  const patch = { 'model.a': 1, 'model.b': 2 }
  const execute = engine.execute.bind(engine)
  const seen: unknown[] = []

  engine.execute = (command) => {
    if (command.type === 'update-object') {
      seen.push(command.properties)
    }

    return execute(command)
  }

  const keys = vi.spyOn(Object, 'keys')

  try {
    mesh.update(patch)
    mesh.update({})
    mesh.update(Object.create({ inherited: true }))
    mesh.update({ [Symbol('only')]: 123 })
    expect(keys.mock.calls.filter(([value]) => value === patch)).toHaveLength(0)
    expect(seen).toEqual([patch])
    expect(seen[0]).toBe(patch)
  } finally {
    keys.mockRestore()
    mesh.destroy()
    engine.destroy()
  }
})
