import { createBoard } from '@asyra/whiteboard'

function showError(error) {
  const alert = globalThis.document.querySelector('#error')

  alert.hidden = false
  alert.textContent = error.message
}

export const editor = await createBoard(
  globalThis.document.querySelector('#board'),
  {
    storageKey: 'first-whiteboard',
    onError: showError
  }
).catch((error) => {
  showError(error)
  throw error
})

globalThis.window.addEventListener(
  'pagehide',
  () => {
    void editor.destroy().catch(showError)
  },
  { once: true }
)
