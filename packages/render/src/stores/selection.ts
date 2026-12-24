import type { SelectionDelta } from '@asyra/utils'
import render from '../render.js'
import selectionManager, { SelectionManager } from '@asyra/selection'

/** Keep the public mutable view isolated from the selection owner. */
class RenderSelectionChannel {
  private ids = new Set<string>()

  private previewSize?: number

  get value() {
    if (this.previewSize !== undefined) {
      this.value = new Set(this.ids)
    }

    return this.ids
  }

  set value(ids: Set<string>) {
    this.previewSize = undefined
    this.ids = ids
  }

  reset() {
    if (this.previewSize === undefined) {
      this.ids.clear()
    } else {
      this.value = new Set()
    }
  }

  update(ids: Set<string>, delta?: SelectionDelta) {
    if (delta?.current === ids) {
      this.ids = ids
      this.previewSize = ids.size

      return true
    }

    // An ordinary clear can empty the last preview Set in place.
    const previous = this.ids
    const size = this.previewSize ?? previous.size

    if (size === ids.size) {
      if (ids === previous) {
        return false
      }

      let same = true

      for (const id of ids) {
        if (!previous.has(id)) {
          same = false
          break
        }
      }

      if (same) {
        return false
      }
    }

    this.value = new Set(ids)

    return true
  }
}

class RenderSelection {
  selectionManager: SelectionManager

  private readonly element = new RenderSelectionChannel()

  private readonly vectorPoint = new RenderSelectionChannel()

  private readonly vectorSegment = new RenderSelectionChannel()

  constructor(
    private readonly renderer = render,
    owner = selectionManager
  ) {
    this.selectionManager = owner
  }

  get elementSelection() {
    return this.element.value
  }

  set elementSelection(ids: Set<string>) {
    this.element.value = ids
  }

  get vectorPointSelection() {
    return this.vectorPoint.value
  }

  set vectorPointSelection(ids: Set<string>) {
    this.vectorPoint.value = ids
  }

  get vectorSegmentSelection() {
    return this.vectorSegment.value
  }

  set vectorSegmentSelection(ids: Set<string>) {
    this.vectorSegment.value = ids
  }

  getElementSelection() {
    const selection = this.selectionManager.get('element')

    return selection ? [...selection.getSelectedIds()] : []
  }

  resetRuntime(): void {
    this.element.reset()
    this.vectorPoint.reset()
    this.vectorSegment.reset()
  }

  updateSelection(type: string, delta?: SelectionDelta) {
    if (
      type !== 'element' &&
      type !== 'vectorPoint' &&
      type !== 'vectorSegment'
    ) {
      return
    }

    const selection = this.selectionManager.get(type)

    if (
      selection &&
      this[type].update(selection.getSelectedIds('snapshot'), delta)
    ) {
      this.renderer.requestRender()
    }
  }
}

export { RenderSelection }

const renderStore = new RenderSelection()

export default renderStore
