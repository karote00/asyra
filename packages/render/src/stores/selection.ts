import render from '../render.js'
import selectionManager, { SelectionManager } from '@asyra/selection'

class RenderSelection {
  selectionManager: SelectionManager

  elementSelection: Set<string>

  vectorPointSelection: Set<string>

  vectorSegmentSelection: Set<string>

  constructor(
    private readonly renderer = render,
    owner = selectionManager
  ) {
    this.selectionManager = owner
    this.elementSelection = new Set()
    this.vectorPointSelection = new Set()
    this.vectorSegmentSelection = new Set()
  }

  getElementSelection() {
    const selection = this.selectionManager.get('element')

    return selection ? [...selection.getSelectedIds()] : []
  }

  resetRuntime(): void {
    this.elementSelection.clear()
    this.vectorPointSelection.clear()
    this.vectorSegmentSelection.clear()
  }

  updateSelection(type: string) {
    const selection = this.selectionManager.get(type)

    if (!selection) {
      return
    }

    const selectedIds = selection.getSelectedIds()

    let previous: Set<string> | undefined

    if (type === 'element') {
      previous = this.elementSelection
    } else if (type === 'vectorPoint') {
      previous = this.vectorPointSelection
    } else if (type === 'vectorSegment') {
      previous = this.vectorSegmentSelection
    }

    if (
      !previous ||
      (previous.size === selectedIds.size &&
        [...selectedIds].every((id) => previous.has(id)))
    ) {
      return
    }

    switch (type) {
      case 'element':
        this.elementSelection = new Set(selectedIds)
        break
      case 'vectorPoint':
        this.vectorPointSelection = new Set(selectedIds)
        break
      case 'vectorSegment':
        this.vectorSegmentSelection = new Set(selectedIds)
        break
    }

    this.renderer.requestRender()
  }
}

export { RenderSelection }

const renderStore = new RenderSelection()

export default renderStore
