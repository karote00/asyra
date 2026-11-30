export function observableValue<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()

  return {
    get: () => value,

    set(next: T) {
      if (Object.is(value, next)) {
        return
      }

      value = next
      listeners.forEach((listener) => listener())
    },

    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },

    dispose() {
      listeners.clear()
    }
  }
}
