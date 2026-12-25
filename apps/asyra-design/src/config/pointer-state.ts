import {
  MouseButton,
  type PositionData,
  type RawInputEvent
} from '@asyra/utils'
import { PresetSystemPropertyKeys as Keys } from '@asyra/preset'
import core from '../contexts'
import { workspacePointer } from '../workspace/dom'

function publishIfChanged(key: string, value: boolean | MouseButton | null) {
  if (core.getSystemProperty(key) !== value) {
    core.setSystemProperty(key, value)
  }
}

function publishModifiers(
  { modifiers }: RawInputEvent,
  ctrl: boolean | undefined,
  meta: boolean | undefined
) {
  publishIfChanged(Keys.KEY_SHIFT, modifiers.shift)
  if (ctrl !== modifiers.ctrl) {
    core.setSystemProperty(Keys.KEY_CTRL, modifiers.ctrl)
  }

  publishIfChanged(Keys.KEY_ALT, modifiers.alt)
  if (meta !== modifiers.meta) {
    core.setSystemProperty(Keys.KEY_META, modifiers.meta)
  }
}

export function updateKeyState(raw: RawInputEvent) {
  publishModifiers(
    raw,
    core.getSystemProperty<boolean>(Keys.KEY_CTRL),
    core.getSystemProperty<boolean>(Keys.KEY_META)
  )
}

function updatePoint(key: string, x: number, y: number) {
  const prior = core.getSystemProperty<PositionData>(key)

  if (prior?.x === x && prior.y === y) {
    return false
  }

  core.setSystemProperty(key, { x, y })

  return true
}

function finishPress() {
  publishIfChanged(Keys.MOUSE_DOWN, false)
  publishIfChanged(Keys.MOUSE_DRAGGING, false)
}

export function startDrag(raw: RawInputEvent) {
  const { clientX, clientY, button } = workspacePointer(raw)

  raw.onPointerCancel?.(finishPress)
  const position = core.getSystemProperty<PositionData>(Keys.MOUSE_POSITION)
  const moved = position?.x !== clientX || position.y !== clientY
  const ctrl = core.getSystemProperty<boolean>(Keys.KEY_CTRL)
  const meta = core.getSystemProperty<boolean>(Keys.KEY_META)

  if (moved || raw.modifiers.ctrl !== !!ctrl || raw.modifiers.meta !== !!meta) {
    publishIfChanged(Keys.HOVERED_ELEMENT_ID, null)
  }

  core.setSystemProperty(Keys.MOUSE_DRAG_START, { x: clientX, y: clientY })
  if (moved) {
    core.setSystemProperty(Keys.MOUSE_POSITION, { x: clientX, y: clientY })
  }

  updatePoint(Keys.MOUSE_DELTA, 0, 0)
  publishIfChanged(Keys.MOUSE_BUTTON, button)
  publishIfChanged(Keys.MOUSE_DOWN, true)
  publishIfChanged(Keys.MOUSE_DRAGGING, false)
  publishModifiers(raw, ctrl, meta)
}

function updateDragPosition(raw: RawInputEvent) {
  const { clientX, clientY } = workspacePointer(raw)

  if (updatePoint(Keys.MOUSE_POSITION, clientX, clientY)) {
    const origin = core.getSystemProperty<PositionData>(Keys.MOUSE_DRAG_START)

    core.setSystemProperty(Keys.MOUSE_DELTA, {
      x: clientX - (origin?.x ?? clientX),
      y: clientY - (origin?.y ?? clientY)
    })
  }
}

export function updateDrag(raw: RawInputEvent) {
  updateDragPosition(raw)
  publishIfChanged(Keys.MOUSE_DRAGGING, true)
  updateKeyState(raw)
}

export function endDrag(raw: RawInputEvent) {
  updateDragPosition(raw)
  finishPress()
  updateKeyState(raw)
}

export function updatePointer(raw: RawInputEvent) {
  const { clientX, clientY, button } = workspacePointer(raw)

  updatePoint(Keys.MOUSE_POSITION, clientX, clientY)
  updatePoint(Keys.MOUSE_DELTA, 0, 0)
  publishIfChanged(Keys.MOUSE_BUTTON, button)
  finishPress()
  updateKeyState(raw)
}

export function updateWheel(raw: RawInputEvent) {
  const { clientX, clientY, deltaX, deltaY } = workspacePointer(raw)

  updatePoint(Keys.MOUSE_POSITION, clientX, clientY)
  updatePoint(Keys.MOUSE_DELTA, deltaX, deltaY)
  publishIfChanged(Keys.MOUSE_BUTTON, MouseButton.MIDDLE)
  finishPress()
  updateKeyState(raw)
}
