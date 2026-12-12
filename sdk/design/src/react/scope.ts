'use client'
import { createReactAdapter } from '../shared/react/adapter.js'
import { observeSelection } from '../generated/api.js'
import type { DesignEditor, WorkspaceNode } from '../index.js'
import type { DesignElement } from '../ui/element.js'

export const adapter = createReactAdapter<
  DesignElement,
  DesignEditor<string>,
  Omit<WorkspaceNode, 'name' | 'fields'>,
  NonNullable<DesignElement['editor']>
>(
  {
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
  },
  observeSelection
)
export const {
  Context: EditorScope,
  Provider: DesignEditorProvider,
  useEditor: useScopedEditor
} = adapter.provider

/** Read the built-in editor commands from the nearest board. */
export function useDesignEditor(): DesignEditor | null {
  return useScopedEditor() as DesignEditor | null
}
