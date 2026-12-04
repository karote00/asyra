'use client'
import {
  Fragment,
  createElement,
  useEffect,
  useState,
  type ReactNode
} from 'react'
import { createEditorProvider, type Lifecycle } from './react-editor.js'
import { composition } from './react-composition.js'
import type { CustomEditor } from './customization.js'

/** Each adapter owns its context. Each mounted workspace owns its editor. */
export function createReactAdapter<
  H,
  E extends CustomEditor<E> & { getSelection(): readonly string[] },
  S extends object,
  P extends E = E
>(
  lifecycle: Lifecycle<H, P>,
  observe: (editor: E, notify: () => void) => () => void,
  lifetime?: (editor: E) => AbortSignal
) {
  const provider = createEditorProvider(lifecycle)
  const controls = composition<E, S>(observe, provider.useEditor)

  function useWorkspace<T>(
    children: ReactNode,
    initialize: (nodes: ReturnType<typeof controls.schemas>) => T
  ) {
    const [settings] = useState(() => initialize(controls.schemas(children)))
    const [editor, ready] = useState<E | null>(null)

    useEffect(() => {
      if (!editor || !lifetime) {
        return
      }

      const signal = lifetime(editor)

      const release = () =>
        ready((current) => (current === editor ? null : current))

      if (signal.aborted) {
        return release()
      }

      signal.addEventListener('abort', release, { once: true })

      return () => signal.removeEventListener('abort', release)
    }, [editor])

    function render(board: ReactNode) {
      return createElement(
        Fragment,
        null,
        board,
        editor && createElement(controls.Scope, { editor }, children)
      )
    }

    return { settings, ready, render }
  }

  return { provider, ...controls, useWorkspace }
}
