import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Board } from '@asyra/whiteboard/react'

const host = globalThis.document.querySelector('#board')
const fixture = {
  started: false,
  closed: 0,
  ready: 0,
  errors: [],
  root: undefined
}
let finishRead

fixture.mount = () => {
  const lifetime = new globalThis.AbortController()

  fixture.cancel = () => lifetime.abort(new Error('Host cancelled board'))
  fixture.root = createRoot(host)
  fixture.root.render(
    createElement(Board, {
      options: {
        signal: lifetime.signal,
        storage: {
          read() {
            fixture.started = true

            return new Promise((resolve) => {
              finishRead = resolve
            })
          },

          initialize: async () => undefined,

          append: async () => undefined,

          close: async () => {
            fixture.closed++
          }
        }
      },

      onReady() {
        fixture.ready++
      },

      onError(error) {
        fixture.errors.push(error.message)
      }
    })
  )
}

fixture.finish = () => finishRead({ checkpoint: null, records: [] })
fixture.unmount = () => fixture.root.unmount()
fixture.mount()
globalThis.fixture = fixture
