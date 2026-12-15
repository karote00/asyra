import { newChecks } from './checks'
import { newDossier, validDossier } from './dossier'
import { newProgram, validProgram } from './program'
import { emptyMeeting } from './agreement'

export function blank() {
  return {
    meeting: emptyMeeting(),
    program: newProgram(),
    dossier: newDossier(),
    checks: newChecks()
  }
}

export type Book = ReturnType<typeof blank>
export const storageKey = 'quake.practice.device.v1'

function shape(value: unknown, example: unknown): boolean {
  if (typeof example === 'string') {
    return typeof value === 'string' && value.length <= 1000
  }

  if (typeof example === 'number') {
    return Number.isSafeInteger(value) && Number(value) >= 0
  }

  if (typeof example === 'boolean') {
    return typeof value === 'boolean'
  }

  if (
    !value ||
    !example ||
    typeof value !== 'object' ||
    typeof example !== 'object' ||
    Array.isArray(value) !== Array.isArray(example)
  ) {
    return false
  }

  const schema = Object.entries(example)

  return (
    Object.keys(value).length === schema.length &&
    schema.every(
      ([key, item]) =>
        Object.hasOwn(value, key) && shape(Reflect.get(value, key), item)
    )
  )
}

export function decode(raw: string): Book {
  if (raw.length > 250000) {
    throw Error('Invalid exercise size')
  }

  const parsed = JSON.parse(raw)

  if (!shape(parsed, blank())) {
    throw Error('Invalid exercise document')
  }

  const data = parsed as Book

  if (!validProgram(data.program)) {
    throw Error('Invalid participation data')
  }

  if (!validDossier(data.dossier)) {
    throw Error('Invalid report reference')
  }

  const m = data.meeting

  if (
    m.issued > m.revision ||
    (m.practiced && !m.checked) ||
    (m.checked && !m.place)
  ) {
    throw Error('Invalid exercise state')
  }

  return data
}

export type Device = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function readDevice(device: () => Device) {
  try {
    const raw = device().getItem(storageKey)

    if (raw !== null) {
      return { book: decode(raw), mode: 'device' as const }
    }

    return { book: blank(), mode: 'session' as const }
  } catch {
    return { book: blank(), mode: 'protected' as const }
  }
}
