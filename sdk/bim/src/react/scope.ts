'use client'
import { useCallback, useSyncExternalStore } from 'react'
import { createEditorProvider } from '../shared/react/editor.js'
import type { BimElement } from '../element.js'
import type { BimEditor, Observations } from '../index.js'
export const scope = createEditorProvider<BimElement, BimEditor>({
  provider: 'BimEditorProvider',
  hook: 'useBimEditor',

  current: (host) => host.editor ?? null,

  listen(host, notify) {
    host.addEventListener('bim-ready', notify)
    host.addEventListener('bim-release', notify)

    return () => {
      host.removeEventListener('bim-ready', notify)
      host.removeEventListener('bim-release', notify)
    }
  }
})

export const BimEditorProvider = scope.Provider

export function useBimEditor() {
  return scope.useEditor()
}

const empty = () => null

export function useBimValue<K extends keyof Observations>(
  key: K
): Observations[K] | null {
  const editor = useBimEditor()
  const subscribe = useCallback(
    (notify: () => void) =>
      editor && !editor.signal.aborted
        ? editor.observe(key, notify)
        : () => undefined,
    [editor, key]
  )

  return useSyncExternalStore(
    subscribe,
    () => (editor?.ready ? editor.read(key) : null),
    empty
  )
}
