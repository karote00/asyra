import type { CustomAction, CustomTool } from '../types/commands.js'
import type { Extension } from '../types/customization.js'

export function defineTool<E>(tool: CustomTool<E>) {
  return tool
}

export function defineAction<E>(action: CustomAction<E>) {
  return action
}

export function defineExtension<E>(plugin: Extension<E>) {
  return plugin
}

export function defineNode<const D extends { id: string }>(definition: D): D {
  return definition
}
