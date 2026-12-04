import {
  defineNode as node,
  defineTool as tool,
  defineAction as action,
  defineExtension as extension
} from './customization.js'
export const defineTool = tool<DesignEditor<string>>
export const defineAction = action<DesignEditor<string>>
export const defineExtension = extension<DesignEditor<string>>

export { renderWithRoot } from './node-views.js'
export type * from './customization.js'
import type { NodeCatalog } from './element-properties.js'
import { createCanvas, type CanvasBinding } from '@asyra/sdk-components'
import {
  canvasFeatures,
  type CanvasFeature,
  type DesignTool,
  type WorkspaceTool
} from './features.js'
import { createActions } from './actions.js'
import { createToolbar } from './toolbar.js'
import { mountWorkspace } from './workspace.js'
import {
  createEditorBindings,
  type EditorFactory,
  type EditorShortcuts
} from './workspace-host.js'
import { createRuntime } from './runtime.js'
import type {
  DesignTools,
  DesignEditor,
  DesignOptions,
  WorkspaceOptions,
  WorkspaceExtension
} from './editor-types.js'

export type { DesignTool, WorkspaceTool, WorkspaceFeature } from './features.js'
export { numberField, textField, booleanField } from './node-field.js'

export type * from './editor-types.js'
export type * from './workspace-tools.js'

export function defineNode<
  const D extends {
    id: string
    node: import('./index.js').WorkspaceNode
    render?: import('./customization.js').NodeView['render']
  }
>(definition: D) {
  return node(definition)
}

interface CanvasOptions {
  factory?: EditorFactory
  document?: unknown
  /** Features to disable on this canvas. Existing document content remains visible. */
  disabledFeatures?: readonly CanvasFeature[]
}

export async function attachDesignTools(
  canvas: CanvasBinding,
  options: CanvasOptions = {}
): Promise<
  DesignTools &
    EditorShortcuts & {
      /** All feature IDs registered with this canvas, including disabled IDs. */
      readonly features: readonly CanvasFeature[]
      /** Replace the entire disabled list. Pass [] to enable all registered features. */
      setDisabledFeatures(
        ids: NonNullable<CanvasOptions['disabledFeatures']>
      ): Promise<void>
      /** Whether this canvas currently allows the feature. */
      isFeatureEnabled(
        id: NonNullable<CanvasOptions['disabledFeatures']>[number]
      ): boolean
    }
> {
  const policy = createActions({
    disabledFeatures: options.disabledFeatures
  })

  const tools = await mountTools(canvas, options, policy)

  return {
    ...tools,

    get features() {
      return canvasFeatures
    }
  }
}

function mountTools(
  canvas: CanvasBinding,
  options: { document?: unknown; factory?: EditorFactory },
  {
    disabled,
    validateDisabled,
    isEnabled
  }: Pick<
    ReturnType<typeof createActions>,
    'disabled' | 'validateDisabled' | 'isEnabled'
  >
) {
  if ('storageKey' in options && options.storageKey !== undefined) {
    throw new TypeError('Local autosave requires a workspace container')
  }

  return canvas.mount(async (target) => {
    const bindings = createEditorBindings(options.factory)
    const { destroy, updateAvailability, ...tools } = await createRuntime(
      bindings
    ).start(target, {
      ...options,
      disabledFeatures: disabled
    })

    return {
      tools: {
        ...tools,
        ...bindings.shortcuts,

        async setDisabledFeatures(ids: readonly string[]) {
          updateAvailability(validateDisabled(ids))
        },

        isFeatureEnabled: isEnabled
      },

      async destroy() {
        try {
          await destroy()
        } finally {
          bindings.disposeShortcuts()
          bindings.factory?.resetRuntime()
        }
      }
    }
  })
}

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
        import('./editor-types.js').DesignAction<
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
