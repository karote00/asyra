import type { DesignEditor, WorkspaceNode } from '../types/editor.js'
import type { NodeView } from '../shared/types/node-views.js'
import {
  defineNode as node,
  defineTool as tool,
  defineAction as action,
  defineExtension as extension
} from '../shared/definitions/customization.js'

export const defineTool = tool<DesignEditor<string>>
export const defineAction = action<DesignEditor<string>>
export const defineExtension = extension<DesignEditor<string>>

export function defineNode<
  const D extends {
    id: string
    node: WorkspaceNode
    render?: NodeView['render']
  }
>(definition: D) {
  return node(definition)
}
