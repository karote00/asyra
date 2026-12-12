import type { CanvasBinding } from '@asyra/sdk-components'
import { canvasFeatures, type CanvasFeature } from '../constants/features.js'
import type { DesignTools } from '../types/editor.js'
import { createActions } from './actions.js'
import {
  createEditorBindings,
  type EditorFactory,
  type EditorShortcuts
} from '../workspace-host.js'
import { createRuntime } from '../runtime.js'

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

export function mountTools(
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
