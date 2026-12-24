import type { ComputedAttrs } from '@asyra/utils'
import type { UIContext } from './ui-context.js'
import { SelectionUpdates, type BindSelection } from './selection-updates.js'

/** Source-owned references. Resolving input never transfers mutation ownership. */
export interface ComputedProjectionSource {
  resolve(id: string): ComputedAttrs | undefined
  /** Bind a derived row without adding its input dependencies to the selection. */
  project?(
    id: string,
    value: ComputedAttrs,
    track: Parameters<BindSelection>[1]
  ): ComputedAttrs
  /** Defined children expand containers; an empty array represents an empty container. */
  children?(id: string): readonly string[] | undefined
  parent?(id: string): string | undefined
}

/** Explicit expansion and custom projection retain their own input set. */
export class ComputedProjection extends SelectionUpdates {
  constructor(ui: UIContext, source: ComputedProjectionSource) {
    super(ui, (ids, track) => {
      const expand = source.children
      const dependencies = expand ? new Set<string>() : new Set(ids)
      const elements: ComputedAttrs[] = []

      const visit = (id: string): void => {
        if (expand) {
          if (dependencies.has(id)) {
            return
          }

          dependencies.add(id)
        }

        let parent = source.parent?.(id)

        while (parent && !this.metadataDependencies.has(parent)) {
          this.metadataDependencies.add(parent)
          parent = source.parent?.(parent)
        }

        const children = expand?.call(source, id)

        if (children) {
          children.forEach(visit)
        } else {
          const value = source.resolve(id)

          if (value) {
            elements.push(source.project?.(id, value, track) ?? value)
          }
        }
      }

      const inputs = expand ? ids : dependencies

      inputs.forEach(visit)
      this.dependencies = dependencies

      return { selectedIds: ids, elements }
    })
  }
}
