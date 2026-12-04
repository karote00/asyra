import {
  mountEmbedded,
  type EmbeddedOptions
} from '@asyra/asyra-whiteboard/workspace'
import { createCanvas } from '@asyra/sdk-components/canvas'

// Run in the workspace realm so the binding and renderer share the same canvas.
export function mount(container: HTMLElement, options: EmbeddedOptions) {
  return mountEmbedded(container, options, async (host, start, dispose) => {
    const canvas = host.ownerDocument.createElement('canvas')

    canvas.style.cssText = 'width:100%;height:100%;display:block'
    const binding = createCanvas(canvas)

    try {
      host.append(canvas)
      await binding.mount(async (target) => {
        await start(target)

        return { tools: undefined, destroy: dispose }
      })

      return binding.destroy
    } catch (error) {
      await binding.destroy()
      throw error
    }
  })
}
