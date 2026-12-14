import core from '@asyra/core'

/** One read model per Core lifetime. React reads its initial value synchronously. */
export function definePresentation<T extends Record<string, unknown>>(
  key: string,
  initial: T
) {
  const owner = core

  owner.defineUIProperty(key, { defaultValue: initial })

  const getSnapshot = () => {
    const value = owner.getUIProperty<T>(key)

    if (!value) {
      throw new Error('Presentation disposed')
    }

    return value
  }

  return {
    getSnapshot,

    publish: (value: T) => owner.setUIProperty(key, value),

    subscribe: (changed: () => void) => {
      let previous = getSnapshot()

      return owner.onUIPropertyChange<T>(key, (value) => {
        if (previous !== value) {
          previous = value
          changed()
        }
      })
    }
  }
}
