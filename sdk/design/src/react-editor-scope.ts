'use client'
import { createEditorProvider } from './react-editor.js'
import type { DesignEditor } from './index.js'
import type { DesignElement } from './element.js'

export const {
  Context: EditorScope,
  Provider: DesignEditorProvider,
  useEditor: useScopedEditor
} = createEditorProvider<DesignElement, NonNullable<DesignElement['editor']>>({
  provider: 'DesignEditorProvider',
  hook: 'useDesignEditor',

  current: (board) => board.editor ?? null,

  listen(board, notify) {
    board.addEventListener('design-ready', notify)
    board.addEventListener('design-release', notify)

    return () => {
      board.removeEventListener('design-ready', notify)
      board.removeEventListener('design-release', notify)
    }
  }
})

/** Read the built-in editor commands from the nearest board. */
export function useDesignEditor(): DesignEditor | null {
  return useScopedEditor() as DesignEditor | null
}
