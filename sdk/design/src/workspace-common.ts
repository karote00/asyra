import type { common, PrimaryToolType, VectorTopology } from './common.js'
import type {
  ElementCreation,
  ElementProperties,
  ElementType,
  NodeCatalog
} from './element-properties.js'

type Common = typeof common
type Replace<Base, Overrides> = Omit<Base, keyof Overrides> & Overrides
type WithFirst<Call, Value> = Call extends (
  first: never,
  ...rest: infer Rest
) => infer Result
  ? (first: Value, ...rest: Rest) => Result
  : never
type WithResult<Call, Value> = Call extends (...args: infer Args) => unknown
  ? (...args: Args) => Value
  : never
type System = Common['systemContext']
type Snapshot = ReturnType<System['getSnapshot']>
type KnownSnapshot = {
  [K in keyof Snapshot as string extends K ? never : K]: Snapshot[K]
}
type SystemValues = {
  [
    Key in Exclude<
      keyof System,
      'getSnapshot'
    > as Key extends `get${infer Name}` ? Uncapitalize<Name> : never
  ]: System[Key] extends () => infer Value ? Value : never
}
type EditorSnapshot = Omit<KnownSnapshot, 'primaryTool'> &
  SystemValues & {
    primaryTool: PrimaryToolType | 'none'
    zoom: number
    viewportPosition: import('./workspace-tools.js').Point
  }
type ElementAPI = Common['element']
type Update = ElementAPI['updateElementProperties']
type Patch = Parameters<ElementAPI['patchElementProperties']>[0][number]
type RecordEdit = {
  [K in keyof VectorTopology]: {
    readonly key: K
    readonly remove?: readonly string[]
    readonly set?: Readonly<
      Record<
        string,
        Partial<Omit<VectorTopology[K][string], 'id' | 'type'>> & {
          id?: never
          type?: never
        }
      >
    >
  }
}[keyof VectorTopology]

interface ElementOverrides<Catalog extends NodeCatalog> {
  createElement: WithFirst<
    ElementAPI['createElement'],
    ElementCreation<Catalog>
  >
  createElements: WithFirst<
    ElementAPI['createElements'],
    readonly ElementCreation<Catalog>[]
  >
  createElementsInParent: WithFirst<
    ElementAPI['createElementsInParent'],
    readonly (Parameters<ElementAPI['createElementsInParent']>[0][number] & {
      type: ElementType<Catalog>
    })[]
  >
  createVectorElement: WithFirst<
    ElementAPI['createVectorElement'],
    ElementCreation<Catalog> & { type: 'vector' }
  >
  createVectorElementsInParent: WithFirst<
    ElementAPI['createVectorElementsInParent'],
    readonly (ElementCreation<Catalog> & { type: 'vector' })[]
  >
  getElementType: WithResult<
    ElementAPI['getElementType'],
    ElementType<Catalog> | 'workspace' | undefined
  >
  isContainerType(type: ElementType<Catalog> | 'workspace'): boolean
  supportsSizeEdits(
    type: ElementType<Catalog> | 'workspace' | undefined
  ): boolean
  requireSizeEditTarget(
    id: string,
    type: ElementType<Catalog> | 'workspace' | undefined
  ): void
  scaleElementAroundCenter(
    id: string,
    factors: Parameters<ElementAPI['scaleElementAroundCenter']>[1],
    options?: Parameters<ElementAPI['scaleElementAroundCenter']>[2],
    requiredType?: ElementType<Catalog>
  ): ReturnType<ElementAPI['scaleElementAroundCenter']>

  updateElementProperties(
    ids: Parameters<Update>[0],
    values: Omit<ElementProperties<Catalog>, 'id'>,
    options?: Parameters<Update>[2]
  ): ReturnType<Update>
  patchElementProperties(
    patches: readonly (Omit<Patch, 'values' | 'records'> & {
      values?: Omit<ElementProperties<Catalog>, 'id'>
      records: readonly RecordEdit[]
    })[],
    options?: Parameters<ElementAPI['patchElementProperties']>[1]
  ): ReturnType<ElementAPI['patchElementProperties']>
}

type Design = Common['design']
type ContextRequest = Parameters<Design['readDesignContext']>[0]
type ContextFilter<Catalog extends NodeCatalog> = Omit<
  NonNullable<ContextRequest['filter']>,
  'type'
> & { type?: ElementType<Catalog> | 'workspace' }
type BoardQuery<Catalog extends NodeCatalog> = Omit<
  ContextRequest,
  'filter'
> & { filter?: ContextFilter<Catalog> }

/** Editor-owned commands use this board's catalog. Injected source adapters keep their own contracts. */
export type WorkspaceCommon<Catalog extends NodeCatalog> = Replace<
  Common,
  {
    element: Replace<ElementAPI, ElementOverrides<Catalog>>
    design: Replace<
      Design,
      {
        readDesignContext: WithFirst<
          Design['readDesignContext'],
          BoardQuery<Catalog>
        >
        validateDesignContextQuery: WithFirst<
          Design['validateDesignContextQuery'],
          BoardQuery<Catalog>
        >
        validateDesignContextFilter: WithFirst<
          Design['validateDesignContextFilter'],
          ContextFilter<Catalog> | undefined
        >
        matchesDesignContextFilter(
          id: string,
          filter: ContextFilter<Catalog> | undefined,
          read: Parameters<Design['matchesDesignContextFilter']>[2]
        ): boolean
      }
    >
    vector: Replace<
      Common['vector'],
      {
        prepareVectorElementData: WithFirst<
          Common['vector']['prepareVectorElementData'],
          ElementCreation<Catalog> & { type: 'vector' }
        >
      }
    >
    systemContext: Replace<
      System,
      {
        getSnapshot(): EditorSnapshot
        switchPrimaryTool(tool: PrimaryToolType | 'none'): void
      }
    >
    text: Replace<
      Common['text'],
      {
        projectTextLayoutUpdate(
          elementId: string,
          values: ElementProperties<Catalog>
        ): ElementProperties<Catalog>
      }
    >
  }
>
