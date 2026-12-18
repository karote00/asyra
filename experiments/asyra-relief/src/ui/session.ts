import {
  createContext,
  useCallback,
  useContext,
  useSyncExternalStore
} from 'react'
import core from '@asyra/core'
import type { Commands } from '../runtime/console'
import type { Exercise } from '../domain/exercises'

export interface Session {
  exercise: Exercise
  commands?: Commands
  adding: boolean
  draft: (on: boolean) => void
  report: string | null
  open: (id: string | null) => void
}
export const Desk = createContext<Session | null>(null)

export function useDesk() {
  const desk = useContext(Desk)

  if (!desk) {
    throw new Error('Missing console')
  }

  return desk
}

export function useValue<T>(key: string, initial: T): T {
  const { commands } = useDesk()
  const subscribe = useCallback(
    (notify: () => void) =>
      commands ? core.onUIPropertyChange(key, notify) : () => undefined,
    [commands, key]
  )
  const read = useCallback(
    () => (commands ? (core.getUIProperty(key) as T) : undefined),
    [commands, key]
  )

  return useSyncExternalStore(subscribe, read) ?? initial
}
