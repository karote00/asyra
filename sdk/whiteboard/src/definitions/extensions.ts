import type { BoardEditor, NodeDefinition } from '../types/board.js'
import type { NodeView } from '../shared/types/node-views.js'
import {
  defineNode as node,
  defineTool as tool,
  defineAction as action,
  defineExtension as extension
} from '../shared/definitions/customization.js'

export const defineTool = tool<BoardEditor>
export const defineAction = action<BoardEditor>
export const defineExtension = extension<BoardEditor>

export function defineNode<
  const D extends NodeDefinition & { render?: NodeView['render'] }
>(definition: D) {
  return node(definition)
}
