import type { WorkspaceTools } from '../types/editor.js'

import type { LocalSaveState } from '../types/workspace-tools.js'

type Session = Pick<WorkspaceTools, 'save' | 'common'>

export async function openLocalDocument(key: string) {
  const { createDocumentStore } = await import('../document-store.js')
  const store = await createDocumentStore(key)
  let writes = Promise.resolve()
  let revision = 0
  let clearing = false
  let state: LocalSaveState = 'saved'
  const listeners = new Set<(state: LocalSaveState) => void>()

  function publish(next: LocalSaveState) {
    if (state === next) {
      return
    }

    state = next
    for (const listener of [...listeners]) {
      if (!listeners.has(listener)) {
        continue
      }

      try {
        listener(next)
      } catch (error) {
        globalThis.reportError(error)
      }
    }
  }

  function write(operation: () => Promise<void>) {
    const version = ++revision

    // IndexedDB orders transactions on the same store. Submit every snapshot
    // before navigation, even while an earlier completion event is pending.
    writes = operation().then(
      () => {
        if (version === revision) {
          publish('saved')
        }
      },
      (error) => {
        if (version === revision) {
          publish('failed')
        }

        throw error
      }
    )
    const completion = writes

    publish('saving')

    return completion
  }

  function save(session: Session) {
    clearing = false
    const snapshot = session.save()

    return write(() => snapshot.then(store.save))
  }

  function clear() {
    clearing = true

    // Enter the same microtask queue as snapshots captured in the calling turn.
    return write(() => Promise.resolve().then(store.clear))
  }

  let legacy: string | null = null

  return {
    async read(): Promise<unknown> {
      const saved = await store.load()

      if (saved !== null) {
        return saved
      }

      try {
        legacy = globalThis.localStorage.getItem(key)
      } catch (error) {
        if (!(
          error instanceof DOMException && error.name === 'SecurityError'
        )) {
          throw error
        }
      }

      return legacy === null ? undefined : JSON.parse(legacy)
    },

    // Only migrate a legacy snapshot after the workspace successfully loads it.
    async migrate(session: Session) {
      if (legacy !== null) {
        if (!(await store.importIfAbsent(await session.save()))) {
          throw new Error(
            'Board changed during migration. Reopen it to load the stored document.'
          )
        }

        if (globalThis.localStorage.getItem(key) === legacy) {
          globalThis.localStorage.removeItem(key)
        }

        legacy = null
      }
    },

    clear,

    observe(listener: (value: LocalSaveState) => void) {
      const notify = (value: LocalSaveState) => listener(value)

      listeners.add(notify)
      try {
        notify(state)
      } catch (error) {
        listeners.delete(notify)
        throw error
      }

      return () => listeners.delete(notify)
    },

    retry(session: Session) {
      if (state !== 'failed') {
        return writes
      }

      return clearing ? clear() : save(session)
    },

    async close() {
      try {
        await writes
      } finally {
        listeners.clear()
        store.close()
      }
    },

    bind(session: Session, lifetime: AbortSignal) {
      let pending = false

      const flush = () => {
        if (!pending) {
          return
        }

        pending = false
        void save(session).catch(() => undefined)
      }

      const stop = session.common.transaction.subscribeToTransactionStatus(
        (event) => {
          if (event.status !== 'committed' || !event.changeCount || pending) {
            return
          }

          pending = true
          globalThis.queueMicrotask(flush)
        }
      )

      lifetime.addEventListener(
        'abort',
        () => {
          stop()
          flush()
        },
        { once: true }
      )
    }
  }
}
