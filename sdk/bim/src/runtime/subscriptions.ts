import type { EmbeddedModel } from '../runtime.js'

/** Rebind only requested UI Context keys when the model session changes. */
export function subscriptions(
  current: () => EmbeddedModel | undefined,
  signal: AbortSignal
) {
  const observers = new Set<{
    attach(model: EmbeddedModel): () => void
    detach?: () => void
  }>()

  function detach() {
    for (const observer of observers) {
      observer.detach?.()
      observer.detach = undefined
    }
  }

  const observe: EmbeddedModel['observe'] = (key, receive) => {
    signal.throwIfAborted()
    const model = current()

    const attach = (target: EmbeddedModel) => target.observe(key, receive)

    const entry = { attach, detach: model ? attach(model) : undefined }

    observers.add(entry)

    return () => {
      if (observers.delete(entry)) {
        entry.detach?.()
      }
    }
  }

  return {
    observe,

    attach(model: EmbeddedModel) {
      for (const entry of [...observers]) {
        if (!observers.has(entry)) {
          continue
        }

        const release = entry.attach(model)

        if (observers.has(entry)) {
          entry.detach = release
        } else {
          release()
        }
      }
    },

    detach,

    clear() {
      detach()
      observers.clear()
    }
  }
}
