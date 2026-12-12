import type { slotNames } from '../constants/slots.js'
import type {
  Customization,
  CustomEditor
} from '../shared/types/customization.js'
import type { PublicKey } from '../generated/api.js'
import type { EditorFactory, EditorShortcuts } from '../workspace-host.js'
export type { EditorShortcuts, ShortcutHandler } from '../workspace-host.js'
import type {
  EmbeddedEditor,
  EmbeddedOptions,
  NodeDefinition,
  BoardNode,
  BoardValues
} from '../runtime.js'

export type {
  AssetRepository,
  AssetRecord,
  PortableAsset,
  PortableDocument,
  BoardJournal,
  BoardNode,
  NodeKind,
  NodeDefinition,
  SharedPublication,
  Tool
} from '../runtime.js'

export type NodeProperties = Partial<
  Omit<BoardValues, 'kind' | 'nodeType' | 'fields'>
>
export type NodeType<N extends readonly NodeDefinition[]> = N[number]['id']
type Scalar<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : never
export type Fields<
  N extends readonly NodeDefinition[],
  K extends NodeType<N>
> = {
  -readonly [P in keyof Extract<N[number], { id: K }>['fields']]: Scalar<
    Extract<N[number], { id: K }>['fields'][P]
  >
}
export type TypedNode<
  N extends readonly NodeDefinition[],
  K extends NodeType<N>
> = Omit<BoardNode, 'nodeType' | 'fields'> & {
  nodeType: K
  fields: Fields<N, K>
}
export type UIOptions = NonNullable<EmbeddedOptions['ui']>
export type InspectorField = Parameters<EmbeddedEditor['getInspectorValue']>[0]
export type InspectorSection = NonNullable<
  UIOptions['inspectorSections']
>[number]
export type StorageOptions = Pick<
  EmbeddedOptions,
  'storageKey' | 'storage' | 'assets'
>
export type SlotName = (typeof slotNames)[number]
export type Slot<N extends readonly NodeDefinition[]> = (
  container: HTMLElement,
  editor: BoardEditor<N>
) => undefined | (() => void)

export type BoardOptions<
  N extends readonly NodeDefinition[] = readonly NodeDefinition[]
> = Omit<EmbeddedOptions, 'nodes'> & {
  /** Supply an @asyra/factory Factory. Sharing also shares history and teardown. */
  factory?: EditorFactory
  customization?: Customization<BoardEditor<NoInfer<N>>>
  nodes?: N
  slots?: Partial<Record<SlotName, Slot<N>>>
  label?: string
}
export type BoardEditor<
  N extends readonly NodeDefinition[] = readonly NodeDefinition[]
> = Omit<
  Pick<EmbeddedEditor, PublicKey | 'destroy' | 'updateUI'>,
  'create' | 'update'
> &
  EditorShortcuts &
  CustomEditor<BoardEditor<N>> & {
    /** Aborted when this editor starts closing, including host cancellation. */
    readonly signal: AbortSignal
    create(
      kind: Parameters<EmbeddedEditor['create']>[0],
      properties?: NodeProperties
    ): string
    update(ids: readonly string[], properties: NodeProperties): void
    createNode<K extends NodeType<N>>(
      type: K,
      properties?: NodeProperties,
      fields?: Partial<Fields<N, K>>
    ): string
    updateFields<K extends NodeType<N>>(
      type: K,
      ids: readonly string[],
      fields: Partial<Fields<N, K>>
    ): void
    getNode(id: string): BoardNode | undefined
    getNode<K extends NodeType<N>>(
      id: string,
      type: K
    ): TypedNode<N, K> | undefined
    /** Opens a validated new document; an omitted destination means temporary state. */
    replaceDocument(
      document: NonNullable<EmbeddedOptions['document']>,
      destination?: StorageOptions
    ): Promise<void>
  }
