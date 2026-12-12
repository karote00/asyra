import { CreationTools, creationTool, type ModelTool } from '../domain/tools.js'
import { ViewKeys, type ModelRuntime } from '../init/runtime.js'

/** Tool buttons observe Framework state and submit common-API intents. */
export function bindToolBar(
  root: HTMLElement,
  runtime: ModelRuntime,
  showModel: () => void
) {
  const buttons = [
    ...CreationTools.map((tool) => ({
      id: tool.id,
      tool: tool.id as ModelTool
    })),
    ...(['select', 'pan', 'orbit'] as const).map((tool) => ({
      id: `mode-${tool}`,
      tool
    }))
  ].map(({ id, tool }) => {
    const element = root.querySelector<HTMLButtonElement>(`#${id}`)

    if (!element) {
      throw new Error(`Missing tool button: ${id}`)
    }

    const click = () =>
      void runtime.actions
        .setTool(tool)
        .catch((error) => runtime.status(String(error)))

    element.addEventListener('click', click)

    return {
      element,
      tool,

      release: () => element.removeEventListener('click', click)
    }
  })
  const release = runtime.apis.onUIPropertyChange<ModelTool>(
    ViewKeys.tool,
    (tool) => {
      if (creationTool(tool)) {
        showModel()
      }

      for (const button of buttons) {
        button.element.setAttribute(
          'aria-pressed',
          String(button.tool === tool)
        )
      }
    }
  )

  return () => {
    release()
    buttons.forEach((button) => button.release())
  }
}
