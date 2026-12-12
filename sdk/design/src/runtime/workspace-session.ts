import { loadWorkspace, type EditorBindings } from '../workspace-host.js'
import { getAssets } from '../workspace-assets.js'
import type {
  InspectorRowId,
  WorkspaceTools,
  Rectangle,
  WorkspaceEditingTools
} from '../index.js'

type Observations = Pick<WorkspaceEditingTools, 'observe' | 'observeKeys'>
export type Commands = Omit<WorkspaceEditingTools, keyof Observations>
export type Session = Omit<WorkspaceTools, keyof Commands> & {
  toolKeys: Record<string, string>
  nodePose(id: string): { x: number; y: number; rotation: number } | undefined
  createNode(
    id: string,
    bounds: Rectangle,
    fields?: Readonly<Record<string, unknown>>
  ): string | null
  updateSelectedNodes(
    id: string,
    fields: Readonly<Record<string, unknown>>
  ): boolean
  updatePresentation(
    options: ReturnType<
      ReturnType<
        typeof import('./workspace-options.js').resolveWorkspaceOptions
      >['presentation']
    >
  ): void
  mountInspectorRow(id: InspectorRowId, container: HTMLElement): () => void
  commands: Commands
  updateFeatures(ids: readonly string[]): Promise<void>
  destroy(): Promise<void>
}
interface Runtime {
  mount(
    options: object
  ): Omit<Session, keyof Observations> & { ready: Promise<Observations> }
}

export async function startWorkspace(
  content: HTMLElement,
  lifetime: AbortController,
  bindings: EditorBindings,
  options: Record<string, unknown>
) {
  const { signal } = lifetime
  const runtime = await loadWorkspace<Runtime>(
    content,
    getAssets(content.ownerDocument.baseURI),
    signal,
    bindings
  )
  let session: ReturnType<Runtime['mount']>

  try {
    session = runtime.mount({ ...options, container: content })
  } catch (error) {
    bindings.factory?.resetRuntime()
    throw error
  }

  const destroy = session.destroy.bind(session)
  let closing: Promise<void> | undefined

  session.destroy = () => {
    closing ??= destroy().finally(() => bindings.factory?.resetRuntime())

    return closing
  }

  const stop = () => {
    void session.destroy()
  }

  signal.addEventListener('abort', stop, { once: true })
  try {
    const observations = await session.ready

    signal.throwIfAborted()
    const ready = Object.assign(session, observations)

    return ready
  } catch (error) {
    await session.destroy()
    throw error
  } finally {
    signal.removeEventListener('abort', stop)
  }
}
