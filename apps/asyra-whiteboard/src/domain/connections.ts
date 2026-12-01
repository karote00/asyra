import type { BoardValues } from './model'

export const CONNECTION_ANCHORS = {
  top: [0.5, 0],
  right: [1, 0.5],
  bottom: [0.5, 1],
  left: [0, 0.5]
} as const

export type ConnectionSide = keyof typeof CONNECTION_ANCHORS

export function canBindArrowTarget(node: Pick<BoardValues, 'kind'>): boolean {
  return node.kind !== 'arrow' && node.kind !== 'draw'
}

export function blocksConnection(node: Pick<BoardValues, 'kind'>): boolean {
  return (
    canBindArrowTarget(node) && node.kind !== 'frame' && node.kind !== 'group'
  )
}
