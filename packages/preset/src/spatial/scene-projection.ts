import { PresetProfiles } from '../constants.js'
import type { Core } from '@asyra/core'
import { acquireFrameworkEvents } from '../defaults/installation.js'
import { createPrivatePrerequisiteManager } from '../defaults/private-manager.js'
import { registerDefaultSharedDataChannels } from '../subscriptions/shared-channels.js'
import { registerDefaultDataChannelObservers } from '../subscriptions/data-channel.js'
import { SharedDataChannelNames } from '@asyra/utils'

const installations = new WeakMap<Core, () => void>()

/** Install the same canonical scene projection as the drawing defaults, without 2D tools. */
export function registerSpatialSceneProjection(core: Core): () => void {
  if (!core.isCompositionOpen() || installations.has(core)) {
    throw new Error(
      'Spatial scene projection requires a fresh open composition'
    )
  }

  const cleanups: (() => void)[] = []

  let unregister: (() => void) | undefined

  const dispose = () => {
    for (let index = cleanups.length - 1; index >= 0; index--) {
      cleanups[index]()
      cleanups.splice(index, 1)
    }

    unregister?.()
    installations.delete(core)
  }

  const context = {
    profile: PresetProfiles['3D'],
    core,
    dependencies: core.getPresetDependencies(),
    privatePrerequisites: createPrivatePrerequisiteManager((_key, cleanup) =>
      cleanups.push(cleanup)
    )
  }

  try {
    acquireFrameworkEvents(context)
    cleanups.push(
      registerDefaultSharedDataChannels(core, undefined, [
        SharedDataChannelNames.SCENE_TREE,
        SharedDataChannelNames.PROPS
      ])
    )
    // Scene Tree already projects applied property events. Render consumes that
    // detail stream; another PROPS observer would repeat the canonical work.
    cleanups.push(
      registerDefaultDataChannelObservers(
        core,
        context.dependencies,
        undefined,
        { renderScene: true }
      )
    )
    unregister = core.registerRuntimeCleanup(
      '@asyra/preset/spatial-scene-projection',
      dispose
    )
    installations.set(core, dispose)

    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
