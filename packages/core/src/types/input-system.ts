export interface InputSystemRawAPIs {
  setupInputSystem: (
    watchedElement?: HTMLElement,
    keyboardTarget?: HTMLElement
  ) => void
}

export type InputSystemAPIs = InputSystemRawAPIs
