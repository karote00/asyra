// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { RecordingRenderEngine } from '@asyra/render-engine/testing'
import type { RenderEngine } from '@asyra/render-engine'
import { RenderMesh, RenderObjectRuntime } from '../types/render-object.js'
const pair = {
  order: {},
  keys: ['x', 'y'],
  after: [new Float64Array(2), new Float64Array(2)]
} as const

it('retains admitted samples without scattered scalar writes and isolates edits, refusal and attachment', () => {
  const engine = new RecordingRenderEngine({ name: 'mesh-bindings' })
  const root = engine.initialize({ host: {}, width: 10, height: 10 })
  const runtime = new RenderObjectRuntime(engine, root.root)
  let accepted = true

  ;(engine as RenderEngine).updateMeshCoordinates = () => accepted
  const left = new RenderMesh({ u: 0, v: 0 }),
    right = new RenderMesh({ u: 0, v: 0 })

  runtime.attachNode(left)
  runtime.attachNode(right)
  const retained = (
    left as unknown as { meshProperties: Record<string, number> }
  ).meshProperties
  const write = vi.fn()
  let v = 0

  Object.defineProperty(retained, 'v', {
    enumerable: true,

    get: () => v,

    set: (value: number) => {
      write()
      v = value
    }
  })
  const meshes = [left, right]

  const submit = (x: number, order = meshes) => {
    pair.after[0].set([x, x + 1])
    pair.after[1].set([x + 2, x + 3])

    return RenderMesh.updateCoordinates(
      order,
      [{ changes: [] }, { changes: [] }],
      { x: 'u', y: 'v' },
      pair
    )
  }

  try {
    expect(submit(1)).toBe(true)
    expect(submit(3)).toBe(true)
    expect(write).not.toHaveBeenCalled()
    pair.after[1].fill(-1)
    expect(left.getEngineProperties()).toMatchObject({ u: 3, v: 5 })
    accepted = false
    expect(submit(99)).toBe(false)
    expect(right.getEngineProperties()).toMatchObject({ u: 4, v: 6 })
    left.update({ u: 17 })
    expect(left.getEngineProperties()).toMatchObject({ u: 17, v: 5 })
    accepted = true
    expect(submit(7, [right, left])).toBe(true)
    expect(left.getEngineProperties()).toMatchObject({ u: 8, v: 10 })
    write.mockClear()
    expect(submit(20)).toBe(true)
    expect(write).not.toHaveBeenCalled()
    expect(
      RenderMesh.updateCoordinates(
        [right, left],
        [{ changes: [] }, { changes: [] }],
        { x: 'u', z: 'w' },
        { ...pair, keys: ['z', 'x'] }
      )
    ).toBe(true)
    expect(left.getEngineProperties()).toMatchObject({ u: 23, v: 22, w: 21 })
    expect(submit(20)).toBe(true)
    expect(right.getEngineProperties()).toMatchObject({ u: 21, v: 23, w: 20 })
    left.unbindRuntime()
    expect(submit(30)).toBe(false)
    expect(left.getEngineProperties()).toMatchObject({ u: 20, v: 22 })
    expect(right.getEngineProperties()).toMatchObject({ u: 21, v: 23 })
  } finally {
    engine.destroy()
  }
})
it('uses one live binding for both directions and updates only supplied named values', () => {
  const engine = new RecordingRenderEngine({ name: 'mesh-order' })
  const root = engine.initialize({ host: {}, width: 10, height: 10 })
  const runtime = new RenderObjectRuntime(engine, root.root)
  const a = new RenderMesh(),
    b = new RenderMesh(),
    c = new RenderMesh()
  const direct = Object.freeze([a, b, c])
  const inverse = Object.freeze([c, b, a])
  const first = {},
    last = {}
  let accepted = true

  ;(engine as RenderEngine).updateMeshCoordinates = () => accepted
  direct.forEach((mesh) => runtime.attachNode(mesh))
  const get = vi.spyOn(a, 'getEngineHandle')

  const slot = () => (a as unknown as { coordinateSlot: object }).coordinateSlot

  const send = (
    list: readonly RenderMesh[],
    reversed: boolean,
    keys: string[],
    values: number[][]
  ) =>
    RenderMesh.updateCoordinates(
      list,
      list.map(() => ({ changes: [] })),
      { angle: 'a', scale: 's', depth: 'd' },
      {
        keys,
        after: values.map((v) => Float64Array.from(v)),
        order: reversed ? last : first,
        inverseOrder: reversed ? first : last
      }
    )

  try {
    expect(
      send(
        direct,
        false,
        ['angle', 'scale'],
        [
          [1, 2, 3],
          [4, 5, 6]
        ]
      )
    ).toBe(true)
    const previous = slot()

    expect(previous).toBeDefined()
    expect(
      send(
        inverse,
        true,
        ['scale', 'angle'],
        [
          [7, 8, 9],
          [12, 13, 14]
        ]
      )
    ).toBe(true)
    expect(get).toHaveBeenCalledTimes(1)
    expect(slot()).toBe(previous)
    expect(send(direct, false, ['depth'], [[20, 21, 22]])).toBe(true)
    expect(slot()).toBe(previous)
    expect(a.getEngineProperties()).toMatchObject({ a: 14, s: 9, d: 20 })
    expect(c.getEngineProperties()).toMatchObject({ a: 12, s: 7, d: 22 })
    accepted = false
    expect(send(inverse, true, ['angle'], [[100, 101, 102]])).toBe(false)
    expect(a.getEngineProperties()).toMatchObject({ a: 14, s: 9, d: 20 })
    accepted = true
    expect(send([b, a, c], true, ['scale'], [[35, 36, 37]])).toBe(true)
    expect(get).toHaveBeenCalledTimes(2)
    a.update({ a: 55 })
    expect(send(direct, false, ['depth'], [[81, 82, 83]])).toBe(true)
    expect(a.getEngineProperties()).toMatchObject({ a: 55, s: 36, d: 81 })
    expect(b.getEngineProperties()).toMatchObject({ a: 13, s: 35, d: 82 })
    c.unbindRuntime()
    expect(send(inverse, true, ['angle'], [[91, 92, 93]])).toBe(false)
    expect(c.getEngineProperties()).toMatchObject({ a: 12, s: 37, d: 83 })
  } finally {
    get.mockRestore()
    engine.destroy()
  }
})
