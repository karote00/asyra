import { useCallback, useSyncExternalStore } from 'react'
import type { PropertyValue } from '@asyra/ui-context'
import core from '../contexts'

export function useProperty<T extends PropertyValue>(
  key: string,
  fallback?: T
): T {
  const subscribe = useCallback(
    (notify: () => void) => {
      const subscription = core.getUIPropertySubject<T>(key)?.subscribe(notify)

      return () => subscription?.unsubscribe()
    },
    [key]
  )

  const getSnapshot = () => {
    const value = core.getUIProperty<T>(key)

    return (value === undefined ? fallback : value) as T
  }

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
