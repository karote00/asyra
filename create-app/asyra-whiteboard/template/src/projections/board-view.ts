import type { Core } from '@asyra/core'
import { PresetSystemPropertyKeys as Keys } from '@asyra/preset'
import type { ViewState } from '../controllers/board'
import {
  PREVIEW_PROPERTY,
  PAN_PROPERTY,
  DRAFT_PROPERTY,
  STATUS_PROPERTY
} from '../config/system-properties'
import { createSelectionView } from './selection'

interface Source<T> {
  getValue(): T
  subscribe(notify: () => void): { unsubscribe(): void }
}

function required<T>(source: Source<T> | undefined) {
  if (!source) {
    throw new Error('Missing board view property')
  }

  return source
}

export function createBoardView(core: Core) {
  const sources: { [K in keyof ViewState]: Source<ViewState[K]> } = {
    tool: required(
      core.getUIPropertySubject<ViewState['tool']>(Keys.PRIMARY_TOOL)
    ),
    panning: required(core.getSystemPropertyObservable<boolean>(PAN_PROPERTY)),
    selected: createSelectionView(core),
    zoom: required(core.getUIPropertySubject<number>(Keys.ZOOM)),
    camera: required(
      core.getSystemPropertyObservable<ViewState['camera']>(
        Keys.VIEWPORT_POSITION
      )
    ),
    preview: required(
      core.getSystemPropertyObservable<ViewState['preview']>(PREVIEW_PROPERTY)
    ),
    draft: required(
      core.getUIPropertySubject<ViewState['draft']>(DRAFT_PROPERTY)
    ),
    status: required(core.getUIPropertySubject<string>(STATUS_PROPERTY))
  }
  const subscriptions = new Set<{ unsubscribe(): void }>()

  return {
    get<K extends keyof ViewState>(key: K): ViewState[K] {
      return sources[key].getValue()
    },

    set<K extends 'tool' | 'panning' | 'preview' | 'status' | 'draft'>(
      key: K,
      value: ViewState[K]
    ) {
      switch (key) {
        case 'tool':
          core.setSystemProperty(Keys.PRIMARY_TOOL, value)
          break
        case 'panning':
          core.setSystemProperty(PAN_PROPERTY, value)
          break
        case 'preview':
          core.setSystemProperty(PREVIEW_PROPERTY, value)
          break
        case 'draft':
          core.setUIProperty(DRAFT_PROPERTY, value)
          break
        case 'status':
          core.setUIProperty(STATUS_PROPERTY, value)
          break
      }
    },

    subscribe(key: keyof ViewState, notify: () => void) {
      const source = sources[key]
      let previous = source.getValue()
      const subscription = source.subscribe(() => {
        const next = source.getValue()

        if (!Object.is(previous, next)) {
          previous = next
          notify()
        }
      })

      subscriptions.add(subscription)

      return () => {
        subscriptions.delete(subscription)
        subscription.unsubscribe()
      }
    },

    dispose() {
      subscriptions.forEach((subscription) => subscription.unsubscribe())
      subscriptions.clear()
    }
  }
}
