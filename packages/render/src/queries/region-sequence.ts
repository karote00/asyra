import type { RenderNode, RenderRegion } from '../types/render-object.js'
import type { Edges, RegionIndex } from './region-index.js'

export type TrackedRegion = RenderRegion & { readonly sequence: object }

/** Ranks are stable within a sequence until reset. */
export type RegionChanges = import('@asyra/utils').RankedChanges

/** A moved edge can affect intersection and enclosure, including exact contact. */
function scanEdges(a: Edges, b: Edges, visit: (strip: Edges) => void) {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  const right = Math.max(a.right, b.right)
  const bottom = Math.max(a.bottom, b.bottom)

  if (a.right < b.x || b.right < a.x || a.bottom < b.y || b.bottom < a.y) {
    visit(a)
    visit(b)

    return
  }

  if (a.x !== b.x) {
    visit({ x, y, right: Math.max(a.x, b.x), bottom })
  }

  if (a.right !== b.right) {
    visit({ x: Math.min(a.right, b.right), y, right, bottom })
  }

  const left = Math.max(a.x, b.x)
  const end = Math.min(a.right, b.right)

  if (a.y !== b.y) {
    visit({ x: left, y, right: end, bottom: Math.max(a.y, b.y) })
  }

  if (a.bottom !== b.bottom) {
    visit({ x: left, y: Math.min(a.bottom, b.bottom), right: end, bottom })
  }
}

export function orderedNodes(
  bitsByRank: Uint32Array,
  byRank: RenderNode[],
  result: RenderNode[]
) {
  let next = 0

  for (let i = 0; i < bitsByRank.length; i++) {
    let bits = bitsByRank[i]

    while (bits !== 0) {
      const bit = 31 - Math.clz32(bits & -bits)

      result[next++] = byRank[i * 32 + bit]
      bits &= bits - 1
    }
  }

  return result
}

/** The scene already owns document ranks. Retain only their hit bits between samples. */
export class RegionSequence {
  private range?: Edges

  private result: RenderNode[] = []

  private readonly hits: Uint32Array

  constructor(
    readonly purpose: RenderRegion['purpose'],
    readonly enclose: RenderRegion['enclose'],
    size: number,
    readonly changesOnly = false
  ) {
    this.hits = new Uint32Array(Math.ceil(size / 32))
  }

  scan(
    range: Edges,
    index: RegionIndex<RenderNode>,
    order: Map<RenderNode, number>,
    byRank: RenderNode[],
    accept: (node: RenderNode, box: Edges) => boolean
  ) {
    const changes = this.changesOnly
      ? {
          reset: !this.range,
          added: [] as { id: string; rank: number }[],
          removed: [] as number[]
        }
      : undefined
    let changed = !this.range
    let visitedCells = 0
    let checkedEntries = 0

    const update = (node: RenderNode, box: Edges) => {
      const rank = order.get(node)

      if (rank === undefined) {
        throw new Error('Region candidate is outside current document order')
      }

      const word = rank >>> 5
      const bit = 1 << (rank & 31)
      const hit =
        box.x <= range.right &&
        box.right >= range.x &&
        box.y <= range.bottom &&
        box.bottom >= range.y &&
        accept(node, box)

      if (hit !== Boolean(this.hits[word] & bit)) {
        this.hits[word] ^= bit
        if (changes) {
          if (hit) {
            changes.added.push({ id: node.label, rank })
          } else {
            changes.removed.push(rank)
          }
        }

        changed = true
      }

      return false
    }

    const visit = (strip: Edges) => {
      const count = index.scan(strip, update)

      visitedCells += count.visitedCells
      checkedEntries += count.checkedEntries
    }

    if (this.range) {
      scanEdges(this.range, range, visit)
    } else {
      visit(range)
    }

    this.range = range
    if (changed && !changes) {
      this.result = orderedNodes(this.hits, byRank, [])
      Object.freeze(this.result)
    }

    return { values: this.result, changes, visitedCells, checkedEntries }
  }
}
