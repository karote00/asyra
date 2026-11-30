import { createElement, StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { Board } from '@asyra/whiteboard/react'

const fixture = { ready: 0, faults: [], editor: undefined }
const element = createElement(
  StrictMode,
  null,
  createElement(Board, {
    options: { storageKey: 'react-board' },
    style: { height: 640 },

    onReady(editor) {
      fixture.ready++
      fixture.editor = editor
    },

    onError(error) {
      fixture.faults.push(error.message)
    }
  })
)
const host = globalThis.document.querySelector('#board')
const root = host.childNodes.length
  ? hydrateRoot(host, element)
  : createRoot(host)

if (!host.childNodes.length) {
  root.render(element)
}

fixture.unmount = () => root.unmount()
globalThis.fixture = fixture
