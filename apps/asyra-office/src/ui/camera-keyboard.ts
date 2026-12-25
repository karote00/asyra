import core from '@asyra/core'
import { keyMap } from '@asyra/input-system'
import { InputType } from '@asyra/utils'

const CAMERA_INPUT_EVENT = 'camera.held-movement'

/** Retain held input and integrate velocity only while the camera is moving. */
export function bindCameraKeyboard(
  target: Window,
  move: (right: number, forward: number, fast: boolean) => void,
  owner: Pick<typeof core, 'registerInputKeyCombinations'>
) {
  const movementKeys = [
    keyMap.keys.KeyW,
    keyMap.keys.KeyS,
    keyMap.keys.KeyA,
    keyMap.keys.KeyD,
    keyMap.keys.ArrowUp,
    keyMap.keys.ArrowDown,
    keyMap.keys.ArrowLeft,
    keyMap.keys.ArrowRight
  ]
  let frame: number | undefined
  let previous = 0,
    rightVelocity = 0,
    forwardVelocity = 0,
    desiredRight = 0,
    desiredForward = 0

  const isEditing = (element: EventTarget | null) =>
    element instanceof Element &&
    !!element.closest(
      'dialog[open], input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="tab"]'
    )

  const stop = () => {
    if (frame !== undefined) {
      target.cancelAnimationFrame(frame)
    }

    frame = undefined
    desiredRight = desiredForward = 0
    rightVelocity = forwardVelocity = 0
  }

  const tick = (now: number) => {
    frame = undefined
    if (isEditing(target.document.activeElement)) {
      stop()

      return
    }

    const dt = Math.max(0, (now - previous) / 1000)
    const travelLimit = dt > 0 ? Math.min(1, 0.05 / dt) : 0

    previous = now
    const moving = desiredRight !== 0 || desiredForward !== 0
    const tau = moving ? 0.09 : 0.06
    const decay = Math.exp(-dt / tau)
    // Exact integral of exponential velocity smoothing, independent of frame rate.
    const dx =
      desiredRight * dt + (rightVelocity - desiredRight) * tau * (1 - decay)
    const dz =
      desiredForward * dt +
      (forwardVelocity - desiredForward) * tau * (1 - decay)

    rightVelocity = desiredRight + (rightVelocity - desiredRight) * decay
    forwardVelocity =
      desiredForward + (forwardVelocity - desiredForward) * decay
    // Controller units are zoom-relative ground displacement; 12 units per second.
    if (dx || dz) {
      move(dx * 12 * travelLimit, dz * 12 * travelLimit, false)
    }

    if (moving || Math.hypot(rightVelocity, forwardVelocity) > 0.001) {
      frame = target.requestAnimationFrame(tick)
    } else {
      rightVelocity = forwardVelocity = 0
    }
  }

  const start = () => {
    if (frame !== undefined) {
      return
    }

    previous = target.performance.now()
    frame = target.requestAnimationFrame(tick)
  }

  const unregister = owner.registerInputKeyCombinations({
    [CAMERA_INPUT_EVENT]: [
      {
        type: InputType.KEYBOARD,
        keys: movementKeys,
        keyboardMode: 'held',

        callback: (raw) => {
          if (
            raw.keyboard?.phase === 'cancel' ||
            raw.keyboard?.isComposing ||
            raw.modifiers.ctrl ||
            raw.modifiers.meta ||
            raw.modifiers.alt ||
            isEditing(raw.keyboard?.target ?? null) ||
            isEditing(target.document.activeElement) ||
            target.document.hidden
          ) {
            stop()

            return false
          }

          // InputSystem owns held keys. Resolve aliases only when its snapshot changes.
          const down = (a: string, b: string) =>
            Number(raw.keys.includes(a) || raw.keys.includes(b))

          const keys = keyMap.keys
          const right =
            down(keys.KeyD, keys.ArrowRight) - down(keys.KeyA, keys.ArrowLeft)
          const forward =
            down(keys.KeyW, keys.ArrowUp) - down(keys.KeyS, keys.ArrowDown)
          const speed =
            (raw.modifiers.shift ? 3 : 1) /
            Math.max(1, Math.hypot(right, forward))

          desiredRight = right * speed
          desiredForward = forward * speed
          if (right || forward || rightVelocity || forwardVelocity) {
            start()
          } else {
            stop()
          }
        }
      }
    ]
  })

  return () => {
    unregister()
    stop()
  }
}
