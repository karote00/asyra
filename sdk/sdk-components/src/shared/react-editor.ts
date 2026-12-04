'use client'
import {
  createContext,
  createElement,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode
} from 'react'

export interface Lifecycle<Host, Editor> {
  provider: string
  hook: string
  current(host: Host): Editor | null
  listen(host: Host, notify: () => void, release: () => void): () => void
}

export function createEditorStore<Host, Editor>(
  lifecycle: Lifecycle<Host, Editor>
) {
  let active: { host: Host; definition?: symbol } | undefined
  const listeners = new Set<() => void>()

  function notify() {
    for (const listener of listeners) {
      listener()
    }
  }

  return {
    getSnapshot: () => (active ? lifecycle.current(active.host) : null),

    getDefinition: () => active?.definition,

    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },

    bind(host: Host, definition?: symbol) {
      if (active) {
        throw new Error('Mount one board per ' + lifecycle.provider + '.')
      }

      const registration = { host, definition }

      active = registration
      let stop: (() => void) | undefined

      function release() {
        if (active !== registration) {
          return
        }

        active = undefined
        stop?.()
        notify()
      }

      try {
        stop = lifecycle.listen(host, notify, release)
        if (active === registration) {
          notify()
        } else {
          stop()
        }
      } catch (error) {
        release()
        throw error
      }

      return release
    }
  }
}

const empty = () => null

export function createEditorProvider<Host, Editor>(
  lifecycle: Lifecycle<Host, Editor>
) {
  const create = () => createEditorStore(lifecycle)

  const Context = createContext<ReturnType<typeof create> | null>(null)

  function Provider({ children }: { children?: ReactNode }): ReactElement {
    const [scope] = useState(create)

    return createElement(Context.Provider, { value: scope }, children)
  }

  Provider.displayName = lifecycle.provider

  function useEditor(definition?: symbol) {
    const scope = useContext(Context)

    if (!scope) {
      throw new Error(
        'Wrap this component in a ' +
          lifecycle.provider +
          ' to use ' +
          lifecycle.hook +
          '().'
      )
    }

    const editor = useSyncExternalStore(
      scope.subscribe,
      scope.getSnapshot,
      empty
    )

    if (editor && definition && scope.getDefinition() !== definition) {
      throw new Error(
        'Use this hook under a ' +
          lifecycle.provider +
          ' containing its configured Board.'
      )
    }

    return editor
  }

  return { Context, Provider, useEditor }
}
