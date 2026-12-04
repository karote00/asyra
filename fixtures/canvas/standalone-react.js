import { createElement, StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { AsyraCanvas } from '@asyra/sdk-components/react'
import {
  defineNode,
  defineAction,
  defineTool,
  defineExtension
} from '@asyra/sdk-components'

const root = createRoot(
  globalThis.document.body.appendChild(
    globalThis.document.createElement('main')
  )
)
const events = []
let finish

const setup = async (canvas) => {
  events.push(canvas.id)
  await new Promise((resolve) => {
    finish = resolve
  })

  return {
    tools: defineNode({ id: 'ready' }),

    destroy() {
      events.push('destroy')
    }
  }
}

function Commit({ active }) {
  useEffect(() => {
    globalThis.fixture.committed = active
  }, [active])

  return null
}

function render(active) {
  root.render(
    createElement(
      StrictMode,
      null,
      createElement(AsyraCanvas, {
        id: 'canvas',
        setup: active,

        onReady: (tools) => events.push(tools.id),

        onMountError: (error) => events.push(error.message)
      }),
      createElement(Commit, { active: active !== setup })
    )
  )
}

globalThis.fixture = {
  events,

  finish: () => finish(),

  unmount: () => root.unmount(),

  replace: () =>
    render(() => ({
      tools: { id: 'next' },

      destroy() {
        events.push('closed')
      }
    }))
}
if (
  [defineAction, defineTool, defineExtension].every(
    (value) => typeof value === 'function'
  )
) {
  render(setup)
}
