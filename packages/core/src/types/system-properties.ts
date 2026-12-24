import type { SystemContext } from '@asyra/system-context'
import type { BehaviorSubject } from 'rxjs'

export interface SystemManagedPropertyAPIs {
  defineSystemProperty: SystemContext['registerProperty']
  registerSystemProperty: SystemContext['registerProperty']
  getSystemProperty: <T>(key: string) => T | undefined
  setSystemProperty: <T>(key: string, value: T) => void
  getSystemPropertyObservable: <T>(
    key: string
  ) => BehaviorSubject<T> | undefined
  hasSystemProperty: (key: string) => boolean
  unregisterSystemProperty: (key: string) => boolean
}
