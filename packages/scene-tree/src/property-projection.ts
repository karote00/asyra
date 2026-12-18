import type { PropsManager } from '@asyra/props-manager'
import type { SceneTree } from './sceneTree.js'

// A projection only consumes writes from its own property manager.
const projections = new WeakMap<object, Map<SceneTree, number>>()

export function propertyProjectionTargets(source: object) {
  return projections.get(source)?.keys() ?? []
}

/** A Core lifetime may share a tree with the module bootstrap. */
export function connectPropertyProjection(
  owner: PropsManager,
  tree: SceneTree
): () => void {
  const targets = projections.get(owner) ?? new Map<SceneTree, number>()

  projections.set(owner, targets)
  targets.set(tree, (targets.get(tree) ?? 0) + 1)
  let active = true

  return () => {
    if (!active) {
      return
    }

    active = false
    const remaining = (targets.get(tree) ?? 1) - 1

    if (remaining) {
      targets.set(tree, remaining)
    } else {
      targets.delete(tree)
    }
  }
}
