import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { createDesignBoard } from '@asyra/design/react'

export const { Board } = createDesignBoard({
  storageKey: 'hydrated',
  hideUI: true
})

if (globalThis.document) {
  globalThis.hydrationErrors = []
  hydrateRoot(
    globalThis.document.querySelector('main'),
    createElement(Board, {
      onMount(editor) {
        globalThis.editor = editor
      }
    }),
    {
      onRecoverableError(error) {
        globalThis.hydrationErrors.push(error.message)
      }
    }
  )
}
