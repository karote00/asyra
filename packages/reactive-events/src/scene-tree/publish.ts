import type {
  AddElementsChange,
  CreateElementData,
  ComputedDataPatchChange,
  DataTypes,
  ElementDataFieldChange,
  ElementPropertyBindingChange,
  EVENT_OPTIONS,
  ElementRawData,
  GroupInstanceTypes,
  MoveHierarchyRequest,
  RemoveElementsChange,
  SceneTreeRawData,
  SceneTreeChange
} from '@asyra/utils'
import { publishEvent } from '../event-bus.js'
import { publishLocalProjectionEvents } from '../app/publish.js'
import { EventTypes } from '../types.js'
import type {
  UpdateComputedDataBatchEvent,
  UpdateComputedDataEvent,
  UpdateComputedDataPatchEvent
} from './events.js'

/** The owner supplies detached, immutable changes; shared delivery is separate. */
export const publishLocalSceneTreeChanges = (
  changes: readonly SceneTreeChange[],
  projectionOwner: symbol,
  immediate = false
): void => {
  if (changes.length === 0) {
    return
  }

  publishLocalProjectionEvents(
    [
      Object.freeze({
        type: EventTypes.SCENE_TREE_CHANGED,
        payload: Object.freeze({
          projectionOwner,
          changes: Object.freeze([...changes])
        })
      })
    ],
    {
      scope: projectionOwner,
      immediate
    }
  )
}

export const publishLocalComputedDataEvents = (
  events: readonly (
    | UpdateComputedDataEvent
    | UpdateComputedDataBatchEvent
    | UpdateComputedDataPatchEvent
  )[]
): void => {
  publishLocalProjectionEvents(events)
}

export const sceneTreeInit = () => {
  publishEvent({
    type: EventTypes.SCENE_TREE_INIT
  })
}

export const sceneTreeLoadData = (data: SceneTreeRawData) => {
  publishEvent({
    type: EventTypes.SCENE_TREE_LOAD_DATA,
    payload: {
      data
    }
  })
}

export const sceneTreeLoadComplete = () => {
  publishEvent({
    type: EventTypes.SCENE_TREE_LOAD_COMPLETE
  })
}

export const addElement = (
  elementData: CreateElementData,
  index?: number,
  parent?: GroupInstanceTypes,
  options?: EVENT_OPTIONS
) => {
  publishEvent({
    type: EventTypes.ADD_ELEMENT,
    payload: {
      data: elementData,
      parent,
      index
    },
    options
  })
}

export const addElementByParentId = (
  elementData: CreateElementData,
  parentId: string,
  index?: number,
  options?: EVENT_OPTIONS
) => {
  publishEvent({
    type: EventTypes.ADD_ELEMENT,
    payload: {
      data: elementData,
      parentId,
      index
    },
    options
  })
}

export const removeElement = (
  elementData: Partial<ElementRawData>,
  parent?: GroupInstanceTypes,
  options?: EVENT_OPTIONS
) => {
  publishEvent({
    type: EventTypes.REMOVE_ELEMENT,
    payload: {
      data: elementData,
      parent
    },
    options
  })
}

export const addElements = (
  change: AddElementsChange,
  options?: EVENT_OPTIONS
) => {
  publishEvent({
    type: EventTypes.ADD_ELEMENTS,
    payload: change,
    options
  })
}

export const removeElements = (
  change: RemoveElementsChange,
  options?: EVENT_OPTIONS
) => {
  publishEvent({
    type: EventTypes.REMOVE_ELEMENTS,
    payload: change,
    options
  })
}

export const moveElements = (
  request: MoveHierarchyRequest,
  options?: EVENT_OPTIONS
) => {
  publishEvent({
    type: EventTypes.MOVE_ELEMENTS,
    payload: {
      request
    },
    options
  })
}

export const updateComputedData = (
  id: string,
  key: string,
  before: DataTypes,
  after: DataTypes,
  options?: EVENT_OPTIONS
) => {
  publishLocalComputedDataEvents([
    {
      ...(options && { options }),
      type: EventTypes.UPDATE_COMPUTED_DATA,
      payload: {
        id,
        key,
        before,
        after,
        owner: 'computed'
      }
    }
  ])
}

export const updateElementPropertyBindings = (
  id: string,
  changes: readonly ElementPropertyBindingChange[]
) =>
  publishEvent({
    type: EventTypes.UPDATE_ELEMENT_PROPERTY_BINDINGS,
    payload: { id, changes }
  })

export const updateElementData = (
  id: string,
  changes: readonly ElementDataFieldChange[]
) => {
  publishEvent({
    type: EventTypes.UPDATE_ELEMENT_DATA,
    payload: {
      id,
      changes
    }
  })
}

export const updateComputedDataPatch = (
  id: string,
  patch: ComputedDataPatchChange,
  options?: EVENT_OPTIONS
) => {
  publishLocalComputedDataEvents([
    {
      ...(options && { options }),
      type: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
      payload: {
        id,
        patch
      }
    }
  ])
}
