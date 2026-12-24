import { expect, it } from 'vitest'
import { PixiRenderEngine } from '../index.js'

interface TextObservation {
  destroyed: boolean
  resolution: number
  resolutionWrites: readonly number[]
  transformReads: number
}

export function registerTextLifecycleCases(texts: readonly TextObservation[]) {
  it('retains text across overview zoom, edits and fill removal, and releases the final owner', async () => {
    const engine = new PixiRenderEngine()
    const { root } = await engine.initialize({
      host: {},
      width: 800,
      height: 600,
      resolution: 2
    })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'caption',
      objectType: 'graphics'
    })

    if (!root || !object) {
      throw new Error('Missing text owner')
    }

    const scale = (value: number) => {
      engine.execute({
        type: 'update-object',
        object: root,
        properties: { scaleX: value, scaleY: value }
      })
      engine.execute({ type: 'flush' })
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    const operation = {
      type: 'text',
      text: 'Editable',
      x: 0,
      y: 0,
      width: 150,
      height: 60,
      fontFamily: 'Arial',
      fontSize: 20,
      fontWeight: 'normal',
      fontStyle: 'normal',
      align: 'left',
      lineHeight: 26,
      letterSpacing: 0,
      paint: { color: '#123456' }
    } as const

    engine.execute({ type: 'draw', object, operations: [operation, operation] })
    scale(0.049)
    const [text, second] = texts
    const writes = text.resolutionWrites.length
    const reads = text.transformReads

    for (const zoom of [0.051, 0.055, 0.09, 0.08, 0.24, 0.049]) {
      scale(zoom)
      expect(text.resolution).toBeGreaterThanOrEqual(zoom * 2)
    }

    expect(text.resolutionWrites).toHaveLength(writes)
    expect(text.transformReads).toBe(reads)
    const otherReads = second.transformReads

    engine.execute({
      type: 'draw',
      object,
      operations: [
        { type: 'clear' },
        { ...operation, text: 'typing' },
        operation
      ]
    })
    engine.execute({ type: 'flush' })
    expect(second.transformReads).toBe(otherReads)
    expect(second.resolutionWrites).toHaveLength(writes)
    engine.execute({
      type: 'draw',
      object,
      operations: [
        { type: 'clear' },
        { ...operation, text: 'Edited', x: 30, fontSize: 26 }
      ]
    })
    engine.execute({ type: 'flush' })
    expect(texts).toHaveLength(2)
    expect(text).toMatchObject({
      x: 30,
      text: 'Edited',
      style: expect.objectContaining({ fontSize: 26 })
    })
    expect(second.destroyed).toBe(true)
    scale(1.5)
    expect(text.resolution).toBe(3)
    engine.execute({ type: 'destroy-object', object })
    expect(text.destroyed).toBe(true)
    engine.destroy()
  })

  it('prepares original text off screen and upgrades only when the viewport or the label reaches it', async () => {
    const engine = new PixiRenderEngine()
    const { root } = await engine.initialize({
      host: {},
      width: 800,
      height: 600,
      resolution: 2
    })
    const { object } = engine.execute({
      type: 'create-object',
      requestId: 'annotations',
      objectType: 'graphics'
    })

    if (!object || !root) {
      throw new Error('Missing text handles')
    }

    engine.execute({ type: 'append-child', parent: root, child: object })
    const op = {
      type: 'text',
      text: 'Hello',
      x: 0,
      y: 0,
      width: 120,
      height: 30,
      fontFamily: 'Arial',
      fontSize: 20,
      fontWeight: 'normal',
      fontStyle: 'normal',
      align: 'left',
      lineHeight: 26,
      letterSpacing: 0,
      paint: { color: '#ffffff' }
    } as const

    engine.execute({
      type: 'draw',
      object,
      operations: [op, { ...op, x: 3000 }]
    })

    const camera = (zoom: number, x = 0) => {
      engine.execute({
        type: 'set-viewport',
        scale: { x: zoom, y: zoom },
        position: { x, y: 0 }
      })
      engine.execute({ type: 'flush' })
    }

    camera(0.1)
    const [near, far] = texts

    expect(far.resolution).toBe(1)
    camera(1)
    expect(near.resolution).toBe(2)
    expect(far.resolution).toBe(1)
    camera(1, -2400)
    expect(far.resolution).toBe(2)
    camera(0.1)
    camera(1)
    expect(far.resolution).toBe(1)
    engine.execute({
      type: 'update-object',
      object,
      properties: { x: -2400, y: 0 }
    })
    engine.execute({ type: 'flush' })
    expect(far.resolution).toBe(2)
    camera(0.1)
    camera(1, -1400)
    expect(far.resolution).toBe(1)
    expect(
      engine.updateObjectPositions(
        [object],
        [
          {
            changes: [
              { key: 'x', after: -900 },
              { key: 'y', after: 0 }
            ]
          }
        ]
      )
    ).toBe(true)
    engine.execute({ type: 'flush' })
    expect(far.resolution).toBe(2)
    expect(texts).toHaveLength(2)
    engine.destroy()
  })
}
