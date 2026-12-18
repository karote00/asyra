import { emptyLog, hydrate, type Logbook } from '../domain/logbook'
import type { Exercise } from '../domain/exercises'

export function tabStorage(exercise: Exercise) {
  const key = 'exercise.log.v1.' + exercise.id
  let canSave = true
  const unavailable = 'Tab storage unavailable. Export this log before leaving.'

  return {
    read() {
      let value: string | null

      try {
        value = sessionStorage.getItem(key)
      } catch {
        canSave = false

        return { initial: emptyLog(), notice: unavailable }
      }

      if (value === null) {
        return { initial: emptyLog(), notice: '' }
      }

      try {
        return { initial: hydrate(exercise, value), notice: '' }
      } catch {
        canSave = false
        throw new Error(
          'Cannot open this tab’s exercise log. The original data has been preserved.'
        )
      }
    },

    save(book: Logbook) {
      if (!canSave) {
        return unavailable
      }

      try {
        sessionStorage.setItem(
          key,
          JSON.stringify({ version: 1, scenario: exercise.id, ...book })
        )

        return ''
      } catch {
        return unavailable
      }
    }
  }
}
