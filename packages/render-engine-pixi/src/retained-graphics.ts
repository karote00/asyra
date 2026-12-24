import {
  BatchableGraphics,
  ExtensionType,
  Graphics,
  Texture,
  extensions,
  type InstructionSet,
  type RenderPipe,
  type Renderer,
  type WebGLRenderer,
  type WebGPURenderer
} from 'pixi.js'

const pipeName = 'retained-graphics'

export class RetainedGraphics extends Graphics {
  override readonly renderPipeId = pipeName
}

interface Slot {
  batch: BatchableGraphics
  indices: number[]
}

function hasNoPaint(graphic: Graphics) {
  return (
    !graphic.context.customShader && graphic.context.instructions.length === 0
  )
}

/** Native tessellation remains authoritative. A single solid stroke can reuse
 * its index range when every local index is identical. Never keep a reference
 * to the source index array: Pixi recycles it on context update or unload. */
export class RetainedGraphicsPipe implements RenderPipe<RetainedGraphics> {
  static extension = {
    type: [ExtensionType.WebGLPipes, ExtensionType.WebGPUPipes],
    name: pipeName
  }

  // null owns no draw instruction. Pixi still visits children and applies
  // their parent's transform, effects and interaction rules.
  private slots = new WeakMap<Graphics, Slot | null>()

  constructor(private readonly renderer: WebGLRenderer | WebGPURenderer) {}

  private stroke(graphic: Graphics) {
    const context = graphic.context

    if (
      context.instructions.length !== 1 ||
      context.instructions[0].action !== 'stroke'
    ) {
      return
    }

    const gpu = this.renderer.graphicsContext.updateGpuContext(context)

    if (!gpu.isBatchable || gpu.batches.length !== 1) {
      return
    }

    const source = gpu.batches[0]

    if (
      source.texture === Texture.WHITE &&
      source.indexOffset === 0 &&
      source.attributeOffset === 0 &&
      source.indexSize > 0
    ) {
      return source
    }
  }

  addRenderable(graphic: Graphics, instructions: InstructionSet) {
    if (hasNoPaint(graphic)) {
      this.slots.set(graphic, null)

      return
    }

    const source = this.stroke(graphic)

    if (!source) {
      this.slots.delete(graphic)
      this.renderer.renderPipes.graphics.addRenderable(graphic, instructions)

      return
    }

    const batch = new BatchableGraphics()

    source.copyTo(batch)
    batch.renderable = graphic
    batch.roundPixels = this.renderer.roundPixels || graphic.roundPixels ? 1 : 0
    this.slots.set(graphic, {
      batch,
      indices: source.indices.slice(0, source.indexSize)
    })
    this.renderer.renderPipes.batch.addToBatch(batch, instructions)
  }

  validateRenderable(graphic: Graphics) {
    const slot = this.slots.get(graphic)

    if (slot === null) {
      return !hasNoPaint(graphic)
    }

    if (hasNoPaint(graphic)) {
      return true
    }

    if (!slot) {
      return this.renderer.renderPipes.graphics.validateRenderable(graphic)
    }

    const source = this.stroke(graphic)
    const { batch, indices } = slot

    if (
      !source ||
      !batch._batcher ||
      source.indexSize !== indices.length ||
      source.attributeSize !== batch.attributeSize ||
      source.topology !== batch.topology ||
      source.texture !== batch.texture
    ) {
      return true
    }

    const next = source.indices

    for (let i = 0; i < indices.length; i++) {
      if (indices[i] !== next[i]) {
        return true
      }
    }

    source.copyTo(batch)
    batch.roundPixels = this.renderer.roundPixels || graphic.roundPixels ? 1 : 0

    return false
  }

  updateRenderable(graphic: Graphics) {
    const slot = this.slots.get(graphic)

    if (slot === null) {
      return
    }

    if (slot) {
      slot.batch._batcher.updateElement(slot.batch)
    } else {
      this.renderer.renderPipes.graphics.updateRenderable(graphic)
    }
  }

  execute(graphic: Graphics) {
    this.renderer.renderPipes.graphics.execute(graphic)
  }

  destroyRenderable(graphic: Graphics) {
    this.slots.delete(graphic)
  }

  destroy() {
    this.slots = new WeakMap()
  }
}

extensions.add(RetainedGraphicsPipe)

export function createEngineGraphics(renderer: Renderer | undefined) {
  return renderer?.renderPipes && pipeName in renderer.renderPipes
    ? new RetainedGraphics()
    : new Graphics()
}
