import type { MemberGeometry } from '../render-layers/member-geometry.js'
import { createInspectorAPIs } from './inspector.js'
import type { Core } from '@asyra/core'
import { readAuthoredMembers } from './member-source.js'
import { MemberKeys } from '../domain/member.js'
import type { ElementViewMap } from '../derived-state/ui.js'
import { ViewKeys } from '../init/view-keys.js'
import { bindInputMetadata } from './input-metadata.js'

type ViewValue = ReturnType<Core['getUIProperty']>

/** UI transport and projections use the public owners without retaining data. */
export function createViewAPIs(core: Core, model: MemberGeometry) {
  const getModelElement = (id: string) => {
    const tree = core.getUIProperty<ElementViewMap>(ViewKeys.tree)

    return tree && Object.hasOwn(tree, id) ? tree[id] : undefined
  }

  return {
    ...createInspectorAPIs(core),
    getModelElement,

    getModelIds: () => model.hierarchy.members,

    getModelMember: (id: string) =>
      getModelElement(id)?.type === MemberKeys.component
        ? readAuthoredMembers(core, [id]).get(id)
        : undefined,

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
