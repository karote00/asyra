import {
  type AddElementEvent,
  type RemoveElementEvent,
  subscribeToAddElement,
  subscribeToFileLoadComplete,
  subscribeToRemoveElement,
  subscribeToSceneTreeLoadComplete
} from '@asyra/core'
import { PresetSystemPropertyKeys } from '@asyra/preset'
import { readVectorChangeId } from '../vector-change'
import core from '../../contexts'
import { hierarchyApis } from '../../common-apis'
import {
  isVectorTopology,
  toLocalTopology
} from '../../common-apis/element/vector-topology'
import { UI_PROPERTIES } from '../../constants'
import { buildVectorIconPath } from '../../utils/vector-icon-path'

type VectorIconPathMap = Record<string, string>
type VectorIconInvalidationEvent = AddElementEvent | RemoveElementEvent

const VECTOR_ICON_KEYS = new Set(['points', 'segments', 'networks', 'closed'])

const readVectorIconPath = (elementId: string): string | null => {
  const reader = core.getElementComputedReader(elementId)

  if (reader?.type !== 'vector') {
    return null
  }

  const topology = {
    points: reader.get('points'),
    segments: reader.get('segments'),
    networks: reader.get('networks')
  }

  if (!isVectorTopology(topology)) {
    return null
  }

  const x = reader.get('x')
  const y = reader.get('y')

  return buildVectorIconPath(
    toLocalTopology(topology, {
      x: typeof x === 'number' ? x : 0,
      y: typeof y === 'number' ? y : 0
    })
  )
}

let iconPathMap: VectorIconPathMap = {}
const pendingElementIds = new Set<string>()
let pendingFlushHandle: number | ReturnType<typeof setTimeout> | null = null
let pendingRebuildAfterEdit = false

const isPathEditingActive = () =>
  (core.getSystemProperty<boolean>(
    PresetSystemPropertyKeys.PATH_EDITING_MODE
  ) ?? false) === true

const scheduleFlush = () => {
  if (pendingFlushHandle !== null) {
    return
  }

  const schedule =
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (callback: FrameRequestCallback) =>
          setTimeout(() => callback(Date.now()), 16)

  pendingFlushHandle = schedule(() => {
    pendingFlushHandle = null
    if (isPathEditingActive()) {
      pendingElementIds.clear()
      pendingRebuildAfterEdit = true

      return
    }

    if (pendingElementIds.size === 0) {
      return
    }

    let changed = false
    const nextMap = { ...iconPathMap }

    pendingElementIds.forEach((elementId) => {
      pendingElementIds.delete(elementId)
      const path = readVectorIconPath(elementId)

      if (path === null) {
        if (elementId in nextMap) {
          // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
          delete nextMap[elementId]
          changed = true
        }

        return
      }

      if (nextMap[elementId] !== path) {
        nextMap[elementId] = path
        changed = true
      }
    })

    if (changed) {
      setIconPathMap(nextMap)
    }
  })
}

const setIconPathMap = (next: VectorIconPathMap) => {
  iconPathMap = next
  core.setUIProperty(UI_PROPERTIES.VECTOR_ICON_PATH_MAP, next)
}

const enqueueElementIconPathUpdate = (elementId: string) => {
  if (isPathEditingActive()) {
    pendingRebuildAfterEdit = true

    return
  }

  pendingElementIds.add(elementId)
  scheduleFlush()
}

const enqueueElementIconPathUpdateFromEvent = (
  event: VectorIconInvalidationEvent
): void => {
  const elementId = event.payload.data.id

  if (typeof elementId === 'string' && elementId.length > 0) {
    enqueueElementIconPathUpdate(elementId)
  }
}

const rebuildIconPathMap = () => {
  const nextMap: VectorIconPathMap = {}

  const rows = hierarchyApis.getElementDataMap()

  for (const elementId in rows) {
    if (rows[elementId].type !== 'vector') {
      continue
    }

    const path = readVectorIconPath(elementId)

    if (path !== null) {
      nextMap[elementId] = path
    }
  }

  setIconPathMap(nextMap)
}

export const initVectorIconData = (): void => {
  core.defineUIProperty<VectorIconPathMap>(UI_PROPERTIES.VECTOR_ICON_PATH_MAP, {
    defaultValue: {}
  })

  rebuildIconPathMap()

  // Core persistence load does not emit sceneTreeLoadComplete; use fileLoadComplete.
  subscribeToFileLoadComplete(() => {
    rebuildIconPathMap()
  })

  subscribeToSceneTreeLoadComplete(() => {
    rebuildIconPathMap()
  })

  const pathEditingObservable = core.getSystemPropertyObservable<boolean>(
    PresetSystemPropertyKeys.PATH_EDITING_MODE
  )

  if (pathEditingObservable) {
    let previous = pathEditingObservable.getValue()

    pathEditingObservable.subscribe((next) => {
      const wasEditing = previous === true

      previous = next
      if (wasEditing && next === false) {
        if (pendingRebuildAfterEdit) {
          pendingRebuildAfterEdit = false
          pendingElementIds.clear()
          rebuildIconPathMap()
        }
      }
    })
  }

  subscribeToAddElement(enqueueElementIconPathUpdateFromEvent)
  subscribeToRemoveElement(enqueueElementIconPathUpdateFromEvent)

  core.subscribeToAppliedChanges((events, batch) => {
    if (batch && !batch.keys.some((key) => VECTOR_ICON_KEYS.has(key))) {
      return
    }

    events.forEach((event) => {
      const id = readVectorChangeId(event, VECTOR_ICON_KEYS)

      if (id !== undefined) {
        enqueueElementIconPathUpdate(id)
      }
    })
  })
}
