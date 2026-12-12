'use client'
import { createReactAdapter } from '../shared/react/adapter.js'
import { observeSelection } from '../generated/api.js'
import type { BoardEditor, NodeDefinition } from '../types/board.js'

export const adapter = createReactAdapter<
  BoardEditor,
  BoardEditor,
  Omit<NodeDefinition, 'id' | 'fields' | 'name'>
>(
  {
    provider: 'BoardEditorProvider',
    hook: 'useBoardEditor',

    current: (editor) => editor,

    listen(editor, _notify, release) {
      editor.signal.throwIfAborted()
      editor.signal.addEventListener('abort', release, { once: true })

      return () => editor.signal.removeEventListener('abort', release)
    }
  },
  observeSelection,
  (editor) => editor.signal
)
const {
  Context: Binding,
  Provider: BoardEditorProvider,
  useEditor
} = adapter.provider

export { Binding, BoardEditorProvider }

export function useBoardEditor(): BoardEditor | null {
  return useEditor()
}
