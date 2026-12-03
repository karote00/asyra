import render from './render.js'
import renderSceneTreeStore, { RenderSceneTree } from './stores/scene-tree.js'
import renderSelectionStore, { RenderSelection } from './stores/selection.js'
import interactionTargetRegistry from './registries/interaction-target.js'
import renderInteractionHandlerRegistry from './registries/render-interaction-handler.js'

const shared = { renderSceneTreeStore, renderSelectionStore }
const projections = new WeakMap<typeof render, typeof shared>()

export function getRenderProjection(
  owner: typeof render,
  scene: NonNullable<ConstructorParameters<typeof RenderSceneTree>[1]>,
  selection: NonNullable<ConstructorParameters<typeof RenderSelection>[1]>
) {
  if (owner === render) {
    return shared
  }

  const existing = projections.get(owner)

  if (existing) {
    return existing
  }

  const stores = {
    renderSceneTreeStore: new RenderSceneTree(owner, scene),
    renderSelectionStore: new RenderSelection(owner, selection)
  }

  projections.set(owner, stores)

  return stores
}

/** The shared runtime's visual resources must already be retired. */
export const resetSharedRenderRuntime = (owner = render): void => {
  if (owner !== render) {
    const stores = projections.get(owner)

    stores?.renderSceneTreeStore.resetRuntime()
    stores?.renderSelectionStore.resetRuntime()

    return
  }

  renderSceneTreeStore.resetRuntime()
  renderSelectionStore.resetRuntime()
  interactionTargetRegistry.clear()
  renderInteractionHandlerRegistry.clear()
}

/** Core calls this only after every old runtime owner has finished cleanup. */
export const beginSharedRenderRuntime = (owner = render): void => {
  if (owner !== render) {
    projections.get(owner)?.renderSceneTreeStore.beginRuntime()

    return
  }

  renderSceneTreeStore.beginRuntime()
}
