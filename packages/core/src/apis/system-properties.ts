import type { SystemContext } from '@asyra/system-context'
import type { SystemManagedPropertyAPIs } from '../types/system-properties.js'

export const createSystemPropertyAPIs = (
  systemContext: SystemContext
): SystemManagedPropertyAPIs => {
  const registerSystemProperty: SystemContext['registerProperty'] = (
    key,
    defaultValue,
    options
  ) => systemContext.registerProperty(key, defaultValue, options)

  return {
    defineSystemProperty: registerSystemProperty,
    registerSystemProperty,

    getSystemProperty: <T>(key: string) =>
      systemContext.getManagedProperty<T>(key),

    setSystemProperty: (key, value) =>
      systemContext.setManagedProperty(key, value),

    getSystemPropertyObservable: <T>(key: string) =>
      systemContext.getManagedPropertyObservable<T>(key),

    hasSystemProperty: (key) => systemContext.hasManagedProperty(key),

    unregisterSystemProperty: (key) => systemContext.unregisterProperty(key)
  }
}
