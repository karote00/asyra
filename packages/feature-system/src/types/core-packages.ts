import type { SystemContextSnapshot } from '@asyra/utils'
import type { RawInputEvent } from '@asyra/utils'

/** Minimal input system interface with registration cleanup ownership. */
export interface InputSystemLike {
  on(
    event: string,
    callback: (raw: RawInputEvent) => void | Promise<void>
  ): unknown
  off(
    event: string,
    callback: (raw: RawInputEvent) => void | Promise<void>
  ): boolean
}

/** Mapped fields at receipt and the remaining context at execution. */
export interface SystemContextLike {
  getManagedProperty?<T>(key: string): T | undefined
  getSystemContextSnapshot?(
    exclude?: ReadonlySet<string>
  ): Partial<SystemContextSnapshot>
}

/** Core packages passed to feature-system via setCorePackages */
export interface CorePackages {
  render?: { readonly interactionOwner?: symbol }
  inputSystem?: InputSystemLike
  systemContext?: SystemContextLike
  interactionCore?: unknown
  core?: unknown
}
