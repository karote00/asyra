import type { BindSelection } from '@asyra/ui-context'
import {
  EntityTypes,
  type ComputedAttrs,
  type GroupRawData,
  type Setter
} from '@asyra/utils'
import type { PresetDependencies } from '../types.js'
import {
  measureGroupChildren,
  transformGroupOffset,
  type GroupBounds
} from '../group-bounds.js'

const layoutKeys = ['x', 'y', 'width', 'height'] as const
const transforms = new Set<string>([
  ...layoutKeys,
  'scaleX',
  'scaleY',
  'rotation',
  'skewX',
  'skewY'
])

type GeometryFields = ComputedAttrs & Pick<GroupBounds, 'skewX' | 'skewY'>
interface GeometryReader {
  get<K extends keyof GeometryFields>(
    key: K,
    optional: true
  ): GeometryFields[K] | undefined
}

type Track = Parameters<BindSelection>[1]
type Resolve = (id: string) => GeometryReader | undefined
type Hierarchy = Record<string, Partial<GroupRawData>>

// Content is local to the Group. Translating it only changes the position
// added to the retained offset. Scaling or rotating changes the offset itself.
function bindGroup(
  id: string,
  tree: Hierarchy,
  resolve: Resolve,
  track: Track
) {
  // A group already depends on its descendants. Bind the live components
  // for this hierarchy once, without manufacturing a record for each leaf.
  const inputs = new Map<string, GeometryReader>()

  function bind(groupId: string, invalidateParent?: () => void) {
    if (inputs.has(groupId)) {
      throw new Error('Invalid cyclic group layout')
    }

    const pose = resolve(groupId)

    if (!pose) {
      return
    }

    const children = tree[groupId]?.children ?? []
    let bounds: GroupBounds | undefined
    let offset: ReturnType<typeof transformGroupOffset> | undefined

    const content = () =>
      (bounds ??= measureGroupChildren(
        children,
        (childId) => inputs.get(childId),
        (childId) => tree[childId]?.type
      ))

    const origin = () =>
      (offset ??= transformGroupOffset(
        {
          rotation: pose.get('rotation', true),
          scaleX: pose.get('scaleX', true),
          scaleY: pose.get('scaleY', true)
        },
        content(),
        false
      ))

    const read = (key: keyof ComputedAttrs) => {
      switch (key) {
        case 'x':
        case 'y':
          return (pose.get(key, true) ?? NaN) + origin()[key]
        case 'width':
        case 'height':
          return content()[key]
        default:
          return pose.get(key, true)
      }
    }

    const input = { get: read } as GeometryReader

    inputs.set(groupId, input)

    function clearBounds() {
      if (bounds) {
        bounds = undefined
        offset = undefined
        invalidateParent?.()
      }
    }

    track(groupId, (key) => {
      if (key === 'rotation' || key === 'scaleX' || key === 'scaleY') {
        offset = undefined

        return ['x', 'y']
      }
    })

    const invalidateChild = (key: string) => {
      if (transforms.has(key)) {
        clearBounds()

        return layoutKeys
      }
    }

    for (const childId of children) {
      track(childId, invalidateChild)
      if (tree[childId]?.type === EntityTypes.GROUP) {
        bind(childId, clearBounds)
      } else {
        const child = resolve(childId)

        if (child) {
          inputs.set(childId, child)
        }
      }
    }

    return input
  }

  return bind(id)
}

// Custom array callbacks expect live attributes, including the Group's local extent.
function groupRecord(record: ComputedAttrs, layout: GeometryReader) {
  return Object.create(
    record,
    Object.fromEntries(
      layoutKeys.map((key) => [
        key,
        {
          enumerable: true,

          get: () => layout.get(key, true)
        }
      ])
    )
  ) as ComputedAttrs
}

/** Selected groups are single inputs. Their children supply local content bounds only. */
export function observePlanarSelection(deps: PresetDependencies) {
  const { sceneTree, uiContext } = deps

  const component = (id: string) =>
    sceneTree.getElementById(id)?.computed as GeometryReader | undefined

  // Only explicit array consumers request the live attribute records.
  const record = (id: string) =>
    (
      sceneTree.getElementById(id)?.computed as
        Setter<ComputedAttrs> | undefined
    )?.data

  return uiContext.observeSelection((selectedIds, track) => {
    let hierarchy: Hierarchy | undefined
    let groups: Map<string, GeometryReader> | undefined
    let elements: ComputedAttrs[] | undefined

    const tree = () =>
      (hierarchy ??= uiContext.get<Hierarchy>('elementDataMap') ?? {})

    function group(id: string) {
      const existing = groups?.get(id)

      if (existing) {
        return existing
      }

      const layout = bindGroup(id, tree(), component, track)

      if (!layout) {
        return
      }

      groups ??= new Map()
      groups.set(id, layout)

      return layout
    }

    const isGroup = (id: string) => tree()[id]?.type === EntityTypes.GROUP

    const context = {
      selectedIds,

      get elements() {
        if (!elements) {
          const result: ComputedAttrs[] = []

          for (const id of selectedIds) {
            const element = record(id)

            if (element) {
              const layout = isGroup(id) ? group(id) : undefined

              result.push(layout ? groupRecord(element, layout) : element)
            }
          }

          elements = result
        }

        return elements
      }
    }

    // Keep the component reader out of the enumerable callback data.
    return Object.defineProperty(context, 'getComputed', {
      value: (id: string) => (isGroup(id) ? group(id) : component(id))
    })
  })
}
