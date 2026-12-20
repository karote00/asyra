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
