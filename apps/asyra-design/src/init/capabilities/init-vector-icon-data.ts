import {
  type AddElementEvent,
  type RemoveElementEvent,
  subscribeToAddElement,
  subscribeToFileLoadComplete,
  subscribeToRemoveElement,
  subscribeToSceneTreeLoadComplete
} from '@asyra/reactive-events'
import { PresetSystemPropertyKeys } from '@asyra/preset'
import { readVectorChangeId } from '../vector-change'
import core from '../../contexts'
import { hierarchyApis } from '../../common-apis'
import { isVectorTopology } from '../../common-apis/element/vector-topology'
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

  // The icon path already centers the topology in the icon viewport.
  return buildVectorIconPath(topology)
}

export const initVectorIconData = (): void => {
  core.defineUIProperty<VectorIconPathMap>(UI_PROPERTIES.VECTOR_ICON_PATH_MAP, {
    defaultValue: {}
  })

  const pendingElementIds = new Set<string>()
  const mode = core.getSystemPropertyObservable<boolean>(
    PresetSystemPropertyKeys.PATH_EDITING_MODE
  )
  let editing = mode?.getValue() === true
  let scheduled = false

  const rebuild = () => {
    pendingElementIds.clear()
    const next: VectorIconPathMap = {}
    const rows = hierarchyApis.getElementDataMap()

    for (const id in rows) {
      if (rows[id].type !== 'vector') {
        continue
      }

      const path = readVectorIconPath(id)

      if (path !== null) {
        next[id] = path
      }
    }

    core.setUIProperty(UI_PROPERTIES.VECTOR_ICON_PATH_MAP, next)
  }

  const flush = () => {
    if (editing || !pendingElementIds.size) {
      return
    }

    const current =
      core.getUIProperty<VectorIconPathMap>(
        UI_PROPERTIES.VECTOR_ICON_PATH_MAP
      ) ?? {}
    let next: VectorIconPathMap | undefined

    for (const id of pendingElementIds) {
      const path = readVectorIconPath(id)

      if ((current[id] ?? null) === path) {
        continue
      }

      next ??= { ...current }
      if (path === null) {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
        delete next[id]
      } else {
        next[id] = path
      }
    }

    pendingElementIds.clear()
    if (next) {
      core.setUIProperty(UI_PROPERTIES.VECTOR_ICON_PATH_MAP, next)
    }
  }

  const enqueueElementIconPathUpdate = (id: string) => {
    pendingElementIds.add(id)
    if (editing || scheduled) {
      return
    }

    scheduled = true

    const onFrame = () => {
      scheduled = false
      flush()
    }

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(onFrame)
    } else {
      setTimeout(onFrame, 16)
    }
  }

  const enqueueElementIconPathUpdateFromEvent = (
    event: VectorIconInvalidationEvent
  ) => {
    const id = event.payload.data.id

    if (typeof id === 'string' && id) {
      enqueueElementIconPathUpdate(id)
    }
  }

  rebuild()
  subscribeToFileLoadComplete(rebuild)
  subscribeToSceneTreeLoadComplete(rebuild)
  mode?.subscribe((active) => {
    const wasEditing = editing

    editing = active === true
    if (wasEditing && !editing) {
      flush()
    }
  })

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
