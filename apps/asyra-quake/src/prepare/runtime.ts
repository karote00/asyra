import core, { runTransaction } from '@asyra/core'
import { useSyncExternalStore } from 'react'
import { blank, readDevice, storageKey, type Book } from './record'

const key = 'preparedness.workbook'

type Mode = 'session' | 'device' | 'protected' | 'failed' | 'eraseFailed'
interface Snapshot extends Record<string, unknown> {
  book: Book
  mode: Mode
  generation: number
}

const read = () => {
  const value = core.getUIProperty<Snapshot>(key)

  if (!value) {
    throw Error('Missing workbook')
  }

  return value
}

const subscribe = (notify: () => void) => core.onUIPropertyChange(key, notify)

const device = () => window.localStorage

const initial = readDevice(device)

core.defineUIProperty(key, { defaultValue: { ...initial, generation: 0 } })

function publish(snapshot: Snapshot) {
  runTransaction(() => core.setUIProperty(key, snapshot))
}

function save(book: Book): Mode {
  try {
    device().setItem(storageKey, JSON.stringify(book))

    return 'device'
  } catch {
    return 'failed'
  }
}

const feature = core.defineFeature('preparedness.edit', undefined, {
  priority: 40,
  exclusive: true,
  api: {
    change(reduce: (book: Book) => Book) {
      const current = read()
      const book = reduce(current.book)

      if (book === current.book) {
        return
      }

      const mode = current.mode === 'device' ? save(book) : current.mode

      publish({ ...current, book, mode })
    },

    keep() {
      const current = read()

      if (current.mode === 'protected' || current.mode === 'eraseFailed') {
        return
      }

      publish({ ...current, mode: save(current.book) })
    },

    reconcile() {
      const current = read()

      if (current.mode === 'session') {
        return
      }

      const next = readDevice(device)

      if (next.mode === 'protected') {
        publish({ ...current, mode: 'protected' })

        return
      }

      if (next.mode === 'device' && current.mode !== 'device') {
        return
      }

      publish({ ...next, generation: current.generation + 1 })
    },

    erase() {
      const current = read()

      try {
        device().removeItem(storageKey)
      } catch {
        publish({ ...current, mode: 'eraseFailed' })

        return false
      }

      publish({
        mode: 'session',
        book: blank(),
        generation: current.generation + 1
      })

      return true
    }
  }
})
export const commands = feature.api

// One runtime per document. On a restored tab, recheck the device record even
// if the page was frozen while a different tab cleared the shared device.
window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) {
    commands.reconcile()
  }
})
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    commands.reconcile()
  }
})

export function usePart<K extends keyof Book>(part: K) {
  return useSyncExternalStore(subscribe, () => read().book[part])
}

export function useStatus<K extends 'mode' | 'generation'>(part: K) {
  return useSyncExternalStore(subscribe, () => read()[part])
}

export function change<K extends keyof Book>(
  part: K,
  fn: (value: Book[K]) => Book[K]
) {
  commands.change((book) => {
    const value = fn(book[part])

    return value === book[part] ? book : { ...book, [part]: value }
  })
}
