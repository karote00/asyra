import core from '@asyra/core'
import { getPropertyComponentAccessor } from '@asyra/props-manager'
import {
  undoWithRenderPolicy,
  redoWithRenderPolicy
} from '@asyra/reactive-events'
import {
  restore,
  updatePlan,
  type Book,
  type Plan
} from '../domain/preparation'
export const planKey = 'family.records'
const storageKey = 'quake.household.v1'

export function registerPlans(onChange: () => void) {
  let initial = restore(null),
    notice = '',
    canWrite = true

  try {
    const raw = sessionStorage.getItem(storageKey)

    try {
      initial = restore(raw)
    } catch {
      canWrite = false
      notice = 'Cannot load the saved record. Original retained.'
    }
  } catch {
    canWrite = false
    notice = 'Storage unavailable. Download before leaving.'
  }

  let current = initial
  let id = '',
    redo = 0
  const type = 'household-card'

  core.defineUIProperty(planKey, {
    defaultValue: { book: initial, undo: false, redo: false, notice }
  })
  core.definePropertyComponent({ type, defaults: { records: initial } })
  core.defineComponent({
    type,
    idPrefix: 'card',
    namePrefix: 'Card',
    properties: [{ name: 'records', type, defaultValue: initial }],

    renderStrategy: () => undefined
  })

  const read = () => {
    const key = core.getElementData(id)?.props?.records
    const property = key && getPropertyComponentAccessor().getPropertyById(key)

    if (!property) {
      throw new Error('Missing household component')
    }

    return (property.save() as unknown as { records: Book }).records
  }

  function publish() {
    const book = read()

    current = book

    if (canWrite) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(book))
        notice = ''
      } catch {
        notice = 'Storage unavailable. Download before leaving.'
      }
    }

    core.setUIProperty(planKey, {
      book,
      undo: core.getUndoHistoryDepth() > 0,
      redo: redo > 0,
      notice
    })
    onChange()
  }

  const serialized = (act: () => Promise<void>) =>
    core
      .getSessionManager()
      .runAfterCancellingActiveSessions(
        () => core.getSystemContextSnapshot(),
        act,
        'family.edit'
      )

  const { api } = core.defineFeature('family.edit', undefined, {
    priority: 40,
    exclusive: true,
    api: {
      edit(index: number, patch: Partial<Plan>) {
        return serialized(async () => {
          const records = updatePlan(read(), index, patch)

          core.runTransaction(() =>
            core.updateElementProperties([
              { elementId: id, values: { records } }
            ])
          )
          redo = 0
          publish()
        })
      },

      history(forward: boolean) {
        return serialized(async () => {
          if (forward && redo) {
            await redoWithRenderPolicy({ mode: 'atomic' })
            redo--
          } else if (!forward && core.getUndoHistoryDepth()) {
            await undoWithRenderPolicy({ mode: 'atomic' })
            redo++
          }

          publish()
        })
      }
    }
  })

  return {
    api,

    destination(site: number) {
      const value = current[site].gathering

      return value === 'Pick a place' ? ('auto' as const) : value
    },

    initialize() {
      core.sceneTreeInit()
      core.runTransaction(() => {
        id = core.createElement(
          { type, records: initial, x: 0, y: 0, visible: false },
          undefined,
          undefined,
          { undoable: false }
        )
      })
    }
  }
}
