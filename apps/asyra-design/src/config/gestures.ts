import { defaultGestures, commandBindings } from './gesture-commands'
import { cameraGestureCombinations, withCanvasGestures } from '@asyra/preset'
import { workspacePointer } from '../workspace/dom'
import { featureEnabled } from '../workspace-features'
import { viewportApis } from '../common-apis/viewport'
import { keyCombinations } from './key-combinations'

export function designInput() {
  const mappings = withCanvasGestures(keyCombinations)

  // Route the exact scale through the same viewport operation as workspace zoom.
  // Wheel zoom uses a fixed step and cannot express a pinch ratio.
  mappings['design.viewport.gesture'] = cameraGestureCombinations((raw) => {
    const { deltaX, deltaY } = raw.pointer
    let handled = false

    if ((deltaX || deltaY) && featureEnabled('pan')) {
      const { x, y } = viewportApis.getPosition()

      viewportApis.panTo(x + deltaX, y + deltaY)
      handled = true
    }

    if (raw.gesture && raw.gesture.scale !== 1 && featureEnabled('zoom')) {
      const { clientX, clientY } = workspacePointer(raw)

      viewportApis.zoomToCenter(
        viewportApis.getScale() * raw.gesture.scale,
        clientX,
        clientY
      )
      handled = true
    }

    return handled
  })

  for (const [event, rules] of Object.entries(
    commandBindings(defaultGestures)
  )) {
    mappings[event] = [...mappings[event], ...rules]
  }

  return mappings
}
