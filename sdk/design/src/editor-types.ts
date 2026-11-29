import type { InspectorRowId, InspectorFields } from './inspector-registry.js'
import type {
  DesignTool,
  HistoryCommand,
  WorkspaceAction,
  WorkspaceFeature,
  WorkspaceTool
} from './features.js'
import type { common, InspectorItem, WorkspaceNode } from './common.js'
import type { WorkspaceEditingTools } from './workspace-tools.js'

export interface Rectangle {
  x: number
  y: number
  width: number
  height: number
}
export interface DesignTools<Tool extends string = DesignTool> {
  /** The active primary tool, or null when no tool is active. */
  getTool(): Tool | null
  setTool(tool: Tool): void
  drawRectangle(rectangle: Rectangle): string
  getSelection(): readonly string[]
  undo(): Promise<void>
  redo(): Promise<void>
  save(): Promise<unknown>
}
export interface WorkspaceTools
  extends DesignTools<WorkspaceTool>, WorkspaceEditingTools {
  readonly common: typeof common
  drawOval(bounds: Rectangle): string
  select(ids: readonly string[]): void
  deleteSelectedElement(): void
  zoomFit(): void
  reset(): Promise<void>
  group(): string | null
  ungroup(): readonly string[]
  updateElement(edit: {
    elementId: string
    name?: string
    properties?: Record<string, string | number>
    fillColor?: string
    strokeColor?: string
  }): boolean
}

type ToolsFor<Tool extends string> = WorkspaceTool extends Tool
  ? WorkspaceTools
  : DesignTools<Tool>

export interface DesignAction<
  Tool extends string = WorkspaceTool,
  Id extends string = string,
  GroupId extends string = string,
  ActionId extends string = Id
> {
  label: string
  run(
    tools: WorkspaceTool extends Tool
      ? DesignEditor<Id, WorkspaceTool, GroupId, ActionId>
      : DesignTools<Tool>
  ): void | Promise<void>
}

type Command<Tool extends string> =
  Tool | HistoryCommand | (WorkspaceTool extends Tool ? WorkspaceAction : never)

export interface DesignOptions<
  Id extends string = never,
  Tool extends string = WorkspaceTool
> {
  /** Hide the built-in controls. Enabled tools still accept canvas input and SDK calls. */
  hideUI?: boolean
  /**
   * Feature IDs to disable when this editor opens. Defaults to an empty list.
   * The code stays in the bundle and existing content remains readable and visible.
   * Use editor.setDisabledFeatures() to change availability while mounted.
   */
  disabledFeatures?: readonly (
    | Command<Tool>
    | NoInfer<Id>
    | (WorkspaceTool extends Tool ? WorkspaceFeature : never)
  )[]
  actions?: Partial<Record<Id, DesignAction<Tool>>>
  /** Snapshot to open. On a declarative host, keep this reference stable until switching boards. */
  document?: unknown
  toolbar?: false | readonly (Command<Tool> | NoInfer<Id>)[]
}

export type ToolPlacement =
  'properties.top' | 'toolbar.top' | 'selectionMenu' | 'manual'
export interface ToolGroup<
  Id extends string = string,
  GroupId extends string = string,
  ActionId extends string = Id
> {
  readonly id: GroupId
  readonly label?: string
  readonly disabledBehavior?: 'readOnly' | 'hide'
  readonly placement: ToolPlacement
  mount(context: {
    container: HTMLElement
    editor: DesignEditor<Id, WorkspaceTool, GroupId, ActionId>
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Mount callbacks may omit cleanup entirely.
  }): void | (() => void)
}

export type { InspectorRowId } from './inspector-registry.js'
export type { InspectorNumberItem } from './common.js'

export type { WorkspacePartId, HostUIItem } from './component-registry.js'
import type {
  WorkspacePartId,
  WorkspacePartGroup,
  WorkspaceChild,
  HostUIItem
} from './component-registry.js'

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
) => ComponentHandle &
  (Id extends InspectorRowId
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
  ActionId extends string = Id
> = ToolGroup<Id, GroupId, ActionId> | InspectorRow

type UIHostIds<Id extends string, GroupId extends string> = Readonly<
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

export type { WorkspaceNode }

interface NodeDefinition<Id extends string> {
  readonly id: Id
  readonly node: WorkspaceNode
}
type Widen<T> = T extends string ? string : T extends number ? number : boolean
type NodeValues<Node extends WorkspaceNode> = {
  [K in keyof NonNullable<Node['fields']>]?: Widen<
    NonNullable<Node['fields']>[K]
  >
}

export type WorkspaceExtension<
  Id extends string = string,
  GroupId extends string = string,
  OwnerId extends string = Id
> = (
  | { readonly id: OwnerId; readonly node: WorkspaceNode }
  | { readonly id?: OwnerId; readonly node?: never }
) & {
  actions?: Partial<
    Record<
      Id,
      DesignAction<
        WorkspaceTool,
        NoInfer<Id | OwnerId>,
        NoInfer<GroupId>,
        NoInfer<Id>
      >
    >
  >
  ui?: readonly WorkspaceUIGroup<NoInfer<Id | OwnerId>, GroupId, NoInfer<Id>>[]
}

export interface WorkspaceOptions<
  Id extends string = never,
  GroupId extends string = string,
  OwnerId extends string = Id,
  StandaloneId extends string = Id
> extends Omit<
  DesignOptions<Id | OwnerId | StandaloneId>,
  'toolbar' | 'actions'
> {
  toolbar?: DesignOptions<NoInfer<Id>>['toolbar']
  actions?: Partial<
    Record<
      Id,
      DesignAction<
        WorkspaceTool,
        NoInfer<Id | OwnerId | StandaloneId>,
        NoInfer<GroupId | StandaloneId>,
        NoInfer<Id>
      >
    >
  >

  /** Automatically restore and save committed edits in this browser under a stable board key. */
  storageKey?: string
  extensions?: readonly WorkspaceExtension<Id, GroupId, OwnerId>[]
  /** Standalone UI groups in their default placements, in display order. */
  ui?: readonly (WorkspaceUIGroup<
    NoInfer<Id | OwnerId | StandaloneId>,
    StandaloneId,
    NoInfer<Id>
  > & { readonly id: StandaloneId })[]
  /** Move registered controls into existing host elements, keyed by component ID with an HTML element ID as the value. */
  moveUITo?: UIHostIds<NoInfer<Id>, NoInfer<GroupId | StandaloneId>>
  panels?: { layers?: boolean; properties?: boolean }
  /** Changing the service, file or actor on a declarative host opens a new editor session. */
  collaboration?: { fileId: string; endpoint: string; actorId?: string }
}

export type WorkspacePresentation<Id extends string = never> = Pick<
  WorkspaceOptions<Id>,
  'hideUI' | 'panels' | 'toolbar'
>

export type DesignEditor<
  Id extends string = never,
  Tool extends string = WorkspaceTool,
  GroupId extends string = string extends Id ? string : never,
  ActionId extends string = Id
> = ToolsFor<Tool> &
  (WorkspaceTool extends Tool
    ? {
        createNode<Node extends NodeDefinition<Id>>(
          type: Node,
          bounds: Rectangle,
          fields?: NodeValues<NoInfer<Node['node']>>
        ): string | null
        /** Edit only when every selected element has the supplied node type. */
        updateSelectedNodes<Node extends NodeDefinition<Id>>(
          type: Node,
          fields: NodeValues<NoInfer<Node['node']>>
        ): boolean
        /** Replace toolbar and panel settings on the mounted workspace. */
        setPresentation(options: WorkspacePresentation<ActionId>): void
        /** All named components and registered action buttons owned by this container editor. */
        readonly uiKeys: readonly WorkspaceComponentId<ActionId, GroupId>[]
        readonly getUI: GetWorkspaceUI<ActionId, GroupId>
        readonly toolGroups: ToolGroups<ActionId, GroupId>
      }
    : unknown) & {
    /** All feature IDs registered with this editor, including currently disabled IDs. */
    readonly features: NonNullable<DesignOptions<Id, Tool>['disabledFeatures']>
    /** Replace the entire disabled list on this editor. Pass [] to enable all registered features. */
    setDisabledFeatures(
      ids: NonNullable<DesignOptions<Id, Tool>['disabledFeatures']>
    ): Promise<void>
    /** Whether this editor currently allows the feature. Use getTool() for the active tool. */
    isFeatureEnabled(
      id: NonNullable<DesignOptions<Id, Tool>['disabledFeatures']>[number]
    ): boolean
    runAction(id: Command<Tool> | ActionId): Promise<void>
    destroy(): Promise<void>
  }
