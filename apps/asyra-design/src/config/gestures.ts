import { defaultGestures, commandBindings } from './gesture-commands'
import { withCanvasGestures } from '@asyra/preset'
import { GestureKey, InputType, type RawInputEvent } from '@asyra/utils'
import { workspacePointer } from '../workspace/dom'
import { featureEnabled } from '../workspace-features'
import { viewportApis } from '../common-apis/viewport'
import { keyCombinations } from './key-combinations'

export function designInput() {
  const mappings = withCanvasGestures(keyCombinations)

  // Route the exact scale through the same viewport operation as workspace zoom.
  // Wheel zoom uses a fixed step and cannot express a pinch ratio.
  mappings['design.viewport.gesture'] = [
    {
      type: InputType.GESTURE,
      keys: [GestureKey.PAN],

      callback(raw: RawInputEvent) {
        if (!featureEnabled('pan')) {
          return false
        }

        const { x, y } = viewportApis.getPosition()

        viewportApis.panTo(x + raw.pointer.deltaX, y + raw.pointer.deltaY)
      }
    },
    {
      type: InputType.GESTURE,
      keys: [GestureKey.PINCH],

      callback(raw: RawInputEvent) {
        if (!featureEnabled('zoom') || !raw.gesture) {
          return false
        }

        const { clientX, clientY } = workspacePointer(raw)

        viewportApis.zoomToCenter(
          viewportApis.getScale() * raw.gesture.scale,
          clientX,
          clientY
        )
      }
    }
  ]

  for (const [event, rules] of Object.entries(
    commandBindings(defaultGestures)
  )) {
    mappings[event] = [...mappings[event], ...rules]
  }

  return mappings
}
