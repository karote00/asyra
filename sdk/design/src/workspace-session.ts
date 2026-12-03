import { loadWorkspace } from './workspace-host.js'
import { getAssets } from './workspace-assets.js'
import type {
  InspectorRowId,
  WorkspaceTools,
  Rectangle,
  WorkspaceEditingTools
} from './index.js'

type Observations = Pick<WorkspaceEditingTools, 'observe' | 'observeKeys'>
export type Commands = Omit<WorkspaceEditingTools, keyof Observations>
export type Session = Omit<WorkspaceTools, keyof Commands> & {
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
  options: Record<string, unknown>
) {
  const { signal } = lifetime
  const runtime = await loadWorkspace<Runtime>(
    content,
    getAssets(content.ownerDocument.baseURI),
    signal
  )
  const session = runtime.mount({ ...options, container: content })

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
