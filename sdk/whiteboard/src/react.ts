'use client'

import { composition } from './react-composition.js'
export type { NodeProps } from './react-composition.js'

import {
  Fragment,
  type ReactNode,
  createElement,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { Binding, useBoardEditor } from './react-scope.js'
export { BoardEditorProvider, useBoardEditor } from './react-scope.js'
import { createBoard } from './index.js'
import type { BoardEditor, BoardOptions, NodeDefinition } from './types.js'
export type { BoardEditor, BoardOptions } from './types.js'

export interface BoardProps<
  N extends readonly NodeDefinition[] = readonly NodeDefinition[]
> {
  /** Initial document/providers are immutable for this mount. Use a React key to reopen. */
  options?: BoardOptions<N>
  onReady?(editor: BoardEditor<N>): void
  onError?(error: Error): void
  className?: string
  style?: CSSProperties
}

/** Effect-only mounting is safe for SSR, hydration and React Strict Mode. */
export function Board<const N extends readonly NodeDefinition[]>(
  props: BoardProps<N>
): ReactElement {
  const scope = useContext(Binding)
  const host = useRef<HTMLDivElement>(null)
  const retirement = useRef<Promise<void>>(Promise.resolve())
  const callbacks = useRef(props)
  const initial = useRef(props.options)
  const [error, setError] = useState<Error | null>(null)

  callbacks.current = props
  useEffect(() => {
    const target = host.current

    if (!target) {
      return
    }

    const lifetime = new AbortController()
    const hostSignal = initial.current?.signal

    const abort = () => lifetime.abort(hostSignal?.reason)

    hostSignal?.addEventListener('abort', abort, { once: true })
    if (hostSignal?.aborted) {
      abort()
    }

    let editor: BoardEditor<N> | undefined
    const opening = retirement.current.then(async () => {
      lifetime.signal.throwIfAborted()
      editor = await createBoard(target, {
        ...initial.current,
        signal: lifetime.signal
      })
      lifetime.signal.throwIfAborted()
      try {
        scope?.bind(editor)
        callbacks.current.onReady?.(editor)
      } catch (error) {
        await editor.destroy()
        throw error
      }
    })

    void opening.catch((cause: unknown) => {
      if (!lifetime.signal.aborted) {
        const failure =
          cause instanceof Error ? cause : new Error(String(cause))

        setError(failure)
        callbacks.current.onError?.(failure)
      }
    })

    return () => {
      hostSignal?.removeEventListener('abort', abort)
      lifetime.abort(new Error('React board unmounted'))
      retirement.current = opening
        .catch(() => undefined)
        .then(async () => {
          await editor?.destroy()
        })
      void retirement.current.catch((cause: unknown) => {
        const failure =
          cause instanceof Error ? cause : new Error(String(cause))

        callbacks.current.onError?.(failure)
      })
    }
  }, [scope])

  return createElement(
    'div',
    {
      ref: host,
      className: props.className,
      style: {
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: 320,
        ...props.style
      }
    },
    error ? createElement('div', { role: 'alert' }, error.message) : null
  )
}

const adapter = composition<
  BoardEditor,
  Omit<NodeDefinition, 'id' | 'fields' | 'name'>
>((editor, notify) => editor.observeSelection(notify), useBoardEditor)
export const {
  Node,
  Toolbar,
  Tool,
  Properties,
  Action,
  Popup,
  ContextMenu,
  Shortcut,
  Extension,
  useEditor,
  useSelection
} = adapter

/** Initial schemas belong to this workspace key. Controls remain reactive. */
export function Whiteboard({
  children,
  options,
  onReady,
  ...host
}: BoardProps & { children?: ReactNode }) {
  const [settings] = useState(() => ({
    ...options,
    nodes: [...(options?.nodes ?? []), ...adapter.schemas(children)]
  }))
  const [editor, setEditor] = useState<BoardEditor | null>(null)

  return createElement(
    Fragment,
    null,
    createElement(Board, {
      ...host,
      options: settings,

      onReady(active) {
        onReady?.(active)
        setEditor(active)
        active.signal.addEventListener(
          'abort',
          () => setEditor((current) => (current === active ? null : current)),
          { once: true }
        )
      }
    }),
    editor && createElement(adapter.Scope, { editor }, children)
  )
}
