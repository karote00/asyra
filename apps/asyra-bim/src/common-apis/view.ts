import { createInspectorAPIs } from './inspector.js'
import type { Core } from '@asyra/core'
import { bindInputMetadata } from './input-metadata.js'

type ViewValue = ReturnType<Core['getUIProperty']>

/** UI transport and projections use the public owners without retaining data. */
export function createViewAPIs(core: Core) {
  return {
    ...createInspectorAPIs(core),
    bindInputMetadata,

    getUIProperty: <T extends ViewValue>(key: string) =>
      core.getUIProperty<T>(key),

    onUIPropertyChange: <T extends ViewValue>(
      key: string,
      listener: (value: T) => void
    ) => core.onUIPropertyChange<T>(key, listener),

    subscribeToFrameComplete: (
      ...args: Parameters<Core['subscribeToFrameComplete']>
    ) => core.subscribeToFrameComplete(...args),

    registerInputKeyCombinations: (
      ...args: Parameters<Core['registerInputKeyCombinations']>
    ) => core.registerInputKeyCombinations(...args),

    getSpatialRayAtClientPoint: (
      ...args: Parameters<Core['getSpatialRayAtClientPoint']>
    ) => core.getSpatialRayAtClientPoint(...args),

    raycastSpatial: (...args: Parameters<Core['raycastSpatial']>) =>
      core.raycastSpatial(...args),

    pickSpatialAtClientPoint: (
      ...args: Parameters<Core['pickSpatialAtClientPoint']>
    ) => core.pickSpatialAtClientPoint(...args),

    projectSpatialPoint: (...args: Parameters<Core['projectSpatialPoint']>) =>
      core.projectSpatialPoint(...args),

    getCurrentWorkspaceId: () => core.getCurrentWorkspaceId(),

    save: () => core.save()
  }
}
