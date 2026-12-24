import { SystemContextSnapshot } from '@asyra/utils'

export interface RootRawAPIs {
  getSystemContextSnapshot(
    exclude: ReadonlySet<string>
  ): Partial<SystemContextSnapshot>
  getSystemContextSnapshot(): SystemContextSnapshot
}

export type RootAPIs = RootRawAPIs
