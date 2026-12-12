import type {
  ComputedAttrs,
  Unit,
  TextData,
  VectorTopology,
  VectorPathStyle,
  WorkspaceNode
} from '../common.js'

import type { Fill, Stroke } from './workspace-tools.js'

/** A board infers field names from its installed node definitions. */
export type NodeCatalog = readonly object[]
export interface NodeDefinition<Id extends string> {
  readonly id: Id
  readonly node: WorkspaceNode
}
/** Owner IDs survive an explicit settings annotation even when its field schema is erased. */
export type DeclaredNodes<Id extends string> = readonly (
  | ([Id] extends [never] ? never : NodeDefinition<Id>)
  | { readonly id?: Id; readonly node?: never }
)[]

type NodeFields<Entry> = Entry extends { readonly node: infer Node }
  ? 'fields' extends keyof Node
    ? NonNullable<Node['fields']>
    : never
  : never
type Scalar<Value> = Value extends string
  ? string
  : Value extends number
    ? number
    : Value extends boolean
      ? boolean
      : never
type Keys<T> = T extends unknown ? keyof T : never
type ValueOf<T, Key> = T extends unknown
  ? Key extends keyof T
    ? T[Key]
    : never
  : never

type Builtins = Omit<ComputedAttrs, 'type' | 'name' | 'fills' | 'strokes'> &
  Record<'xUnit' | 'yUnit' | 'widthUnit' | 'heightUnit', `${Unit}`> &
  TextData &
  VectorTopology &
  Pick<VectorPathStyle, 'closed' | 'fillRule'> & {
    pointCoordinateSpace: 'workspace'
    fills: Fill[]
    strokes: Stroke[]
  }

/** A string element ID can refer to any installed node. Shared names retain every possible value type. */
export type ElementProperties<Catalog extends NodeCatalog = NodeCatalog> =
  string extends Keys<NodeFields<Catalog[number]>>
    ? Partial<Builtins> & Readonly<Record<string, unknown>>
    : {
        [K in keyof Builtins | (Keys<NodeFields<Catalog[number]>> & string)]?:
          ValueOf<Builtins, K> | Scalar<ValueOf<NodeFields<Catalog[number]>, K>>
      }

export type InstalledNode<Catalog extends NodeCatalog> = Extract<
  Catalog[number],
  { readonly id: string; readonly node: object }
>
export type ElementType<Catalog extends NodeCatalog> =
  | import('../element-types.js').BuiltinElementType
  | InstalledNode<Catalog>['id']

export type NodeValues<Node extends WorkspaceNode> = 'fields' extends keyof Node
  ? {
      [K in keyof NonNullable<Node['fields']>]?: Scalar<
        NonNullable<Node['fields']>[K]
      >
    }
  : Readonly<Record<string, never>>

type NodeInput<Entry> = Entry extends {
  readonly id: infer Id
  readonly node: infer Node extends WorkspaceNode
}
  ? { type: Id; fields?: NodeValues<Node> }
  : never

export type ElementCreation<Catalog extends NodeCatalog> = Omit<
  Parameters<typeof import('../common.js').common.element.createElement>[0],
  'type' | 'fields'
> &
  (
    | { type: import('../element-types.js').BuiltinElementType; fields?: never }
    | NodeInput<InstalledNode<Catalog>>
  )
