import { afterEach, expect, it, vi } from 'vitest'
import { Application, Graphics } from 'pixi.js'
import type { RenderEngineDrawOperation } from '@asyra/render-engine'
import { PixiRenderEngine } from '../index.js'

afterEach(() => vi.restoreAllMocks())

const path = (x = 50, alpha = 1): RenderEngineDrawOperation[] => [
  { type: 'clear' },
  { type: 'move-to', x: 0, y: 1 },
  { type: 'line-to', x, y: 1 },
  { type: 'line-to', x, y: 10 },
  {
    type: 'stroke',
    paint: { color: '#112233', alpha },
    width: 2,
    join: 'round'
  }
]

async function scene() {
  vi.spyOn(Application.prototype, 'init').mockImplementation(async function (
    this: Application
  ) {
    Object.defineProperty(this, 'renderer', { value: { resolution: 1 } })
    Object.defineProperty(this, 'canvas', { value: {} })
  })
  vi.spyOn(Application.prototype, 'destroy').mockImplementation(() => undefined)
  vi.spyOn(Application.prototype, 'render').mockImplementation(() => undefined)
  const engine = new PixiRenderEngine()
  const { root, runtime } = await engine.initialize({
    host: {},
    width: 100,
    height: 100
  })
  const stage = (runtime as Application).stage

  const create = () => {
    const { object } = engine.execute({
      type: 'create-object',
      requestId: String(stage.children.length),
      objectType: 'graphics'
    })

    if (!object || !root) {
      throw new Error('Missing graphic')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    const graphic = stage.children.at(-1) as Graphics

    return {
      graphic,

      draw: (operations = path()) =>
        engine.execute({ type: 'draw', object, operations }),

      unbatch: () =>
        engine.execute({
          type: 'update-object',
          object,
          properties: { batched: false }
        }),

      remove: () => engine.execute({ type: 'destroy-object', object })
    }
  }

  return { engine, create }
}

it('builds equivalent paths once per run and detaches individual graphics on edits', async () => {
  const { engine, create } = await scene()
  const stroke = vi.spyOn(Graphics.prototype, 'stroke')

  try {
    const a = create(),
      b = create(),
      c = create(),
      d = create()

    a.draw()
    b.draw()
    c.draw()
    d.draw()
    expect(stroke).toHaveBeenCalledTimes(1)
    const shared = b.graphic.context

    expect(c.graphic.context).toBe(shared)
    expect(shared.bounds.maxX).toBe(51)
    a.remove()
    b.draw(path(75))
    expect(b.graphic.context.bounds.maxX).toBe(76)
    expect(shared.bounds.maxX).toBe(51)
    c.unbatch()
    expect(c.graphic.context.batchMode).toBe('no-batch')
    expect(shared.batchMode).toBe('auto')
    expect(c.graphic.context.bounds.maxX).toBe(51)
    d.draw(path(80).slice(1))
    expect(d.graphic.context.instructions).toHaveLength(2)
    expect(shared.destroyed).toBe(true)
  } finally {
    engine.destroy()
  }
})

it('invalidates reuse on changes to coordinates, paint, frame, or engine lifetime', async () => {
  const { engine, create } = await scene()
  const stroke = vi.spyOn(Graphics.prototype, 'stroke')

  try {
    const a = create(),
      b = create()

    a.draw()
    b.draw(path(51))
    a.draw(path(51, 0.5))
    engine.execute({ type: 'flush' })
    b.draw(path(51, 0.5))
    expect(stroke).toHaveBeenCalledTimes(4)
    a.draw(path(51, 0.5))
    expect(stroke).toHaveBeenCalledTimes(4)
    const context = a.graphic.context

    engine.destroy()
    expect(context.destroyed).toBe(true)
  } finally {
    engine.destroy()
  }
})

it('retains path evidence independently of caller edits and checks every subpath', async () => {
  const { engine, create } = await scene()
  const stroke = vi.spyOn(Graphics.prototype, 'stroke')

  try {
    const a = create(),
      b = create(),
      c = create()
    const operations = path()

    a.draw(operations)
    operations[1] = { type: 'move-to', x: 20, y: 1 }
    b.draw(operations)
    expect(b.graphic.context.bounds.minX).toBe(19)
    expect(a.graphic.context.bounds.minX).toBe(-1)
    c.draw(operations)
    expect(stroke).toHaveBeenCalledTimes(2)
    operations[2] = { type: 'move-to', x: 50, y: 1 }
    a.draw(operations)
    expect(stroke).toHaveBeenCalledTimes(3)
    expect(c.graphic.context.bounds.minX).toBe(19)
  } finally {
    engine.destroy()
  }
})
