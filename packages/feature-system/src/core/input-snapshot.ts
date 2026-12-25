import type {
  RawInputEvent,
  SystemContextSnapshot,
  SystemContextSnapshotWithDetail
} from '@asyra/utils'
import type { SystemContextLike } from '../types/core-packages.js'

/** These are the mapped input fields in SystemContextSnapshot. Tools,
 * permissions, selection and viewport state belong to execution. */
const sampleKeys = [
  'mousePosition',
  'mouseDragStart',
  'mouseDelta',
  'mouseButton',
  'mouseDown',
  'mouseDragging',
  'keyShift',
  'keyCtrl',
  'keyAlt',
  'keyMeta'
] as const

const mappedKeys: ReadonlySet<string> = new Set(sampleKeys)

type Sample = Partial<Pick<SystemContextSnapshot, (typeof sampleKeys)[number]>>

function readSample(
  read: (key: (typeof sampleKeys)[number]) => unknown
): Sample {
  const sample: Record<string, unknown> = {}

  for (const key of sampleKeys) {
    const value = read(key)

    // Absence is also part of the sample, for example before the first press.
    sample[key] = value && typeof value === 'object' ? { ...value } : value
  }

  return sample
}

// Plain command data belongs to the event. Opaque handles (including DOM
// targets and AbortSignals) retain their identity.
function copyData<T>(value: T, copies = new WeakMap<object, unknown>()): T {
  if (value === null || typeof value !== 'object') {
    return value
  }

  const array = Array.isArray(value)
  const proto = Object.getPrototypeOf(value)

  if (!array && proto !== Object.prototype && proto !== null) {
    return value
  }

  if (copies.has(value)) {
    return copies.get(value) as T
  }

  const result = array ? [...value] : { ...value }

  copies.set(value, result)
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== null && typeof entry === 'object') {
      Reflect.set(result, key, copyData(entry, copies))
    }
  }

  return result as T
}

function captureMappedInput(context: SystemContextLike) {
  return context.getManagedProperty
    ? readSample((key) => context.getManagedProperty?.(key))
    : undefined
}

function readLiveContext(context: SystemContextLike, mapped?: Sample) {
  return mapped
    ? context.getSystemContextSnapshot?.(mappedKeys)
    : context.getSystemContextSnapshot?.()
}

type SnapshotReader = () => SystemContextSnapshotWithDetail

/** Direct lifecycle callers already own a snapshot. Bound input captures
 * its event synchronously once the registry has admitted it. */
export type SnapshotSource =
  | SnapshotReader
  | {
      capture: () => SnapshotReader
      onCancel?: RawInputEvent['onPointerCancel']
    }

export function prepareSnapshot(source: SnapshotSource): SnapshotReader {
  return typeof source === 'function' ? source : source.capture()
}

/** Even a receipt-time failure must settle behind the start that owns this phase. */
export function preparePhaseSnapshot(source: SnapshotSource): SnapshotReader {
  try {
    return prepareSnapshot(source)
  } catch (error) {
    return () => {
      throw error
    }
  }
}

/** Read only the mapped sample now. Materialize one shared context on dispatch. */
export function captureInput(context: SystemContextLike, raw: RawInputEvent) {
  const mapped = captureMappedInput(context)
  const inputEvent = {
    type: raw.type,
    keys: raw.keys?.slice(),
    modifiers: { ...raw.modifiers },
    pointer: { ...raw.pointer },
    ...(raw.keyboard && { keyboard: { ...raw.keyboard } })
  }
  const detail = raw.detail && copyData(raw.detail)

  return (): SystemContextSnapshotWithDetail =>
    ({
      ...(readLiveContext(context, mapped) ?? inputEvent),
      ...mapped,
      inputEvent,
      ...(detail && { detail })
    }) as SystemContextSnapshotWithDetail
}

export function captureRenderInput(
  context: SystemContextLike,
  payload: unknown,
  detail: unknown
) {
  const mapped = captureMappedInput(context)
  const captured = copyData(payload)
  const eventDetail =
    detail == null || detail === payload ? captured : copyData(detail)

  return (): SystemContextSnapshot =>
    ({
      ...readLiveContext(context, mapped),
      ...mapped,
      payload: captured,
      detail: eventDetail
    }) as SystemContextSnapshot
}

/** Direct callers provide the context. Cancellation replaces only its input. */
export function withLastInput(
  context: SystemContextSnapshot,
  previous: SystemContextSnapshotWithDetail
): SystemContextSnapshotWithDetail {
  return {
    ...context,
    ...readSample((key) => previous[key]),
    inputEvent: previous.inputEvent,
    detail: previous.detail
  }
}
