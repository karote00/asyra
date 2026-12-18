import { SelectionChannels, PresetSystemPropertyKeys } from '@asyra/preset'
export const ViewKeys = Object.freeze({
  ready: 'model.ready',
  tool: PresetSystemPropertyKeys.PRIMARY_TOOL,
  camera: 'model.camera',
  selected: 'model.selected',
  selectedIds: 'model.selected-ids',
  movementTargets: 'model.movement-targets',
  hovered: 'model.hovered',
  status: 'model.status',
  revision: 'model.revision',
  dirty: 'model.dirty',
  saved: 'model.saved',
  saveError: 'model.save-error',
  direction: 'model.view-direction',
  selection: SelectionChannels.ELEMENT,
  tree: 'elementDataMap',
  treeIds: 'flattenedElementIds',
  inspectorLayout: 'model.inspector-layout',
  inspectorLocked: 'model.inspector-locked',
  inspectorFill: 'model.inspector-fill',
  inspectorGeometry: 'model.inspector-geometry',
  inspectorExtents: 'model.inspector-extents'
})
