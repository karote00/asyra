import type { ComputedAttrs, Setter } from '@asyra/utils'
import type { PresetDependencies } from '../types.js'

/** Bind existing owners; UI Context manages selection and dependency lifetimes. */
export function createSpatialUIProjection(deps: PresetDependencies) {
  const row = (id: string) =>
    deps.uiContext.get<
      Record<
        string,
        {
          children?: string[]
          parentId?: string
        }
      >
    >('elementDataMap')?.[id]

  return deps.uiContext.createComputedProjection({
    resolve: (id) => {
      const element = deps.sceneTree.getElementById(id)

      // Scene Tree's Computed extends the public Setter. This is its retained
      // value container, never a save/getAllComputedData result or a UI mirror.
      return (element?.computed as Setter<ComputedAttrs> | undefined)?.data
    },

    children: (id) => row(id)?.children,

    parent: (id) => row(id)?.parentId
  })
}
