import type { EditorFactory, EditorShortcuts } from '../workspace-host.js'
import type { EmbeddedModel, Presentation, Theme } from '../runtime.js'

export interface BimOptions extends Presentation {
  label?: string
  storageKey?: string
  document?: string
  theme?: Theme
  factory?: EditorFactory
  signal?: AbortSignal
}

export interface BimEditor extends EmbeddedModel, EditorShortcuts {
  readonly signal: AbortSignal
  readonly ready: boolean
}
