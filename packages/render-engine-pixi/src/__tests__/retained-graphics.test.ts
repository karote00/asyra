import {
  BatchableGraphics,
  Texture,
  type InstructionSet,
  type WebGLRenderer
} from 'pixi.js'
import { expect, it, vi } from 'vitest'
import { RetainedGraphics, RetainedGraphicsPipe } from '../retained-graphics.js'

function fixture() {
  const graphic = new RetainedGraphics()

  graphic.moveTo(0, 0).lineTo(30, 0).stroke({ width: 2 })
  const source = Object.assign(new BatchableGraphics(), {
    indexSize: 6,
    attributeSize: 4,
    indexOffset: 0,
    attributeOffset: 0,
    texture: Texture.WHITE,
    geometryData: {
      indices: [0, 1, 2, 1, 2, 3],
      vertices: [0, 1, 0, -1, 30, 1, 30, -1],
      uvs: [0, 0, 0, 1, 1, 0, 1, 1]
    }
  })
  const gpu = { isBatchable: true, batches: [source] }
  const updateElement = vi.fn()
  const batch = {
    break: vi.fn(),
    addToBatch: vi.fn((entry: BatchableGraphics) => {
      Object.assign(entry, { _batcher: { updateElement } })
    })
  }
  const graphics = {
    addRenderable: vi.fn(),
    updateRenderable: vi.fn(),
    validateRenderable: vi.fn(() => true)
  }
  const pipe = new RetainedGraphicsPipe({
    graphicsContext: { updateGpuContext: () => gpu },
    renderPipes: { batch, graphics }
  } as unknown as WebGLRenderer)
  const instructions = {} as InstructionSet

  pipe.addRenderable(graphic, instructions)

  return {
    graphic,
    source,
    gpu,
    pipe,
    batch,
    graphics,
    updateElement,
    instructions
  }
}

it('retains one stroke slot only while all native indices and batch inputs match', () => {
  const {
    graphic,
    source,
    gpu,
    pipe,
    batch,
    graphics,
    updateElement,
    instructions
  } = fixture()

  try {
    const entry = batch.addToBatch.mock.calls[0][0]

    source.geometryData = {
      ...source.geometryData,
      vertices: source.positions.map((x) => x * 2)
    }
    source.alpha = 0.4
    expect(pipe.validateRenderable(graphic)).toBe(false)
    pipe.updateRenderable(graphic)
    expect(updateElement).toHaveBeenCalledWith(entry)
    expect(entry.positions).toBe(source.positions)
    expect(entry.alpha).toBe(0.4)
    source.indices[5] = 1
    expect(pipe.validateRenderable(graphic)).toBe(true)
    source.indices[5] = 3
    source.attributeSize++
    expect(pipe.validateRenderable(graphic)).toBe(true)
    source.attributeSize--
    source.topology = 'triangle-strip'
    expect(pipe.validateRenderable(graphic)).toBe(true)
    source.topology = 'triangle-list'
    source.texture = Texture.EMPTY
    expect(pipe.validateRenderable(graphic)).toBe(true)
    source.texture = Texture.WHITE
    gpu.isBatchable = false
    expect(pipe.validateRenderable(graphic)).toBe(true)
    pipe.addRenderable(graphic, instructions)
    pipe.updateRenderable(graphic)
    expect(graphics.addRenderable).toHaveBeenCalledWith(graphic, instructions)
    expect(graphics.updateRenderable).toHaveBeenCalledWith(graphic)
    expect(updateElement).toHaveBeenCalledOnce()
    gpu.isBatchable = true
    pipe.addRenderable(graphic, instructions)
    pipe.destroyRenderable(graphic)
    pipe.validateRenderable(graphic)
    expect(graphics.validateRenderable).toHaveBeenCalledWith(graphic)
  } finally {
    graphic.destroy()
    pipe.destroy()
  }
})

it('keeps an empty parent out of child batches and restores its own paint when it gains geometry', () => {
  const { graphic, pipe, batch, graphics, instructions } = fixture()

  try {
    graphic.clear()
    expect(pipe.validateRenderable(graphic)).toBe(true)
    pipe.addRenderable(graphic, instructions)
    pipe.updateRenderable(graphic)
    expect(graphics.addRenderable).not.toHaveBeenCalled()
    expect(graphics.updateRenderable).not.toHaveBeenCalled()
    expect(batch.addToBatch).toHaveBeenCalledOnce()
    expect(pipe.validateRenderable(graphic)).toBe(false)

    graphic.rect(0, 0, 100, 80).fill(0xabcdef)
    expect(pipe.validateRenderable(graphic)).toBe(true)
    pipe.addRenderable(graphic, instructions)
    expect(graphics.addRenderable).toHaveBeenCalledOnce()
    pipe.updateRenderable(graphic)
    expect(graphics.updateRenderable).toHaveBeenCalledOnce()
    graphic.clear()
    expect(pipe.validateRenderable(graphic)).toBe(true)
    pipe.addRenderable(graphic, instructions)
    expect(graphics.addRenderable).toHaveBeenCalledOnce()
    pipe.destroyRenderable(graphic)
    graphic.moveTo(0, 0).lineTo(10, 10).stroke({ width: 2 })
    pipe.addRenderable(graphic, instructions)
    expect(batch.addToBatch).toHaveBeenCalledTimes(2)
  } finally {
    pipe.destroy()
    graphic.destroy()
  }
})

it('keeps isolated paint between two batch boundaries and restores the requested mode on clear', () => {
  const { graphic, pipe, batch, graphics, instructions } = fixture()

  try {
    graphic.clear()
    graphic.context.batchMode = 'no-batch'
    graphic.rect(0, 0, 12, 12).fill(Texture.WHITE)
    graphic.useTextureBatch()
    pipe.addRenderable(graphic, instructions)
    const [before, after] = batch.break.mock.invocationCallOrder
    const [paint] = graphics.addRenderable.mock.invocationCallOrder

    expect(batch.break).toHaveBeenCalledTimes(2)
    expect(before).toBeLessThan(paint)
    expect(after).toBeGreaterThan(paint)
    expect(graphic.context.batchMode).toBe('batch')
    graphic.clear()
    expect(graphic.context.batchMode).toBe('no-batch')
    graphic.rect(0, 0, 12, 12).fill(Texture.WHITE)
    graphic.useTextureBatch()
    graphic.setPaintBatching('auto')
    pipe.addRenderable(graphic, instructions)
    expect(batch.break).toHaveBeenCalledTimes(2)
    expect(graphics.addRenderable).toHaveBeenCalledTimes(2)
    graphic.clear()
    expect(graphic.context.batchMode).toBe('auto')
  } finally {
    pipe.destroy()
    graphic.destroy()
  }
})
