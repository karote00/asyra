import type { DesignEditor } from './editor.js'
import type { NodeCatalog } from './element-properties.js'
import type {
  WorkspaceAction,
  WorkspaceTool,
  HistoryCommand
} from '../constants/features.js'
import type { InspectorRowId, InspectorFields } from '../inspector-registry.js'
import type { InspectorItem } from '../common.js'

export type ToolPlacement =
  'properties.top' | 'toolbar.top' | 'selectionMenu' | 'manual'
export interface ToolGroup<
  Id extends string = string,
  GroupId extends string = string,
  ActionId extends string = Id,
  Catalog extends NodeCatalog = NodeCatalog
> {
  readonly id: GroupId
  readonly label?: string
  readonly disabledBehavior?: 'readOnly' | 'hide'
  readonly placement: ToolPlacement
  mount(context: {
    container: HTMLElement
    editor: DesignEditor<Id, WorkspaceTool, GroupId, ActionId, Catalog>
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Mount callbacks may omit cleanup entirely.
  }): void | (() => void)
}

export type { InspectorRowId } from '../inspector-registry.js'
export type { InspectorNumberItem } from '../common.js'

export type { WorkspacePartId, HostUIItem } from '../component-registry.js'
import type {
  WorkspacePartId,
  WorkspacePartGroup,
  WorkspaceChild,
  HostUIItem
} from '../component-registry.js'

export interface ComponentHandle {
  readonly id: string
  /** Move the live component into the target. Release the placement to restore its configured home. */
  mount(target: HTMLElement): () => void
}
export interface ComponentGroup<K extends string> {
  /** Native item names for completion and restoring a removed item. */
  readonly items: { readonly [P in K]: P }
  /** Current template order. Conditional items appear when their app context is available. */
  getOrder(): readonly (K | HostUIItem)[]
  setItems(items: readonly (K | HostUIItem)[]): void
  insertAt(index: number, item: K | HostUIItem): () => void
  insertAfter(anchor: K | HostUIItem, item: K | HostUIItem): () => void
  removeAt(index: number): void
}
type ActionComponent<Extension extends string> =
  `action.${WorkspaceAction | WorkspaceTool | HistoryCommand | Extension}`
export type WorkspaceComponentId<
  Extension extends string,
  GroupId extends string = never
> =
  | Exclude<WorkspacePartId, `action.${string}`>
  | ActionComponent<Extension>
  | GroupId
export type GetWorkspaceUI<
  Extension extends string = string,
  GroupId extends string = string
> = <Id extends WorkspaceComponentId<Extension, GroupId>>(
  id: Id
) => ComponentHandle & { readonly id: Id } & (Id extends InspectorRowId
    ? InspectorTemplate<InspectorFields[Id]>
    : Id extends 'toolbarActions'
      ? ComponentGroup<ActionComponent<Extension>>
      : Id extends WorkspacePartGroup
        ? ComponentGroup<WorkspaceChild<Id>>
        : unknown)

export interface InspectorTemplate<Key extends string> {
  readonly items: { readonly [K in Key]: K }
  getOrder(): readonly InspectorItem<Key>[]
  /** Insert before the zero-based index. The row length appends an item. */
  insertAt(index: number, item: InspectorItem<Key>): () => void
  /** Remove the item currently at this zero-based index. */
  removeAt(index: number): void
  setItems(items: readonly InspectorItem<Key>[]): void
  insertAfter(anchor: InspectorItem<Key>, item: InspectorItem<Key>): () => void
}
export interface InspectorRow {
  readonly kind: 'inspector'
  readonly id: InspectorRowId
  readonly label: string
  readonly placement: 'properties.top'
}
export type WorkspaceUIGroup<
  Id extends string = string,
  GroupId extends string = string,
  ActionId extends string = Id,
  Catalog extends NodeCatalog = NodeCatalog
> = ToolGroup<Id, GroupId, ActionId, Catalog> | InspectorRow

export type UIHostIds<Id extends string, GroupId extends string> = Readonly<
  Partial<Record<WorkspaceComponentId<Id, GroupId>, string>>
>

export interface ToolGroups<
  Id extends string = string,
  GroupId extends string = string
> {
  /** Move registered controls to host element IDs. Pass the full map; omitted controls return to their default placements. */
  moveUITo(targets: UIHostIds<Id, GroupId>): void
  mount(
    id: WorkspaceComponentId<Id, GroupId>,
    container: HTMLElement
  ): () => void
}
