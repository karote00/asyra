import { emitDiagnosticCounter } from '@asyra/utils'
import type { RenderRegion, RenderNode } from '../types/render-object.js'
import { RegionPlacement } from './region-placement.js'
import {
  RegionSequence,
  orderedNodes,
  type TrackedRegion,
  type RegionChanges
} from './region-sequence.js'
import { RegionIndex, readRegionBounds, type Edges } from './region-index.js'

type RegionChange =
  'position' | 'transform' | 'geometry' | 'content' | 'presentation'

class RegionMeasurements {
  readonly index = new RegionIndex<RenderNode>()

  readonly dirty = new Set<RenderNode>()

  forget(node: RenderNode) {
    this.dirty.delete(node)
    this.index.delete(node)
  }
}

/** Workspace transforms and order are shared. Content and interaction
 * have different extents and never force each other's measurements. */
export class SceneRegionQuery {
  private sequences?: WeakMap<object, RegionSequence>

  private interaction?: RegionMeasurements

  private content?: RegionMeasurements

  private readonly subtrees = new Set<RenderNode>()

  private order: Map<RenderNode, number> | null = null

  private readonly byRank: RenderNode[] = []

  private pendingMembers?: readonly RenderNode[]

  private readonly placements = new WeakMap<RenderNode, RegionPlacement>()

  // Terminal translations do not have a subtree to traverse. Resolve them
  // after ancestor and membership work, using the final parent matrix.
  private readonly translations = new Set<RenderNode>()

  private readonly linearChanges = new Set<RenderNode>()

  private invalidateLocal(node: RenderNode, interaction: boolean) {
    const placement = this.placements.get(node)

    this.content?.dirty.add(node)
    if (placement) {
      placement.content = undefined
    }

    if (interaction) {
      this.interaction?.dirty.add(node)
      if (placement) {
        placement.interaction = undefined
      }
    }
  }

  constructor(
    private readonly root: RenderNode,
    readonly includes: (node: RenderNode) => boolean
  ) {
    this.subtrees.add(root)
  }

  private contains(node: RenderNode): boolean {
    for (
      let current: RenderNode | null = node;
      current;
      current = current.parent
    ) {
      if (current === this.root) {
        return true
      }
    }

    return false
  }

  changeSubtrees(nodes: readonly RenderNode[]): void {
    // The order is frozen at the Render handoff. No geometry is retained here.
    if (nodes === this.pendingMembers) {
      return
    }

    this.pendingMembers = Object.isFrozen(nodes) ? nodes : undefined
    const ancestors = new Set<RenderNode>()

    for (const node of nodes) {
      this.change(node, 'position', ancestors)
    }
  }

  change(
    node: RenderNode,
    reason: RegionChange,
    ancestors?: Set<RenderNode>
  ): void {
    // A paint child has no independent document transform.
    if (!node.regionMember && node.parent?.regionMember && node !== this.root) {
      node = node.parent
      reason = 'geometry'
    }

    const descendants =
      reason === 'position' || reason === 'transform' || reason === 'geometry'

    if (node === this.root) {
      this.sequences = undefined
      if (descendants) {
        this.subtrees.add(node)
      }

      return
    }

    // Only ancestors already attached to this query enter the batch set.
    const parentKnown = node.parent && ancestors?.has(node.parent)

    if (!parentKnown && !this.contains(node)) {
      return
    }

    this.sequences = undefined
    if (
      reason === 'position' &&
      !node.children.some((child) => !node.regionMember || child.regionMember)
    ) {
      this.translations.add(node)
    } else if (descendants) {
      this.subtrees.add(node)
      if (reason !== 'position') {
        this.linearChanges.add(node)
      }
    }

    // Movement alone cannot invalidate the node's local shape. Independent
    // local damage must survive a later reversal of its workspace transform.
    if (reason === 'geometry' || reason === 'content') {
      this.invalidateLocal(
        node,
        reason === 'geometry' || !node.hasOwnInteractionGeometry
      )
    }

    if (parentKnown) {
      return
    }

    for (
      let parent = node.parent;
      parent && parent !== this.root;
      parent = parent.parent
    ) {
      if (ancestors?.has(parent)) {
        break
      }

      ancestors?.add(parent)
      this.invalidateLocal(parent, !parent.hasOwnInteractionGeometry)
    }
  }

  membership(parent: RenderNode, child: RenderNode): void {
    if (!this.contains(parent) && !this.contains(child)) {
      return
    }

    this.pendingMembers = undefined
    if (!parent.regionMember || child.regionMember) {
      if (this.translations.delete(parent)) {
        this.subtrees.add(parent)
      }

      this.subtrees.add(child)
      this.linearChanges.add(child)
    }

    this.change(
      parent,
      parent.regionMember && !child.regionMember ? 'geometry' : 'content'
    )
    if (this.includesSubtree(child)) {
      this.order = null
      this.byRank.length = 0
    }
  }

  reorder(parent: RenderNode, child: RenderNode): void {
    if (this.contains(parent) && this.includesSubtree(child)) {
      this.sequences = undefined
      this.order = null
      this.byRank.length = 0
    }
  }

  private includesSubtree(node: RenderNode): boolean {
    const pending = [node]

    while (pending.length) {
      const current = pending.pop()

      if (!current) {
        break
      }

      if (this.includes(current)) {
        return true
      }

      for (const child of current.children) {
        pending.push(child)
      }
    }

    return false
  }

  forget(node: RenderNode): void {
    this.pendingMembers = undefined
    const indexed = this.order?.has(node)

    this.interaction?.forget(node)
    this.content?.forget(node)
    this.translations.delete(node)
    this.subtrees.delete(node)
    this.placements.delete(node)
    this.linearChanges.delete(node)
    if (indexed) {
      this.sequences = undefined
      this.order = null
      this.byRank.length = 0
    }
  }

  prepare(purpose: RenderRegion['purpose']): RegionIndex<RenderNode> {
    this.pendingMembers = undefined
    const kind = purpose ?? 'content'
    let active = this[kind]

    if (!active) {
      const first = !this.content && !this.interaction

      active = new RegionMeasurements()
      this[kind] = active
      if (!first) {
        for (const node of this.documentOrder().keys()) {
          if (node !== this.root && this.includes(node)) {
            active.dirty.add(node)
          }
        }
      }
    }

    if (!active.dirty.size && !this.subtrees.size && !this.translations.size) {
      emitDiagnosticCounter('region-query:bounds-read', 0)

      return active.index
    }

    const other = kind === 'interaction' ? this.content : this.interaction

    if (this.subtrees.size) {
      this.resolveSubtrees(active, other, kind)
    }

    for (const node of this.translations) {
      const placement = this.placements.get(node)
      const parent = node.parent && this.placements.get(node.parent)

      // Attach, detach and replacement are resolved by the subtree pass.
      if (!placement || !parent || !placement.translate(parent, node)) {
        continue
      }

      other?.dirty.add(node)
      if (!placement.move(active.index, node, kind)) {
        active.dirty.add(node)
      }
    }

    this.translations.clear()
    let measured = 0

    for (const node of active.dirty) {
      const placement = this.placements.get(node)

      if (!placement || !node.getEngineHandle() || !this.includes(node)) {
        this.interaction?.forget(node)
        this.content?.forget(node)
        continue
      }

      if (placement.move(active.index, node, kind)) {
        continue
      }

      const local =
        purpose === 'interaction'
          ? node.getInteractionBounds()
          : node.getPresentationLocalBounds()

      if (local) {
        placement.measure(active.index, node, kind, local)
        measured++
      } else {
        active.index.delete(node)
      }
    }

    active.dirty.clear()
    emitDiagnosticCounter('region-query:bounds-read', measured)
    this.documentOrder()

    return active.index
  }

  private resolveSubtrees(
    active: RegionMeasurements,
    other: RegionMeasurements | undefined,
    kind: 'content' | 'interaction'
  ) {
    const base = this.root.parent ?? this.root
    const visited = new Set<RenderNode>()
    const checkedParents = new Map<RenderNode, boolean>()
    const pending: RenderNode[] = []

    for (const root of this.subtrees) {
      if (visited.has(root)) {
        continue
      }

      const contained =
        root === this.root ||
        (!!root.parent &&
          (checkedParents.get(root.parent) ?? this.contains(root.parent)))

      pending.push(root)
      // A child may be queued before a moved ancestor. Put those ancestors
      // on top of the stack before reusing any retained parent transform.
      // Siblings share the same dependency path for this traversal.
      for (
        let parent = root === this.root ? null : root.parent;
        parent && !checkedParents.has(parent) && !visited.has(parent);
        parent = parent.parent
      ) {
        checkedParents.set(parent, contained)
        if (this.subtrees.has(parent)) {
          pending.push(parent)
        }

        if (parent === this.root) {
          break
        }
      }

      while (pending.length) {
        const node = pending.pop()

        if (!node || visited.has(node)) {
          continue
        }

        visited.add(node)
        this.translations.delete(node)
        const prior = this.placements.get(node)
        const parent = node.parent && this.placements.get(node.parent)
        let linearChanged = true

        if (!contained) {
          this.placements.delete(node)
          this.content?.forget(node)
          this.interaction?.forget(node)
        } else {
          let placement = prior

          if (prior && parent && !this.linearChanges.has(node)) {
            if (!prior.translate(parent, node)) {
              continue
            }

            linearChanged = false
          } else {
            const matrix = node.getTransformRelativeTo(
              base,
              parent ?? undefined
            )

            linearChanged =
              !prior ||
              matrix.a !== prior.a ||
              matrix.b !== prior.b ||
              matrix.c !== prior.c ||
              matrix.d !== prior.d
            if (
              !linearChanged &&
              prior &&
              matrix.tx === prior.tx &&
              matrix.ty === prior.ty
            ) {
              continue
            }

            if (!prior || linearChanged) {
              placement = new RegionPlacement(matrix)
              this.placements.set(node, placement)
            } else {
              prior.tx = matrix.tx
              prior.ty = matrix.ty
            }
          }

          if (node !== this.root) {
            other?.dirty.add(node)
            if (!placement?.move(active.index, node, kind)) {
              active.dirty.add(node)
            }
          }
        }

        for (const child of node.children) {
          if (!node.regionMember || child.regionMember) {
            if (linearChanged && prior) {
              this.linearChanges.add(child)
            }

            pending.push(child)
          }
        }
      }
    }

    this.linearChanges.clear()
    this.subtrees.clear()
  }

  private documentOrder() {
    if (!this.order) {
      const order = new Map<RenderNode, number>()

      this.byRank.length = 0
      // Postorder gives children before parents while preserving sibling order.
      const pending: [RenderNode, boolean][] = [[this.root, false]]

      while (pending.length) {
        const entry = pending.pop()

        if (!entry) {
          break
        }

        const [node, expanded] = entry

        if (expanded) {
          order.set(node, order.size)
          this.byRank.push(node)
          continue
        }

        pending.push([node, true])
        for (let i = node.children.length - 1; i >= 0; i--) {
          if (!node.regionMember || node.children[i].regionMember) {
            pending.push([node.children[i], false])
          }
        }
      }

      this.order = order
      emitDiagnosticCounter('region-query:order-visit', order.size)
    }

    return this.order
  }

  query(bounds: RenderRegion): RenderNode[] {
    return this.scan(bounds, false).values
  }

  changes(bounds: TrackedRegion): RegionChanges {
    const result = this.scan(bounds, true)

    if (!('changes' in result) || !result.changes) {
      throw new Error('Expected a tracked region')
    }

    return result.changes
  }

  private scan(
    bounds: RenderRegion,
    changesOnly: boolean
  ): { values: RenderNode[]; changes?: RegionChanges } {
    const range = readRegionBounds(bounds)
    const index = this.prepare(bounds.purpose)
    // Parents are shared by siblings. Presentation can change without a
    // geometry edit, so no result survives this query or an external call.
    const visibility = new Map<RenderNode, boolean>()
    const path: RenderNode[] = []

    const accept = (node: RenderNode, box: Edges) => {
      if (
        bounds.enclose &&
        (box.x < range.x ||
          box.y < range.y ||
          box.right > range.right ||
          box.bottom > range.bottom)
      ) {
        if (!bounds.sequence && visibility.size) {
          visibility.clear()
        }

        if (bounds.enclose(node.label)) {
          return false
        }
      }

      if (!node.visible || !node.renderable) {
        return false
      }

      let parent = node.parent
      let visible = true

      while (parent && parent !== this.root) {
        const known = visibility.get(parent)

        if (known !== undefined) {
          if (!path.length) {
            return known
          }

          visible = known
          break
        }

        path.push(parent)
        if (!parent.visible || !parent.renderable) {
          visible = false
          break
        }

        parent = parent.parent
      }

      for (const ancestor of path) {
        visibility.set(ancestor, visible)
      }

      path.length = 0

      return visible
    }

    let candidates

    if (bounds.sequence) {
      const sequences = (this.sequences ??= new WeakMap())
      const order = this.documentOrder()
      let sequence = sequences.get(bounds.sequence)

      if (
        !sequence ||
        sequence.changesOnly !== changesOnly ||
        sequence.enclose !== bounds.enclose ||
        sequence.purpose !== bounds.purpose
      ) {
        sequence = new RegionSequence(
          bounds.purpose,
          bounds.enclose,
          order.size,
          changesOnly
        )
      }

      // A failed or reentrant predicate must not leave a partial result reusable.
      sequences.delete(bounds.sequence)
      candidates = sequence.scan(range, index, order, this.byRank, accept)
      sequences.set(bounds.sequence, sequence)
    } else {
      candidates = index.scan(range, accept)
    }

    emitDiagnosticCounter('region-query:cell-visit', candidates.visitedCells)
    emitDiagnosticCounter(
      'region-query:candidate-check',
      candidates.checkedEntries
    )

    if (!bounds.sequence) {
      this.inDocumentOrder(candidates.values)
    }

    return candidates
  }

  private inDocumentOrder(result: RenderNode[]) {
    const order = this.documentOrder()

    const position = (node: RenderNode) => {
      const value = order.get(node)

      if (value === undefined) {
        throw new Error('Region candidate is outside current document order')
      }

      return value
    }

    if (result.length < 2) {
      return result
    }

    // Each indexed node belongs to exactly one cell and has a unique rank.
    // Use a bit per rank when it fits in the same space as the sparse list.
    const words = Math.ceil(order.size / 32)

    if (words <= result.length) {
      const ranks = new Uint32Array(words)

      for (const node of result) {
        const rank = position(node)

        ranks[rank >>> 5] |= 1 << (rank & 31)
      }

      return orderedNodes(ranks, this.byRank, result)
    } else {
      const ranks = new Uint32Array(result.length)

      for (let i = 0; i < result.length; i++) {
        ranks[i] = position(result[i])
      }

      ranks.sort()
      for (let i = 0; i < result.length; i++) {
        result[i] = this.byRank[ranks[i]]
      }
    }

    return result
  }
}
