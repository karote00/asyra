import { GestureSurface } from './gesture-surface.js'
import type { GestureOptions } from './gesture-recognizer.js'
import { bindToolInput } from './tool-input.js'
import { createShortcutRegistry } from './shortcuts.js'
import {
  MouseData,
  MouseButton,
  SpecialEvent,
  InputField,
  ModifierKeys,
  RawInputEvent,
  InputType,
  ModifierKey,
  KeyboardKey,
  arrEqual,
  PointerEventData,
  DefaultPointerEventData,
  measureBrowserDragPhase
} from '@asyra/utils'
import { InputFieldsList } from '@asyra/utils'
import { PointerKey } from '@asyra/utils'
import { CLICK_THRESHOLD, CLEAR_KEY_TIME } from './constants.js'
import { type CustomInput, InputEventCombo } from './event-mappings.js'
import { InputSystemRegistry } from './registry.js'
import { attachInputScope, inputOwner } from './input-scope.js'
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

  private _startPos: MouseData | null

  private pointerInputBlocked: boolean

  private pointerCaptureId: string | null

  private readonly gestures = new GestureSurface(
    this,
    () => this.pointerInputBlocked || !!this._startPos,
    (name, combo, raw) => this.admit(name, combo, raw),
    {
      down: (event, signal) => this.press(event, signal),

      move: (event) => this.move(event),

      up: (event) => this.release(event),

      cancel: () => this.clearPointerState()
    }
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
    this.registry = new InputSystemRegistry(
      (bindings) => this.gestures.register(bindings),
      (enabled) => this.gestures.setPrimary(enabled)
    )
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
      ['blur', this.browserListener(this.cancelKeyboard)],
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
    return [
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
      if (event.type === 'keydown' || event.type === 'keyup') {
        const owner = inputOwner(event)

        if (owner ? owner !== this : this.releaseScope) {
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

      this.checkCombinations(InputType.KEYBOARD)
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

    const key = this.keyMap.mapKey(event.code)

    if (key) {
      this.releaseKey(event, false)

      this.checkCombinations(InputType.KEYBOARD)
    }
  }

  private hasHeldInterest(key: string | undefined): boolean {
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
                  candidate === key || this.heldKeyboardKeys.has(candidate)
              )
          )
      )
  }

  private dispatchHeldKeyboard(
    event: KeyboardEvent | null,
    key: string | undefined,
    phase: 'down' | 'up' | 'cancel'
  ): boolean {
    let accepted = false
    const raw: RawInputEvent = {
      type: InputType.KEYBOARD,
      keys: [...this.heldKeyboardKeys],
      modifiers: {
        shift: event?.shiftKey ?? false,
        ctrl: event?.ctrlKey ?? false,
        alt: event?.altKey ?? false,
        meta: event?.metaKey ?? false
      },
      pointer: DefaultPointerEventData,
      keyboard: {
        phase,
        changedKey: key ?? null,
        target: event?.composedPath?.()[0] ?? event?.target ?? null,
        repeat: event?.repeat ?? false,
        isComposing: event?.isComposing ?? false
      }
    }

    for (const name of this.registry.getEventNames()) {
      for (const combo of this.registry.getCombinations(name) ?? []) {
        if (
          combo.type !== InputType.KEYBOARD ||
          combo.keyboardMode !== 'held'
        ) {
          continue
        }

        if (
          phase !== 'cancel' &&
          !combo.keys.some(
            (candidate) =>
              candidate === key || this.heldKeyboardKeys.has(candidate)
          )
        ) {
          continue
        }

        const snapshot = {
          ...raw,
          keys: [...raw.keys],
          modifiers: { ...raw.modifiers },
          detail: combo.detail
        }

        if (combo.callback?.(snapshot) === false) {
          continue
        }

        accepted = true
        this.triggerAction(name, snapshot)
      }
    }

    return accepted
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

    this.heldKeyboardKeys.clear()
    this.dispatchHeldKeyboard(null, undefined, 'cancel')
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
      this.cancelKeyboard()
    }
  }

  private handleMouseDown = (event: MouseEvent) => {
    if (!this.gestures.tracking) {
      this.press(event)
    }
  }

  private press(event: MouseEvent, signal?: AbortSignal) {
    this.synchronizeModifiers(event)
    if (this.pointerInputBlocked) {
      return
    }

    const button = getMouseButton(event.button)
    const key = this.getMouseEventKey(button, 'Down')

    if (key) {
      this.dragDistance = 0
      this._startPos = {
        clientX: event.clientX,
        clientY: event.clientY
      }
      this.activeKeys.add(key)

      this.checkCombinations(InputType.POINTER, {
        ...DefaultPointerEventData,
        ...this._startPos,
        ...(signal && { signal }),
        clickCount: event.detail,
        button
      })
    }
  }

  private handleMouseUp = (event: MouseEvent) => {
    if (!this.gestures.tracking) {
      this.release(event)
    }
  }

  private release(event: MouseEvent) {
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

      this.checkCombinations(InputType.POINTER, {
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
    if (!this.gestures.tracking) {
      this.move(event)
    }
  }

  private move(event: MouseEvent) {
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
            event.clientX - this._startPos.clientX,
            event.clientY - this._startPos.clientY
          )
        )
      }

      this.activeKeys.add(key)
      try {
        measureBrowserDragPhase('input:pointer-move', () =>
          this.checkCombinations(
            InputType.POINTER,
            {
              ...DefaultPointerEventData,
              clientX: event.clientX,
              clientY: event.clientY,
              button
            },
            undefined,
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

    this.checkCombinations(InputType.POINTER, {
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

  configureGestures(options: GestureOptions = {}): void {
    this.gestures.configure(options)
  }

  /**
   * Submit recognized tokens to this instance without reading browser state.
   * True means a mapping admitted the input, not that async work completed.
   */
  dispatchInput({ type, keys }: CustomInput): boolean {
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

    return this.dispatchCombinations(type, tokens, [])
  }

  private checkCombinations(
    type: InputType,
    pointerData: PointerEventData = DefaultPointerEventData,
    activeModifiers = this.getActiveModifiers(this.activeKeys),
    dragDistance?: number
  ) {
    const currentKeys = Array.from(this.activeKeys).filter((key) => {
      if (this.keyMap.isModifierKeys(key)) {
        return false
      }

      if (type === InputType.KEYBOARD) {
        return !POINTER_KEYS.has(key)
      }

      if (type === InputType.WHEEL) {
        return key === SpecialEvent.WHEEL
      }

      return POINTER_KEYS.has(key) && key !== SpecialEvent.WHEEL
    })

    this.dispatchCombinations(
      type,
      currentKeys,
      activeModifiers,
      pointerData,
      dragDistance
    )
  }

  private dispatchCombinations(
    type: InputType,
    currentKeys: KeyboardKey[],
    activeModifiers: ModifierKey[],
    pointerData?: PointerEventData,
    dragDistance?: number
  ): boolean {
    const allModifiers = this.getAllModifiers(activeModifiers)
    let admitted = false

    for (const eventName of this.registry.getEventNames()) {
      const combos = this.registry.getCombinations(eventName)

      if (!combos) {
        continue
      }

      for (const combo of combos) {
        if (combo.keyboardMode === 'held') {
          continue
        }

        if (
          dragDistance !== undefined &&
          dragDistance < (combo.dragThreshold ?? CLICK_THRESHOLD)
        ) {
          continue
        }

        if (this.isExactMatch(type, currentKeys, combo, activeModifiers)) {
          const raw: RawInputEvent = {
            type,
            keys: pointerData ? currentKeys : [...currentKeys],
            modifiers: pointerData ? allModifiers : { ...allModifiers },
            pointer: pointerData ?? { ...DefaultPointerEventData }
          }

          if (combo.detail) {
            raw.detail = pointerData ? combo.detail : { ...combo.detail }
          }

          if (this.admit(eventName, combo, raw)) {
            admitted = true
          }
        }
      }
    }

    return admitted
  }

  private admit(eventName: string, combo: InputEventCombo, raw: RawInputEvent) {
    if (combo.callback?.(raw) === false) {
      return false
    }

    this.triggerAction(eventName, raw)

    return true
  }

  private isExactMatch(
    type: InputType,
    keys: KeyboardKey[],
    combo: InputEventCombo,
    modifiers: ModifierKey[]
  ): boolean {
    const isKeysMatch = arrEqual(keys, combo.keys)

    if (type !== combo.type || !isKeysMatch) {
      return false
    }

    if (isKeysMatch && (!combo.modifiers || !combo.modifiers.length)) {
      return true
    }

    return combo?.modifiers
      ? combo.modifiers.every((m) => modifiers.includes(m))
      : true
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

  private handleWheel = (event: WheelEvent) => {
    const deltaX = event.deltaX
    const deltaY = event.deltaY

    if (this.keyMap.isSpecialEvent(SpecialEvent.WHEEL)) {
      event.preventDefault()
      const key = SpecialEvent.WHEEL

      this.activeKeys.add(key)

      const wheelData: PointerEventData = {
        deltaX,
        deltaY,
        deltaZ: event.deltaZ,
        clientX: event.clientX,
        clientY: event.clientY,
        button: MouseButton.MIDDLE
      }

      // Trackpad pinch supplies ctrlKey on the wheel event without a keydown.
      // Keep these modifiers local to this event; never latch them into keys.
      const modifiers = new Set<ModifierKey>()

      if (event.ctrlKey) {
        modifiers.add(ModifierKey.CTRL)
      }

      if (event.metaKey) {
        modifiers.add(ModifierKey.META)
      }

      if (event.shiftKey) {
        modifiers.add(ModifierKey.SHIFT)
      }

      if (event.altKey) {
        modifiers.add(ModifierKey.ALT)
      }

      this.checkCombinations(InputType.WHEEL, wheelData, [...modifiers])

      // Remove wheel key immediately as scrolling is continuous
      this.activeKeys.delete(key)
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
    if (
      !this.gestures.tracking &&
      (!('pointerType' in event) || event.pointerType === 'mouse')
    ) {
      this.clearPointerState()
    }
  }

  private clearPointerState() {
    this._startPos = null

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
    this.gestures.configure({})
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
