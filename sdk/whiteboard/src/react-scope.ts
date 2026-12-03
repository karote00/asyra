'use client'
import { createEditorProvider } from './react-editor.js'
import type { BoardEditor } from './types.js'

const {
  Context: Binding,
  Provider: BoardEditorProvider,
  useEditor
} = createEditorProvider<BoardEditor, BoardEditor>({
  provider: 'BoardEditorProvider',
  hook: 'useBoardEditor',

  current: (editor) => editor,

  listen(editor, _notify, release) {
    editor.signal.throwIfAborted()
    editor.signal.addEventListener('abort', release, { once: true })

    return () => editor.signal.removeEventListener('abort', release)
  }
})

export { Binding, BoardEditorProvider }

export function useBoardEditor(): BoardEditor | null {
  return useEditor()
}
