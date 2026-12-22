import {
  MotionSources,
  motionSample,
  type MotionSource
} from './motion-source.js'
import { WheelSwipe } from './wheel-swipe.js'
import { GestureSurface } from './gesture-surface.js'
import {
  gestureMatches,
  type GestureBindings,
  type GestureQuery
} from './gesture-rules.js'
import {
  gestureOptions,
  type GestureSample,
  type GestureOptions
} from './gesture-recognizer.js'
import { bindToolInput } from './tool-input.js'
import { createShortcutRegistry } from './shortcuts.js'
import {
  GestureKey,
  type CustomInput,
  type InputSource,
  MouseData,
  MouseButton,
  SpecialEvent,
  InputField,
  ModifierKeys,
  RawInputEvent,
  InputType,
  ModifierKey,
  PointerEventData,
  DefaultPointerEventData,
  measureBrowserDragPhase
} from '@asyra/utils'
import { InputFieldsList } from '@asyra/utils'
import { PointerKey } from '@asyra/utils'
import { CLEAR_KEY_TIME } from './constants.js'
import {
  ContactBindings,
  InputSystemRegistry,
  matchingCombinations,
  type InputState
} from './registry.js'
import { attachInputScope, inputOwner, eventModifiers } from './input-scope.js'
import keymap, { KeyMap } from './keymap.js'

type Callback = (raw: RawInputEvent) => void | Promise<void>
type Combinations = Record<string, string[]>

const WHEEL_EVENT_OPTIONS: AddEventListenerOptions = { passive: false }
const NATIVE_TYPES = new Set<string>(Object.values(InputType))
const POINTER_KEYS = new Set<string>(Object.values(PointerKey))

const getMouseButton = (button: number): MouseButton => {
  switch (button) {
    case 0:
      return MouseButton.LEFT
    case 1:
      return MouseButton.MIDDLE
    case 2:
      return MouseButton.RIGHT
    default:
      return MouseButton.NONE
  }
}

const getMouseButtonFromButtonsMask = (buttons: number): MouseButton => {
  if ((buttons & 1) === 1) {
    return MouseButton.LEFT
  }

  if ((buttons & 4) === 4) {
    return MouseButton.MIDDLE
  }

  if ((buttons & 2) === 2) {
    return MouseButton.RIGHT
  }

  return MouseButton.NONE
}

class InputSystem {
  private heldKeyboardKeys = new Set<string>()

  private browserHost: Window | null

  private pointerTarget: Window | HTMLElement | null

  private combinations: Combinations = {}

  private keyMap: KeyMap

  private activeKeys: Set<string>

  private listeners: Map<string, Callback[]>

  private timers: Map<string, ReturnType<typeof setTimeout>>

  private dragDistance = 0

  private pendingPointer?: PointerEvent

  private _startPos: MouseData | null

  private pointerInputBlocked: boolean

  private pointerCaptureId: string | null

  private readonly motionSources = new MotionSources()

  private options = gestureOptions({})

  private gestureBindings: GestureBindings = []

  private readonly contactBindings = new ContactBindings()

  private readonly wheel = new WheelSwipe()

  private wheelClaimed = false

  private hasGesture = (query: GestureQuery, modifiers?: ModifierKeys) =>
    this.gestureBindings.some((binding) =>
      gestureMatches(binding, query, this.options, modifiers)
    )

  private readonly gestures = new GestureSurface(
    this.hasGesture,
    (sample, modifiers) => this.handleGesture(sample, modifiers)
  )

  public registry: InputSystemRegistry

  private releaseScope?: () => void

  private runtimeGeneration = 0

  private browserListeners = new Map<EventListener, EventListener>()

  readonly shortcuts: ReturnType<typeof createShortcutRegistry>

  private readonly ownsShortcuts: boolean

  constructor(shortcuts?: ReturnType<typeof createShortcutRegistry>) {
    this.ownsShortcuts = !shortcuts
    this.shortcuts = shortcuts ?? createShortcutRegistry()
    this.browserHost = null
    this.pointerTarget = null
    this.keyMap = keymap
    this.activeKeys = new Set()
    this.listeners = new Map()
    this.timers = new Map()
    this._startPos = null
    this.pointerInputBlocked = false
    this.pointerCaptureId = null
    this.registry = new InputSystemRegistry((bindings) => {
      const onWheel = (binding: GestureBindings[number]) =>
        gestureMatches(binding, { device: 'wheel' }, this.options)

      const previous = this.gestureBindings.filter(onWheel)
      const next = bindings.filter(onWheel)

      this.gestureBindings = bindings
      this.contactBindings.refresh(bindings, this.options)
      this.gestures.sync()
      if (
        previous.length !== next.length ||
        previous.some(
          ({ name, combo }, index) =>
            next[index].name !== name || next[index].combo !== combo
        )
      ) {
        this.wheel.reset()
      }
    })
    this.shortcuts.attach(this.registry)
  }

  attachBrowserHost(
    host: Window,
    pointerTarget: Window | HTMLElement = host
  ): void {
    if (this.browserHost === host && this.pointerTarget === pointerTarget) {
      return
    }

    this.shortcuts.attach(this.registry)
    this.clearScope()
    if (this.pointerTarget && this.pointerTarget !== pointerTarget) {
      this.removePointerListeners(this.pointerTarget)
      this.pointerTarget = null
    }

    if (this.browserHost && this.browserHost !== host) {
      this.removeKeyboardListeners(this.browserHost)
      this.browserHost = null
    }

    if (!this.browserHost) {
      this.addKeyboardListeners(host)
      this.browserHost = host
    }

    if (!this.pointerTarget) {
      this.addPointerListeners(pointerTarget)
      this.pointerTarget = pointerTarget
    }
  }

  private clearScope() {
    if (!this.releaseScope) {
      return
    }

    this.releaseScope()
    this.releaseScope = undefined
    this.cancelKeyboard()
    this.setPointerCaptureBlock(false)
  }

  detachBrowserHost(): void {
    if (!this.pointerTarget) {
      this.motionSources.disconnectAll()
    }

    this.shortcuts.detach(this.registry)
    this.clearScope()
    if (this.pointerTarget) {
      this.removePointerListeners(this.pointerTarget)
      this.pointerTarget = null
    }

    if (this.browserHost) {
      this.removeKeyboardListeners(this.browserHost)
      this.browserHost = null
    }
  }

  private addKeyboardListeners(host: Window): void {
    this.keyboardBindings().forEach((binding) =>
      host.addEventListener(...binding)
    )
    host.document.addEventListener(
      'visibilitychange',
      this.browserListener(this.hiddenKeyboard)
    )
  }

  private removeKeyboardListeners(
    host: Window,
    attempt = (cleanup: () => void) => cleanup()
  ): void {
    this.keyboardBindings().forEach((binding) =>
      attempt(() => host.removeEventListener(...binding))
    )
    attempt(() =>
      host.document.removeEventListener(
        'visibilitychange',
        this.browserListener(this.hiddenKeyboard)
      )
    )
    attempt(this.cancelKeyboard)
  }

  private addPointerListeners(target: Window | HTMLElement): void {
    this.gestures.attach(target)
    this.pointerBindings().forEach((binding) =>
      target.addEventListener(...binding)
    )
  }

  private removePointerListeners(
    target: Window | HTMLElement,
    attempt = (cleanup: () => void) => cleanup()
  ): void {
    this.motionSources.disconnectAll()
    this.wheel.reset()
    attempt(() => this.gestures.detach())
    this.clearPointerState()
    this.pointerBindings().forEach((binding) =>
      attempt(() => target.removeEventListener(...binding))
    )
  }

  private keyboardBindings(): [string, EventListener, boolean?][] {
    return [
      ['keydown', this.browserListener(this.handleKeyDown as EventListener)],
      ['keyup', this.browserListener(this.releaseKey as EventListener), true],
      ['keyup', this.browserListener(this.handleKeyUp as EventListener)],
      ['blur', this.browserListener(this.blurHost)],
      ['focus', this.browserListener(this.cancelKeyboard)],
      ['focusin', this.browserListener(this.cancelKeyboard)],
      ['compositionstart', this.browserListener(this.cancelKeyboard)]
    ]
  }

  private pointerBindings(): [
    string,
    EventListener,
    AddEventListenerOptions?
  ][] {
    const remember = this.browserListener(this.rememberPointer as EventListener)

    return [
      ['pointerdown', remember],
      ['pointermove', remember],
      ['pointerup', remember],
      [
        'mousedown',
        this.browserListener(this.handleMouseDown as EventListener)
      ],
      ['pointercancel', this.browserListener(this.releasePointer)],
      ['lostpointercapture', this.browserListener(this.releasePointer)],
      ['mouseup', this.browserListener(this.handleMouseUp as EventListener)],
      [
        'mousemove',
        this.browserListener(this.handleMouseMove as EventListener)
      ],
      [
        'dblclick',
        this.browserListener(this.handleDoubleClick as EventListener)
      ],
      [
        'wheel',
        this.browserListener(this.handleWheel as EventListener),
        WHEEL_EVENT_OPTIONS
      ]
    ]
  }

  private browserListener(listener: EventListener): EventListener {
    const existing = this.browserListeners.get(listener)

    if (existing) {
      return existing
    }

    const generation = this.runtimeGeneration

    const guarded: EventListener = (event) => {
      const keyboard = event.type === 'keydown' || event.type === 'keyup'
      const owner = (keyboard || 'clientX' in event) && inputOwner(event)

      if (owner && owner !== this) {
        return
      }

      if (keyboard) {
        if (!owner && this.releaseScope) {
          return
        }

        const target = this.pointerTarget

        // Composed keyboard events reach every window listener, including sibling editors.
        if (!owner && target && 'getRootNode' in target) {
          const root = target.getRootNode()

          if ('host' in root && !event.composedPath().includes(root)) {
            return
          }
        }
      }

      if (generation === this.runtimeGeneration) {
        listener(event)
      }
    }

    this.browserListeners.set(listener, guarded)

    return guarded
  }

  setCombinations(combinations: Combinations) {
    this.combinations = combinations
  }

  on(action: string, callback: Callback): this {
    if (!this.listeners.has(action)) {
      this.listeners.set(action, [])
    }

    this.listeners.get(action)?.push(callback)

    return this
  }

  off(action: string, callback: Callback): boolean {
    const callbacks = this.listeners.get(action)

    if (!callbacks) {
      return false
    }

    const index = callbacks.indexOf(callback)

    if (index < 0) {
      return false
    }

    callbacks.splice(index, 1)
    if (callbacks.length === 0) {
      this.listeners.delete(action)
    }

    return true
  }

  switchWatchedElement(
    watchedElement: HTMLElement,
    interactionOwner?: symbol,
    keyboardTarget?: HTMLElement
  ): void {
    const host = watchedElement.ownerDocument.defaultView

    if (!host) {
      throw new Error(
        '[InputSystem] Watched element must belong to a document with a Window'
      )
    }

    this.clearScope()
    this.attachBrowserHost(host, watchedElement)
    if (interactionOwner || keyboardTarget) {
      this.releaseScope = attachInputScope(
        this,
        keyboardTarget ?? watchedElement,
        interactionOwner
      )
    }
  }

  private startTimer(key: string) {
    if (this.timers.has(key)) {
      const currentTimer = this.timers.get(key)

      if (currentTimer) {
        clearTimeout(currentTimer)
      }
    }

    const generation = this.runtimeGeneration
    const timer = setTimeout(() => {
      if (generation !== this.runtimeGeneration) {
        return
      }

      this.activeKeys.delete(key)
      this.timers.delete(key)
    }, CLEAR_KEY_TIME)

    this.timers.set(key, timer)
  }

  private clearTimer(key: string) {
    if (this.timers.has(key)) {
      const currentTimer = this.timers.get(key)

      if (currentTimer) {
        clearTimeout(currentTimer)
      }

      this.timers.delete(key)
    }
  }

  private _isInputActive(event: KeyboardEvent) {
    const origin = (event.composedPath?.()[0] ?? event.target) as HTMLElement

    return (
      InputFieldsList.includes(origin?.tagName?.toLowerCase() as InputField) ||
      origin?.isContentEditable
    )
  }

  private _hasTriggerBrowserShortcut(event: KeyboardEvent) {
    const hasMeta = this.activeKeys.has('Meta')
    const key = this.keyMap.mapKey(event.code)
    const hasNumber = !isNaN(Number(key))

    return hasMeta && hasNumber
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (!this.shortcuts.accepts(event)) {
      return
    }

    this.synchronizeModifiers(event)
    const key = this.keyMap.mapKey(event.code)
    const interested = this.hasHeldInterest(key)

    if (event.isComposing) {
      this.cancelKeyboard()
    } else {
      if (key && !this.keyMap.isModifierKeys(key)) {
        this.heldKeyboardKeys.add(key)
      }

      if (this.dispatchHeldKeyboard(event, key, 'down')) {
        event.preventDefault()
      }
    }

    if (
      !interested &&
      (!this._isInputActive(event) || this._hasTriggerBrowserShortcut(event))
    ) {
      event.preventDefault()
    }

    if (key) {
      this.activeKeys.add(key)
      if (!this.keyMap.isModifierKeys(key)) {
        this.startTimer(key)
      }

      this.checkCombinations(InputType.KEYBOARD, { kind: 'keyboard', event })
    }
  }

  // Release bookkeeping must survive editors stopping event propagation.
  // Capture publishes opted-in held releases only; ordinary chord dispatch stays in bubble phase.
  private releaseKey = (event: KeyboardEvent, notifyHeld = true) => {
    this.synchronizeModifiers(event)
    const key = this.keyMap.mapKey(event.code)

    if (key) {
      if (!this.keyMap.isModifierKeys(key)) {
        this.activeKeys.delete(key)
      }

      this.clearTimer(key)
      if (notifyHeld && !this.shortcuts.released(event.code)) {
        this.heldKeyboardKeys.delete(key)
        this.dispatchHeldKeyboard(event, key, 'up')
      }
    }
  }

  private handleKeyUp = (event: KeyboardEvent) => {
    if (!this.shortcuts.accepts(event)) {
      return
    }

    if (
      !this.hasHeldInterest(this.keyMap.mapKey(event.code)) &&
      (!this._isInputActive(event) || this._hasTriggerBrowserShortcut(event))
    ) {
      event.preventDefault()
    }

    // Releasing an unrelated key must not replay the remaining chord.
    this.releaseKey(event, false)
  }

  private hasHeldInterest(key: string | undefined): boolean {
    const modifier = key && this.keyMap.isModifierKeys(key)

    return this.registry
      .getEventNames()
      .some((name) =>
        this.registry
          .getCombinations(name)
          ?.some(
            (combo) =>
              combo.type === InputType.KEYBOARD &&
              combo.keyboardMode === 'held' &&
              combo.keys.some(
                (candidate) =>
                  candidate === key ||
                  (modifier && this.heldKeyboardKeys.has(candidate))
              )
          )
      )
  }

  private dispatchHeldKeyboard(
    event: KeyboardEvent | null,
    key: string | undefined,
    phase: 'down' | 'up' | 'cancel',
    held = this.heldKeyboardKeys
  ): boolean {
    return this.dispatchCombinations(
      {
        type: InputType.KEYBOARD,
        keys: [...held],
        modifiers: eventModifiers(event),
        pointer: DefaultPointerEventData,
        keyboard: {
          phase,
          changedKey: key ?? null,
          target: event?.composedPath?.()[0] ?? event?.target ?? null,
          repeat: event?.repeat ?? false,
          isComposing: event?.isComposing ?? false
        }
      },
      event ? { kind: 'keyboard', event } : undefined
    )
  }

  private blurHost = () => {
    this.wheel.reset()
    this.gestures.cancel()
    this.cancelKeyboard()
  }

  private cancelKeyboard = () => {
    for (const key of this.activeKeys) {
      if (!POINTER_KEYS.has(key)) {
        this.activeKeys.delete(key)
        this.clearTimer(key)
      }
    }

    if (!this.heldKeyboardKeys.size) {
      return
    }

    const previous = this.heldKeyboardKeys

    this.heldKeyboardKeys = new Set()
    this.dispatchHeldKeyboard(null, undefined, 'cancel', previous)
  }

  private synchronizeModifiers(event: KeyboardEvent | MouseEvent) {
    // Browsers can swallow the remaining keyups of an OS Command shortcut.
    if (this.activeKeys.has('Meta') && !event.metaKey) {
      this.cancelKeyboard()
    }

    for (const [key, down] of [
      ['Shift', event.shiftKey],
      ['Ctrl', event.ctrlKey],
      ['Alt', event.altKey],
      ['Meta', event.metaKey]
    ] as const) {
      if (down) {
        this.activeKeys.add(key)
      } else {
        this.activeKeys.delete(key)
      }
    }
  }

  private hiddenKeyboard = () => {
    if (this.browserHost?.document.hidden) {
      this.blurHost()
    }
  }

  // Only the compatibility mouse event dispatches a mouse binding. Pair one
  // native sample to recover subpixels without firing a second action.
  private rememberPointer = (event: PointerEvent) => {
    if (!this.pointerInputBlocked && this.gestureBindings.length) {
      this.gestures.route(event, this.options)
    }

    this.pendingPointer =
      event.pointerType === 'mouse' &&
      !this.pointerInputBlocked &&
      !this.gestures.trackingMouse
        ? event
        : undefined
  }

  private mouseSource(
    mouse: MouseEvent
  ): Extract<InputSource, { kind: 'pointer' | 'mouse' }> {
    const pointer = this.pendingPointer

    this.pendingPointer = undefined
    if (
      pointer &&
      pointer.type === mouse.type.replace('mouse', 'pointer') &&
      pointer.target === mouse.target &&
      pointer.isTrusted === mouse.isTrusted &&
      pointer.buttons === mouse.buttons &&
      (mouse.type === 'mousemove' || pointer.button === mouse.button) &&
      Math.abs(mouse.timeStamp - pointer.timeStamp) <= 50 &&
      Math.floor(pointer.clientX) === Math.floor(mouse.clientX) &&
      Math.floor(pointer.clientY) === Math.floor(mouse.clientY)
    ) {
      return { kind: 'pointer', event: pointer, mouseEvent: mouse }
    }

    return { kind: 'mouse', event: mouse }
  }

  private handleMouseDown = (event: MouseEvent) => {
    const source = this.mouseSource(event)

    if (this.gestures.trackingMouse) {
      return
    }

    this.synchronizeModifiers(event)
    if (this.pointerInputBlocked) {
      return
    }

    const button = getMouseButton(event.button)
    const key = this.getMouseEventKey(button, 'Down')

    if (key) {
      this.dragDistance = 0
      this._startPos = {
        clientX: source.event.clientX,
        clientY: source.event.clientY
      }
      this.activeKeys.add(key)

      this.checkCombinations(InputType.POINTER, source, {
        ...DefaultPointerEventData,
        clientX: event.clientX,
        clientY: event.clientY,
        clickCount: event.detail,
        button
      })
    }
  }

  private handleMouseUp = (event: MouseEvent) => {
    const source = this.mouseSource(event)

    if (this.gestures.trackingMouse) {
      return
    }

    this.synchronizeModifiers(event)
    if (this.pointerInputBlocked) {
      return
    }

    const button = getMouseButton(event.button)
    const key = this.getMouseEventKey(button, 'Up')

    if (key) {
      this.activeKeys.add(key)
      this.activeKeys.delete(key.replace('Up', 'Down'))
      this._startPos = null

      this.checkCombinations(InputType.POINTER, source, {
        ...DefaultPointerEventData,
        clientX: event.clientX,
        clientY: event.clientY,
        clickCount: event.detail,
        button
      })

      // No need to keep mouse up key after trigger action
      this.activeKeys.delete(key)
    }
  }

  private handleMouseMove = (event: MouseEvent) => {
    const source = this.mouseSource(event)

    if (this.gestures.trackingMouse) {
      return
    }

    this.synchronizeModifiers(event)
    if (this.pointerInputBlocked) {
      return
    }

    const buttonFromMask = getMouseButtonFromButtonsMask(event.buttons)
    const button =
      buttonFromMask !== MouseButton.NONE
        ? buttonFromMask
        : getMouseButton(event.button)
    const key = this.getMouseEventKey(button, 'Move')

    if (key) {
      // A threshold belongs to the press, even when the pointer returns
      // to the origin. Different combinations can admit at different distances.
      if (this._startPos) {
        this.dragDistance = Math.max(
          this.dragDistance,
          Math.hypot(
            source.event.clientX - this._startPos.clientX,
            source.event.clientY - this._startPos.clientY
          )
        )
      }

      this.activeKeys.add(key)
      try {
        measureBrowserDragPhase('input:pointer-move', () =>
          this.checkCombinations(
            InputType.POINTER,
            source,
            {
              ...DefaultPointerEventData,
              clientX: event.clientX,
              clientY: event.clientY,
              button
            },
            this._startPos ? this.dragDistance : undefined
          )
        )
      } finally {
        this.activeKeys.delete(key)
      }
    }
  }

  private handleDoubleClick = (event: MouseEvent) => {
    this.synchronizeModifiers(event)
    if (this.pointerInputBlocked) {
      return
    }

    const button = getMouseButton(event.button)

    this.activeKeys.add(PointerKey.MOUSE_DOUBLE_CLICK)

    this.checkCombinations(InputType.POINTER, this.mouseSource(event), {
      ...DefaultPointerEventData,
      clientX: event.clientX,
      clientY: event.clientY,
      clickCount: event.detail,
      button
    })

    this.activeKeys.delete(PointerKey.MOUSE_DOUBLE_CLICK)
  }

  private getMouseEventKey(
    button: MouseButton,
    state: string
  ): string | undefined {
    if (button === MouseButton.NONE) {
      return
    }

    return `${button}Mouse${state}`
  }

  /** Connect completed surface motions to the current gesture bindings. */
  connectMotionSource(source: MotionSource): () => void {
    return this.motionSources.connect(source, (motion) => {
      if (this.pointerInputBlocked || this.browserHost?.document.hidden) {
        return false
      }

      const sample = motionSample(motion, this.options)

      return sample ? this.handleGesture(sample) : false
    })
  }

  configureGestures(options: GestureOptions = {}): void {
    const previous = this.options

    this.options = gestureOptions(options)
    if (
      previous.wheelSwipe !== this.options.wheelSwipe ||
      previous.swipeDistance !== this.options.swipeDistance ||
      previous.wheelIdleMs !== this.options.wheelIdleMs
    ) {
      this.wheel.reset()
    }
  }

  /**
   * Submit recognized tokens to this instance without reading browser state.
   * True means a mapping admitted the input, not that async work completed.
   */
  dispatchInput(input: CustomInput): boolean {
    const { type, keys } = input

    if (
      typeof type !== 'string' ||
      !type.trim() ||
      NATIVE_TYPES.has(type) ||
      !Array.isArray(keys) ||
      !keys.length
    ) {
      return false
    }

    const tokens = [...keys]

    if (tokens.some((key) => typeof key !== 'string' || !key.trim())) {
      return false
    }

    return this.dispatchCombinations(
      {
        type,
        keys: tokens,
        modifiers: eventModifiers(),
        pointer: DefaultPointerEventData
      },
      { kind: 'custom', input }
    )
  }

  private checkCombinations(
    type: InputType,
    source: InputSource,
    pointerData: PointerEventData = DefaultPointerEventData,
    dragDistance?: number
  ) {
    const currentKeys = Array.from(this.activeKeys).filter((key) => {
      if (this.keyMap.isModifierKeys(key)) {
        return false
      }

      if (type === InputType.KEYBOARD) {
        return !POINTER_KEYS.has(key)
      }

      return POINTER_KEYS.has(key) && key !== SpecialEvent.WHEEL
    })

    this.dispatchCombinations(
      {
        type,
        keys: currentKeys,
        modifiers: this.getAllModifiers(
          this.getActiveModifiers(this.activeKeys)
        ),
        pointer: pointerData
      },
      source,
      dragDistance
    )
  }

  private handleGesture(sample: GestureSample, press?: ModifierKeys) {
    const { gesture, event, source, signal } = sample

    return this.dispatchCombinations(
      {
        type: InputType.GESTURE,
        keys: sample.keys,
        gesture,
        modifiers: eventModifiers(event),
        pointer: {
          clientX: sample.x,
          clientY: sample.y,
          deltaX: sample.dx,
          deltaY: sample.dy,
          deltaZ: 0,
          button: gesture.contacts ? MouseButton.LEFT : MouseButton.NONE,
          ...(signal && { signal })
        }
      },
      source,
      undefined,
      press
    )
  }

  private dispatchCombinations(
    input: InputState,
    source?: InputSource,
    dragDistance?: number,
    press?: ModifierKeys
  ) {
    let admitted = false

    const matches = matchingCombinations(this.registry, input, {
      bindings: this.gestureBindings,
      options: this.options,
      dragDistance,
      press,
      changedKey:
        input.keyboard?.changedKey ??
        (source?.kind === 'keyboard'
          ? this.keyMap.mapKey(source.event.code)
          : undefined)
    })

    let exclusive: Set<string> | undefined

    for (const { name, combo } of matches) {
      if (exclusive?.has(combo.keys[0])) {
        continue
      }

      const raw: RawInputEvent = {
        type: input.type,
        keys:
          input.keyboard?.phase === 'cancel'
            ? []
            : [...(input.gesture ? combo.keys : input.keys)],
        modifiers: { ...input.modifiers },
        pointer: { ...input.pointer }
      }

      if (input.keyboard) {
        raw.keyboard = { ...input.keyboard }
      }

      if (input.gesture) {
        const key = combo.keys[0] as GestureKey

        raw.gesture = { ...input.gesture, key }
        if (input.pointer.signal && input.gesture.phase !== 'trigger') {
          raw.pointer.signal = this.contactBindings.signal(
            input.pointer.signal,
            raw.gesture,
            press ?? input.modifiers
          )
        }
      }

      if (combo.detail) {
        raw.detail = { ...combo.detail }
      }

      if (source) {
        Object.defineProperty(raw, 'source', { value: Object.freeze(source) })
      }

      if (combo.callback?.(raw) === false) {
        continue
      }

      this.triggerAction(name, raw)
      admitted = true
      if (combo.gesture?.exclusive) {
        exclusive ??= new Set()
        exclusive.add(combo.keys[0])
      }
    }

    if (input.pointer.signal && input.gesture?.phase === 'end') {
      this.contactBindings.release(input.pointer.signal)
    }

    return admitted
  }

  private triggerAction(event: string, raw: RawInputEvent) {
    const callbacks = this.listeners.get(event)

    if (callbacks) {
      callbacks.forEach((cb) => {
        const result = measureBrowserDragPhase(`input:trigger:${event}`, () =>
          cb(raw)
        )

        // If callback returns a promise, catch any errors
        if (result instanceof Promise) {
          result.catch((error) => {
            console.error('Error in async input system callback:', error)
          })
        }
      })
    }
  }

  private checkWheelSwipe(event: WheelEvent, modifiers: ModifierKeys) {
    if (
      !this.gestures.acceptsWheel(event) ||
      !this.hasGesture({ device: 'wheel' })
    ) {
      this.wheel.reset()

      return false
    }

    const sample = this.wheel.consume(event, modifiers, this.options)

    if (!sample) {
      return false
    }

    if (sample === 'tail') {
      return this.wheelClaimed
    }

    // Reserve partial motion only in a direction the surface handles.
    if (typeof sample === 'string') {
      return this.hasGesture(
        { device: 'wheel', key: GestureKey.SWIPE, direction: sample },
        modifiers
      )
    }

    if (!this.hasGesture(sample.gesture, modifiers)) {
      this.wheel.reset()

      return false
    }

    this.wheelClaimed = this.handleGesture(sample, modifiers)

    return this.wheelClaimed
  }

  private handleWheel = (event: WheelEvent) => {
    if (
      event.defaultPrevented ||
      !this.keyMap.isSpecialEvent(SpecialEvent.WHEEL)
    ) {
      this.wheel.reset()

      return
    }

    const capture = this.options.wheelDefault === 'capture'

    if (capture) {
      event.preventDefault()
    }

    const modifiers = eventModifiers(event)
    const handled =
      (!this.pointerInputBlocked && this.checkWheelSwipe(event, modifiers)) ||
      this.dispatchCombinations(
        {
          type: InputType.WHEEL,
          keys: [SpecialEvent.WHEEL],
          modifiers,
          pointer: {
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaZ: event.deltaZ,
            clientX: event.clientX,
            clientY: event.clientY,
            button: MouseButton.MIDDLE
          }
        },
        { kind: 'wheel', event }
      )

    if (handled && !capture) {
      event.preventDefault()
    }
  }

  getActiveModifiers(keys: Set<string>): ModifierKey[] {
    const modifiers: ModifierKey[] = []

    keys.forEach((key) => {
      if (this.keyMap.isModifierKeys(key)) {
        modifiers.push(key.toLocaleLowerCase() as ModifierKey)
      }
    })

    return modifiers
  }

  setPointerCaptureBlock(active: boolean, captureId?: string | null) {
    if (active) {
      this.wheel.reset()
      this.gestures.cancel()
      this.pointerInputBlocked = true
      this.pointerCaptureId = captureId ?? null
      this.clearPointerState()

      return
    }

    if (
      this.pointerCaptureId &&
      captureId &&
      this.pointerCaptureId !== captureId
    ) {
      return
    }

    this.pointerInputBlocked = false
    this.pointerCaptureId = null
    this.clearPointerState()
  }

  private releasePointer = (event: Event) => {
    if ('pointerId' in event) {
      this.gestures.route(event as PointerEvent, this.options)
    }

    if (!('pointerType' in event) || event.pointerType === 'mouse') {
      this.clearPointerState()
    }
  }

  private clearPointerState() {
    this._startPos = null
    this.pendingPointer = undefined

    for (const key of Array.from(this.activeKeys)) {
      if (this.isPointerKey(key)) {
        this.activeKeys.delete(key)
        this.clearTimer(key)
      }
    }
  }

  private isPointerKey(key: string) {
    if (key === PointerKey.WHEEL) {
      return true
    }

    return key.toLowerCase().includes('mouse')
  }

  getAllModifiers(modifiers: ModifierKey[]): ModifierKeys {
    const allModifiers: ModifierKeys = {
      meta: false,
      ctrl: false,
      alt: false,
      shift: false
    }

    modifiers.forEach((m) => {
      allModifiers[m] = true
    })

    return allModifiers
  }

  private clearTransientState(): void {
    this.wheel.reset()
    this.gestures.cancel()
    this.listeners.clear()
    if (this.ownsShortcuts) {
      this.shortcuts.api.clearShortcuts()
    }

    this.timers.forEach((timer) => clearTimeout(timer))
    this.timers.clear()
    this.activeKeys.clear()
    this.heldKeyboardKeys.clear()
    this.combinations = {}
    this.pendingPointer = undefined
    this._startPos = null
    this.pointerInputBlocked = false
    this.pointerCaptureId = null
  }

  dispose() {
    this.detachBrowserHost()
    this.clearTransientState()
  }

  reset() {
    this.clearTransientState()
  }

  resetRuntime(): void {
    this.runtimeGeneration += 1
    if (!this.pointerTarget) {
      this.motionSources.disconnectAll()
    }

    const failures: unknown[] = []

    const attempt = (cleanup: () => void): void => {
      try {
        cleanup()
      } catch (error) {
        failures.push(error)
      }
    }

    attempt(() => this.clearScope())
    if (this.pointerTarget) {
      this.removePointerListeners(this.pointerTarget, attempt)
    }

    if (this.browserHost) {
      this.removeKeyboardListeners(this.browserHost, attempt)
    }

    this.pointerTarget = null
    this.browserHost = null
    this.browserListeners.clear()
    this.clearTransientState()
    this.registry.clear()
    this.options = gestureOptions({})
    this.shortcuts.detach(this.registry)

    if (failures.length > 0) {
      throw failures[0]
    }
  }
}

export { InputSystem }

type InputMeta = ImportMeta & {
  connectShortcuts?: (
    create: typeof createShortcutRegistry,
    toolInput: typeof bindToolInput
  ) => ReturnType<typeof createShortcutRegistry>
}
const connect = (import.meta as InputMeta).connectShortcuts
const inputSystem = new InputSystem(
  connect?.(createShortcutRegistry, bindToolInput)
)

export default inputSystem
