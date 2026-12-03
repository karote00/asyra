'use client'

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode
} from 'react'
import type { BoardEditor } from './types.js'

type Bind = (editor: BoardEditor) => void
export const Binding = createContext<Bind | null>(null)
const Editor = createContext<BoardEditor | null | undefined>(undefined)

/** Scope sibling host controls to one mounted board. */
export function BoardEditorProvider({ children }: { children?: ReactNode }) {
  const active = useRef<BoardEditor | null>(null)
  const [editor, setEditor] = useState<BoardEditor | null>(null)
  const bind = useCallback<Bind>((next) => {
    if (active.current) {
      throw new Error('Mount one board per BoardEditorProvider')
    }

    active.current = next
    setEditor(next)
    next.signal.addEventListener(
      'abort',
      () => {
        active.current = null
        setEditor(null)
      },
      { once: true }
    )
  }, [])

  return createElement(
    Binding.Provider,
    { value: bind },
    createElement(Editor.Provider, { value: editor }, children)
  )
}

export function useBoardEditor(): BoardEditor | null {
  const editor = useContext(Editor)

  if (editor === undefined) {
    throw new Error('Wrap this control in a BoardEditorProvider')
  }

  return editor
}
