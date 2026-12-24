import type {
  EvnetOptions,
  PropertyComponentInstanceDataTypes,
  PropertyComponentInstanceTypes
} from '@asyra/utils'
import type { PropsManager } from './props-manager.js'

interface UpdatePropertyChangePayload {
  id: string
  key: keyof PropertyComponentInstanceDataTypes
  after: PropertyComponentInstanceDataTypes[keyof PropertyComponentInstanceDataTypes]
}

export const isUpdatePropertyChangePayload = (
  payload: unknown
): payload is UpdatePropertyChangePayload =>
  typeof payload === 'object' &&
  payload !== null &&
  'id' in payload &&
  typeof payload.id === 'string' &&
  'key' in payload &&
  typeof payload.key === 'string' &&
  'after' in payload

export interface PropertyFieldEvent {
  readonly payload: unknown
  readonly options?: EvnetOptions
}

export function setPropertyField(
  component: PropertyComponentInstanceTypes,
  key: string,
  value: unknown,
  options?: EvnetOptions
) {
  const name = key as keyof PropertyComponentInstanceDataTypes
  const data = value as PropertyComponentInstanceDataTypes[typeof name]

  if (options) {
    component.set(name, data, options)

    return
  }

  component.set(name, data)
}

export function applyPropertyFields(
  manager: PropsManager,
  events: readonly PropertyFieldEvent[]
) {
  let lastId: string | undefined
  let lastRevision: number | undefined
  let component: PropertyComponentInstanceTypes | undefined

  for (const { payload, options } of events) {
    if (!isUpdatePropertyChangePayload(payload) || 'layer' in payload) {
      throw new Error('Expected a field replay')
    }

    const { id, key, after } = payload
    // A setter can change membership or dispatch a nested batch.
    const revision = manager.activeMembershipRevision

    if (
      !component ||
      id !== lastId ||
      revision === undefined ||
      revision !== lastRevision
    ) {
      component = manager.getPropertyById(id)
      lastId = id
      lastRevision = revision
    }

    if (component) {
      setPropertyField(component, key, after, options)
    }
  }
}
