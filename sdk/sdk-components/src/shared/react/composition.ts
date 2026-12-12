'use client'
import {
  Children,
  Fragment,
  createContext,
  createElement,
  isValidElement,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import type { CustomEditor } from '../types/customization.js'
import type { Fields, NodeViewContext } from '../types/node-views.js'
import { controls } from './controls.js'

type Value<T> = T extends string ? string : T extends number ? number : boolean
type Values<F> = { [K in keyof F]: Value<F[K]> }
export type NodeProps<F extends Fields = Fields> = Omit<
  NodeViewContext,
  'fields' | 'update'
> & {
  fields: Readonly<Values<F>>
  update(fields: Partial<Values<F>>): void
}
type Declaration<S, F extends Fields> = S & {
  id: string
  name?: string
  fields?: F
  component?: ComponentType<NodeProps<NoInfer<F>>>
}

function targets() {
  // The native view layer can retire and replace a host in one draw.
  // Reuse the portal target by node ID for that draw so Hooks keep their state.
  const hosts = new Map<string, [HTMLElement, NodeViewContext]>()
  const retiring = new Set<string>()
  const listeners = new Set<() => void>()
  let snapshot: [HTMLElement, NodeViewContext][] = []
  let pending = false

  function changed() {
    if (pending) {
      return
    }

    pending = true
    queueMicrotask(() => {
      pending = false
      for (const id of retiring) {
        hosts.delete(id)
      }

      retiring.clear()
      snapshot = Array.from(hosts.values())
      listeners.forEach((listener) => listener())
    })
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },

    read: () => snapshot,

    render(host: HTMLElement, context: NodeViewContext) {
      const target =
        hosts.get(context.id)?.[0] ?? host.ownerDocument.createElement('div')

      target.style.display = 'contents'
      target.style.pointerEvents = 'auto'
      host.append(target)
      retiring.delete(context.id)
      hosts.set(context.id, [target, context])
      changed()

      return () => {
        retiring.add(context.id)
        changed()
      }
    }
  }
}

export function composition<
  E extends CustomEditor<E> & { getSelection(): readonly string[] },
  S extends object
>(
  observe: (editor: E, listener: () => void) => () => void,
  useProvidedEditor: () => E | null
) {
  function selection(editor: E) {
    const listeners = new Set<() => void>()
    let release: (() => void) | undefined
    let snapshot: readonly string[] | undefined

    function refresh() {
      const next = editor.getSelection()

      if (
        snapshot &&
        next.length === snapshot.length &&
        next.every((id, i) => snapshot?.[i] === id)
      ) {
        return
      }

      snapshot = Object.freeze([...next])
      listeners.forEach((listener) => listener())
    }

    return {
      subscribe(listener: () => void) {
        if (!listeners.size) {
          release = observe(editor, refresh)
          refresh()
        }

        listeners.add(listener)

        return () => {
          listeners.delete(listener)
          if (!listeners.size) {
            release?.()
            release = undefined
            snapshot = undefined
          }
        }
      },

      read: () => (snapshot ??= Object.freeze([...editor.getSelection()]))
    }
  }

  const Context = createContext<{
    editor: E
    selection: ReturnType<typeof selection>
  } | null>(null)

  function Scope({ editor, children }: { editor: E; children?: ReactNode }) {
    const value = useMemo(
      () => ({ editor, selection: selection(editor) }),
      [editor]
    )

    return createElement(Context.Provider, { value }, children)
  }

  // Sibling controls may precede the host. Only enter the existing provider
  // hook outside a workspace so nested editors keep their nearest scope.
  function Sibling({ children }: { children?: ReactNode }) {
    const editor = useProvidedEditor()

    return editor ? createElement(Scope, { editor }, children) : null
  }

  function Boundary({ children }: { children?: ReactNode }) {
    return useContext(Context)
      ? children
      : createElement(Sibling, null, children)
  }

  function useWorkspace() {
    const scope = useContext(Context)

    if (!scope) {
      throw new Error('Mount this component inside its React workspace')
    }

    return scope
  }

  function useEditor() {
    return useWorkspace().editor
  }

  function useSelection(): readonly string[] {
    const store = useWorkspace().selection

    return useSyncExternalStore(store.subscribe, store.read)
  }

  function Node<F extends Fields = Fields>({
    id,
    component
  }: Declaration<S, F>) {
    const editor = useEditor()
    const key = useId()
    const [views] = useState(targets)
    const visible = !!component

    useLayoutEffect(() => {
      if (!visible) {
        return
      }

      return editor.installExtension({
        id: 'react-view-' + key,
        views: [{ type: id, render: views.render }]
      })
    }, [editor, id, visible, key, views])
    const entries = useSyncExternalStore(views.subscribe, views.read)

    if (!component) {
      return null
    }

    return entries.map(([host, context]) =>
      createPortal(
        createElement(component, context as NodeProps<F>),
        host,
        context.id
      )
    )
  }

  function schemas(children: ReactNode) {
    const result: (S & { id: string; name: string; fields: Fields })[] = []

    function collect(child: ReactNode) {
      if (
        !isValidElement<Declaration<S, Fields> & { children?: ReactNode }>(
          child
        )
      ) {
        return
      }

      if (child.type === Fragment) {
        Children.forEach(child.props.children, collect)
      }

      if (child.type === Node) {
        const { id, name, fields, ...rest } = child.props

        delete rest.component

        result.push({
          ...(rest as S),
          id,
          name: name ?? id,
          fields: fields ?? {}
        })
      }
    }

    Children.forEach(children, collect)

    return result
  }

  return {
    Scope,
    schemas,
    Node,
    useEditor,
    useSelection,
    ...controls(useEditor, Boundary)
  }
}
