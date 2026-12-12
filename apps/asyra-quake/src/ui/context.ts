import core from '@asyra/core'
import {
  createContext,
  useCallback,
  useContext,
  useSyncExternalStore
} from 'react'
import { keys, type Ops } from '../runtime/start'
import { defaults } from '../domain/model'
import type { Paths } from '../domain/routes'
import type { Damage } from '../domain/district'
import { linkAt } from '../domain/communications'
export const controls = createContext<Ops | undefined>(undefined)
export const initialHome =
  new URLSearchParams(location.search).get('mode') === 'home'

export const useOps = () => useContext(controls)

export function useValue<T>(key: string, initial: T): T {
  const ops = useOps()
  const subscribe = useCallback(
    (notify: () => void) =>
      ops ? core.onUIPropertyChange(key, notify) : () => undefined,
    [key, ops]
  )
  const read = useCallback(
    () => (ops ? (core.getUIProperty(key) as T) : undefined),
    [ops, key]
  )

  return useSyncExternalStore(subscribe, read) ?? initial
}

const selection = defaults()
const empty: {
  network: ReturnType<typeof linkAt>
  stage: number
  paths: Paths
  condition: Damage
  shaking: boolean
  basePeak: number
  retroPeak: number
} = {
  network: linkAt(-15, true),
  stage: 0,
  paths: { blocked: [false, false], route: undefined },
  condition: 'intact',
  shaking: false,
  basePeak: 0,
  retroPeak: 0
}

export const useSummary = () => useValue(keys.summary, empty)

export const useChoice = () => useValue(keys.choice, selection)

export const useHome = () => useValue(keys.home, initialHome)

export const useTime = () => useValue(keys.time, -15)

export const useSpeed = () => useValue<number>(keys.speed, 0)
