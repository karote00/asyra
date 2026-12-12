import { createCanvas } from '@asyra/sdk-components'
import type { NodeCatalog } from '../types/element-properties.js'
import type { DesignTool, WorkspaceTool } from '../constants/features.js'
import { createActions } from './actions.js'
import { mountTools } from './canvas-tools.js'
import { createToolbar } from '../ui/toolbar.js'
import { mountWorkspace } from './workspace.js'
import type {
  DesignEditor,
  DesignOptions,
  WorkspaceOptions,
  WorkspaceExtension
} from '../types/editor.js'

export function createDesign<Id extends string = never>(
  target: HTMLCanvasElement,
  options?: DesignOptions<Id, DesignTool>
): Promise<DesignEditor<Id, DesignTool>>
// Infer each installed package independently, then expose their combined IDs.
export function createDesign<
  const Extensions extends readonly [string, string, ...string[]],
  Id extends string = never,
  Host extends HTMLElement = HTMLElement,
  GroupId extends string = never,
  OwnerId extends string = never,
  StandaloneId extends string = never,
  const Catalog extends NodeCatalog = NodeCatalog
>(
  target: Host & { getContext?: never },
  options: Omit<
    WorkspaceOptions<
      Extensions[number] | Id,
      GroupId,
      OwnerId,
      StandaloneId,
      Catalog
    >,
    'extensions' | 'actions'
  > & {
    extensions: Catalog &
      readonly [
        ...{
          [Index in keyof Extensions]: WorkspaceExtension<
            Extensions[Index],
            GroupId,
            OwnerId,
            NoInfer<Catalog>
          >
        }
      ]
    actions?: Partial<
      Record<
        Id,
        import('../types/editor.js').DesignAction<
          WorkspaceTool,
          NoInfer<Extensions[number] | Id | OwnerId | StandaloneId>,
          NoInfer<GroupId | StandaloneId>,
          NoInfer<Extensions[number] | Id>,
          NoInfer<Catalog>
        >
      >
    >
  }
): Promise<
  HTMLCanvasElement extends Host
    ? | DesignEditor<Extensions[number] | Id, DesignTool>
      | DesignEditor<
          Extensions[number] | Id | OwnerId | StandaloneId,
          WorkspaceTool,
          GroupId | StandaloneId,
          Extensions[number] | Id,
          Catalog
        >
    : DesignEditor<
        Extensions[number] | Id | OwnerId | StandaloneId,
        WorkspaceTool,
        GroupId | StandaloneId,
        Extensions[number] | Id,
        Catalog
      >
>
export function createDesign<
  Id extends string = never,
  Host extends HTMLElement = HTMLElement,
  GroupId extends string = never,
  OwnerId extends string = never,
  StandaloneId extends string = never,
  const Catalog extends NodeCatalog = NodeCatalog
>(
  target: Host & { getContext?: never },
  options?: WorkspaceOptions<Id, GroupId, OwnerId, StandaloneId, Catalog>
): Promise<
  HTMLCanvasElement extends Host
    ? | DesignEditor<Id, DesignTool>
      | DesignEditor<
          Id | OwnerId | StandaloneId,
          WorkspaceTool,
          GroupId | StandaloneId,
          Id,
          Catalog
        >
    : DesignEditor<
        Id | OwnerId | StandaloneId,
        WorkspaceTool,
        GroupId | StandaloneId,
        Id,
        Catalog
      >
>
export async function createDesign(
  host: HTMLElement,
  settings: object = {}
): Promise<unknown> {
  if (!globalThis.HTMLElement || !(host instanceof globalThis.HTMLElement)) {
    throw new TypeError('Expected an HTML container or canvas from this window')
  }

  if (!(host instanceof globalThis.HTMLCanvasElement)) {
    return mountWorkspace(host, settings as WorkspaceOptions<string>)
  }

  const options = settings as DesignOptions<string, DesignTool>
  const surface = createCanvas(host)
  const target = surface.target
  const listeners = new globalThis.AbortController()
  let toolbar: ReturnType<typeof createToolbar> | undefined
  let addedTabIndex = false

  function destroy() {
    listeners.abort()
    toolbar?.remove()
    if (addedTabIndex && target.getAttribute('tabindex') === '0') {
      target.removeAttribute('tabindex')
    }

    addedTabIndex = false

    return surface.destroy()
  }

  try {
    const policy = createActions({
      ...options,
      extensions: []
    })
    const { actions, runAction } = policy
    const session = await mountTools(surface, options, policy)
    const tools = {
      ...session,

      async setDisabledFeatures(ids: readonly string[]) {
        await session.setDisabledFeatures(ids)
        toolbar?.update()
      },

      setTool(tool: DesignTool) {
        session.setTool(tool)
        toolbar?.update()
      }
    }

    const editor = {
      ...tools,

      get features() {
        return policy.features
      },

      async runAction(id: string) {
        if (listeners.signal.aborted) {
          throw new Error('Design editor is disposed')
        }

        await runAction(id, tools)
      },

      destroy
    }

    if (!options.hideUI && options.toolbar !== false) {
      toolbar = createToolbar(
        target,
        [...(options.toolbar ?? actions.keys())],
        actions,
        editor,
        listeners.signal
      )
    }

    if (!target.hasAttribute('tabindex')) {
      target.tabIndex = 0
      addedTabIndex = true
    }

    return editor
  } catch (error) {
    await destroy()
    throw error
  }
}
