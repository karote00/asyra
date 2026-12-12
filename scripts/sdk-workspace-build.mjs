import { copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { URL } from 'node:url'

// Vite resolves these bindings inside the per-editor function, never on window.
export const editorDefines = {
  'process.env.NODE_ENV': '"production"',
  'import.meta.editorHints': 'editorBindings.hints',
  'import.meta.editorFactory': 'editorBindings.factory',
  'import.meta.connectShortcuts': 'editorBindings.connectShortcuts'
}

export function verifyEditorBindings(code) {
  for (const binding of [
    'editorBindings.factory',
    'editorBindings.connectShortcuts'
  ]) {
    if (!code.includes(binding)) {
      throw new Error('Missing editor dependency in SDK bundle: ' + binding)
    }
  }
}

// The browser caches one module. Its factory owns each session's Core and registries.
export async function prepareWorkspace(output, result, runtime) {
  const entry = result.output.find(
    (asset) => asset.type === 'chunk' && asset.isEntry
  )

  verifyEditorBindings(entry.code)
  entry.code =
    'export function createWorkspace(workspaceAssets, editorBindings){\n' +
    entry.code +
    '\nreturn ' +
    runtime +
    '\n}\n'
  await copyFile(
    new URL('./sdk-workspace-host.mjs', import.meta.url),
    path.join(output, 'workspace-host.js')
  )
  await writeFile(
    path.join(output, 'workspace-host.d.ts'),
    `
export interface EditorFactory {
  getUndoHistoryDepth(): number
  getTransactionOwner(): object
  bindTransactionEvents: (events: never) => void
  undo(): void
  redo(): void
  resetRuntime(): void
  stageRuntime(): { factory: EditorFactory; commit(): void }
}
export type ShortcutHandler = (event: KeyboardEvent) => void | Promise<void>
export type EditorShortcuts = {
  registerShortcut(shortcut: string, handler: ShortcutHandler): () => void
  registerShortcuts(commands: Readonly<Record<string, ShortcutHandler>>): () => void
  overrideShortcut(shortcut: string, handler: ShortcutHandler): () => void
  overrideShortcuts(commands: Readonly<Record<string, ShortcutHandler>>): () => void
  unregisterShortcut(shortcut: string): () => void
  unregisterShortcuts(shortcuts: readonly string[]): () => void
  onShortcut(shortcut: string, listener: ShortcutHandler): () => void
  offShortcut(shortcut: string, listener: ShortcutHandler): boolean
  /** Inspect the host layer. App mappings are listed by getShortcutBindings. */
  hasShortcut(shortcut: string): boolean
  getShortcut(shortcut: string): ShortcutHandler | undefined
  getShortcuts(): readonly { shortcut: string; handler: ShortcutHandler | undefined }[]
  getShortcutBindings(): readonly {
    eventName: string; mode: 'held' | 'chord'; keys: readonly string[]; modifiers: readonly string[]
  }[]
  resetShortcut(shortcut: string): void
  clearShortcuts(): void
}
type InputBindings=import('./shared/types/commands.js').InputBindings
export interface EditorBindings extends InputBindings {
  factory?: EditorFactory
  readonly shortcuts: EditorShortcuts
  disposeShortcuts(): void
  acceptsShortcut(event: KeyboardEvent): boolean
}
export declare function createEditorBindings(factory?: EditorFactory): EditorBindings
export declare function createWorkspaceHost(parent: HTMLElement, label: string): {host: HTMLElement; content: HTMLElement}
export declare function loadWorkspace<T>(content: HTMLElement, assets: Readonly<Record<string,string>>, signal: AbortSignal, bindings: EditorBindings):Promise<T>
`
  )
}

// Run inside Vite's CSS pipeline so selectors and declarations are transformed
// separately. Never inject Tailwind property registrations into the host page.
export const workspaceStyles = {
  postcssPlugin: 'workspace-styles',

  OnceExit(root) {
    root.walkAtRules('layer', (layer) => {
      if (layer.params !== 'properties') {
        return
      }

      // Shadow trees cannot rely on document-level @property registration.
      // Use the generated non-inheriting defaults in every browser.
      layer.walkAtRules('supports', (guard) =>
        guard.replaceWith(...guard.nodes)
      )
    })
    root.walkAtRules('media', (rule) => {
      const query = rule.params.replace(
        /^not all and \(min-width:\s*([^)]+)\)$/,
        '(width < $1)'
      )

      if (/^\((min-width:|width\s*[<>])/.test(query)) {
        rule.name = 'container'
        rule.params = 'editor-workspace ' + query
      }
    })
    root.walkRules((rule) => {
      if (rule.selector === 'body') {
        rule.selector = ':host'
      }
    })
    root.walkDecls((decl) => {
      // Fill the resolved mount box even when the parent height is intrinsic.
      // Container units may resolve to zero during intrinsic size calculation.
      if (decl.prop === 'height' && /^100d?vh$/.test(decl.value)) {
        decl.value = '100%'

        return
      }

      decl.value = decl.value
        .replace(/\b100d?vh\b/g, '100cqh')
        .replace(/\b100vw\b/g, '100cqw')
    })
  }
}
