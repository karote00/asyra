import type { CustomAction, CustomTool, Release } from './commands.js'
import type { Mount, NodeView } from './node-views.js'

export type { CustomAction, CustomTool, ToolEvent } from './commands.js'
export type { NodeView, NodeViewContext } from './node-views.js'
export type Placement = 'toolbar' | 'properties' | 'contextMenu' | 'popup'
export type BindCommand = (
  button: HTMLButtonElement,
  id: string,
  customContent?: boolean
) => Release
export interface Extension<E> {
  id: string
  actions?: readonly CustomAction<E>[]
  tools?: readonly CustomTool<E>[]
  shortcuts?: Readonly<Record<string, string>>
  toolbar?: readonly string[]
  contextMenu?: readonly string[]
  properties?: readonly string[]
  popup?: readonly string[]
  views?: readonly NodeView[]
  bindControls?: Mount<[bindCommand: BindCommand]>
  slots?: Partial<
    Record<
      Placement,
      Mount<[host: HTMLElement, editor: E, bindCommand: BindCommand]>
    >
  >
  setup?: Mount<[editor: E]>
}
export type Customization<E> = Omit<Extension<E>, 'id'> & {
  plugins?: readonly Extension<E>[]
}
export interface CustomEditor<E> {
  setShortcut(id: string, key: string): Release
  registerTool(tool: CustomTool<E>): Release
  registerAction(action: CustomAction<E>): Release
  executeAction(id: string): void | Promise<void>
  activateTool(id: string): void
  deactivateTool(): void
  observeCommands(listener: Release): Release
  getCommands(): readonly {
    id: string
    label: string
    shortcut?: string
    active: boolean
  }[]
  installExtension(plugin: Extension<E>): Release
  showPopup(visible?: boolean): void
}
