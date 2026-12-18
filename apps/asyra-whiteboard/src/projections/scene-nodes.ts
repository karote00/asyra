import type { Core } from '@asyra/core'
import { EntityTypes, type ElementInstanceTypes } from '@asyra/utils'
import { worldPose } from '../domain/bounds'
import {
  BOARD_COMPONENT,
  BOARD_FRAME,
  DEFAULT_VALUES,
  type BoardNode,
  type BoardValues
} from '../domain/model'

type Scene = ReturnType<Core['getPresetDependencies']>['sceneTree']
const inputs = Object.keys(DEFAULT_VALUES)

function isMember(
  element?: ElementInstanceTypes
): element is ElementInstanceTypes {
  const type = element?.get('type')

  return (
    type === BOARD_COMPONENT ||
    type === BOARD_FRAME ||
    type === EntityTypes.GROUP
  )
}

// Scalar reads borrow the same Computed owner as Render. Never retain a
// position or attach an App property bag to a SceneTree element.
class Fields implements BoardNode {
  constructor(private readonly element: ElementInstanceTypes) {}

  get id() {
    return this.element.get('id')
  }

  get parentId() {
    return this.element.get('parentId')
  }

  private field<K extends keyof BoardValues>(key: K): BoardValues[K] {
    const fields = this.element.computed as unknown as {
      get<T extends keyof BoardValues>(key: T): BoardValues[T]
    }

    return fields.get(key)
  }

  get nodeType() {
    return this.field('nodeType')
  }

  get fields() {
    return this.field('fields')
  }

  get kind() {
    return this.field('kind')
  }

  get x() {
    return this.field('x')
  }

  get y() {
    return this.field('y')
  }

  get width() {
    return this.field('width')
  }

  get height() {
    return this.field('height')
  }

  get rotation() {
    return this.field('rotation')
  }

  get fill() {
    return this.field('fill')
  }

  get fillOpacity() {
    return this.field('fillOpacity')
  }

  get fillVisible() {
    return this.field('fillVisible')
  }

  get border() {
    return this.field('border')
  }

  get borderWidth() {
    return this.field('borderWidth')
  }

  get borderStyle() {
    return this.field('borderStyle')
  }

  get opacity() {
    return this.field('opacity')
  }

  get radius() {
    return this.field('radius')
  }

  get text() {
    return this.field('text')
  }

  get labelPosition() {
    return this.field('labelPosition')
  }

  get fontSize() {
    return this.field('fontSize')
  }

  get textColor() {
    return this.field('textColor')
  }

  get textAlign() {
    return this.field('textAlign')
  }

  get verticalAlign() {
    return this.field('verticalAlign')
  }

  get points() {
    return this.field('points')
  }

  get waypoints() {
    return this.field('waypoints')
  }

  get start() {
    return this.field('start')
  }

  get end() {
    return this.field('end')
  }

  get assetId() {
    return this.field('assetId')
  }
}

// The ReadonlyMap contract lets the routing and editing algorithms consume
// SceneTree directly. Snapshots belong to callers, never to this view.
export class SceneNodes implements ReadonlyMap<string, BoardNode> {
  private readonly scene: Scene

  constructor(
    private readonly core: Core,
    private readonly world: boolean
  ) {
    this.scene = core.getPresetDependencies().sceneTree
  }

  readonly lookup = { get: (id: string) => this.read(id) }

  compositions = 0

  // Only frame containment has candidates that do not come from Render.
  // Walk the canonical siblings for the competing branches, without
  // retaining an alternate hierarchy or stacking order between commands.
  topCandidate(ids: readonly string[]) {
    const { core } = this

    if (ids.length < 2) {
      return ids[0]
    }

    const branches = new Set(ids)
    const workspace = core.getCurrentWorkspaceId()

    for (const id of ids) {
      let parent = core.getElementMetadata(id)?.parentId

      while (parent && parent !== workspace && !branches.has(parent)) {
        branches.add(parent)
        parent = core.getElementMetadata(parent)?.parentId
      }
    }

    const candidates = new Set(ids)
    let current = workspace
    let top: string | undefined

    while (current) {
      const count = core.getElementMetadata(current)?.childCount

      if (!count) {
        break
      }

      const next = core
        .getElementChildren(current, 0, count)
        .elementIds.reverse()
        .find((id) => branches.has(id))

      if (!next) {
        break
      }

      current = next
      if (candidates.has(current)) {
        top = current
      }
    }

    return top
  }

  get size() {
    return this.core.getCanonicalElementCount()
  }

  isRootShape(id: string, workspace: string) {
    const element = this.scene.getElementById(id)

    return (
      element?.get('type') === BOARD_COMPONENT &&
      element.get('parentId') === workspace
    )
  }

  derived<T>(id: string, key: string) {
    const element = this.scene.getElementById(id)

    if (!isMember(element)) {
      return undefined
    }

    const fields = element.computed as unknown as { get(name: string): T }

    return fields.get(key)
  }

  has(id: string) {
    return isMember(this.scene.getElementById(id))
  }

  // Read the applied pose before the next Render flush. Only nested shapes
  // require composition. Groups have Preset fields and no board-data slot.
  read(id: string): BoardNode | undefined {
    const element = this.scene.getElementById(id)

    if (!isMember(element)) {
      return undefined
    }

    if (
      element.get('type') === EntityTypes.GROUP ||
      (this.world && element.get('parentId') !== this.scene.workspace)
    ) {
      return this.get(id)
    }

    return new Fields(element)
  }

  get(id: string): BoardNode | undefined {
    const element = this.scene.getElementById(id)

    if (!isMember(element)) {
      return undefined
    }

    const parentId = element.get('parentId')
    const node = {
      ...DEFAULT_VALUES,
      ...element.getAllComputedData(inputs),
      id,
      parentId
    } as BoardNode

    if (element.get('type') === EntityTypes.GROUP) {
      node.kind = 'group'
    }

    if (this.world && parentId !== this.scene.workspace) {
      this.compositions++
      Object.assign(node, worldPose(node, this.read(parentId)))
    }

    return node
  }

  *keys(): MapIterator<string> {
    for (const [id, element] of this.scene.getAllElements()) {
      if (isMember(element)) {
        yield id
      }
    }
  }

  *values(): MapIterator<BoardNode> {
    for (const id of this.keys()) {
      const node = this.get(id)

      if (node) {
        yield node
      }
    }
  }

  *entries(): MapIterator<[string, BoardNode]> {
    for (const node of this.values()) {
      yield [node.id, node]
    }
  }

  [Symbol.iterator]() {
    return this.entries()
  }

  forEach(
    callback: (
      value: BoardNode,
      key: string,
      map: ReadonlyMap<string, BoardNode>
    ) => void,
    thisArg?: unknown
  ) {
    for (const node of this.values()) {
      callback.call(thisArg, node, node.id, this)
    }
  }
}
