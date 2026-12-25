import type { Core } from '@asyra/core'
import type { SharedPublication } from '@asyra/factory'
import { StaleDocumentError, type DocumentStorage } from './browser-storage.js'
import { MemberKeys } from '../domain/member.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import { admitDocument, serializeDocument } from './document.js'

export function createDocumentStorage(
  core: Core,
  model: MemberGeometry,
  storage: DocumentStorage | null,
  alive: () => boolean,
  revision: () => number,
  acknowledge: (revision: number) => void,
  afterLoad: () => void
) {
  let queue: Promise<void> = Promise.resolve()

  const preflight = (
    serialized: string,
    tail?: readonly SharedPublication[]
  ) => {
    if (!alive()) {
      throw new Error('Document session is closed')
    }

    const admitted = admitDocument(serialized, model, tail)
    const diagnostics = core.preflightLoad(admitted.core)

    if (diagnostics.length) {
      throw new Error(diagnostics.map((d) => d.message).join('; '))
    }

    return admitted
  }

  return {
    preflight,

    append(publication: SharedPublication): Promise<void> {
      if (!alive()) {
        return Promise.reject(new Error('Document session is closed'))
      }

      if (!storage?.append || !storage.read) {
        // Host-supplied snapshot stores explicitly own whole-file persistence.
        return this.save()
      }

      const captured = revision()
      const append = storage.append.bind(storage)

      // Do not skip a failed prefix. An explicit checkpoint captures all
      // pending changes and atomically supersedes the blocked sequence.
      queue = queue.then(async () => {
        await append(MemberKeys.storage, publication)
        if (alive()) {
          acknowledge(captured)
        }
      })

      return queue
    },

    fail(error: Error) {
      queue = queue.then(() => {
        throw error
      })

      return queue
    },

    save(): Promise<void> {
      if (!alive()) {
        return Promise.reject(new Error('Document session is closed'))
      }

      if (!storage) {
        return Promise.reject(new Error('Local storage is disabled'))
      }

      const captured = revision()
      // Core captures synchronously in this calling turn; serialize writes, not captures.
      const snapshot = core.save().then(serializeDocument)

      void snapshot.catch(() => undefined)
      const write = queue
        .catch(() => undefined)
        .then(async () => {
          await storage.setItem(MemberKeys.storage, await snapshot)
          if (alive()) {
            acknowledge(captured)
          }
        })

      queue = write

      return write
    },

    settled: () => queue.catch(() => undefined),

    async restore(): Promise<boolean> {
      const { checkpoint: serialized, tail } = storage?.read
        ? await storage.read(MemberKeys.storage)
        : { checkpoint: await storage?.getItem(MemberKeys.storage), tail: [] }

      if (serialized == null || !alive()) {
        return false
      }

      this.load(serialized, true, tail)

      return true
    },

    async reopen(): Promise<void> {
      const pending = queue

      await pending.catch((error) => {
        if (!(error instanceof StaleDocumentError)) {
          throw error
        }
      })
      if (!(await this.restore())) {
        throw new Error('No saved model on this browser')
      }

      if (queue === pending) {
        queue = Promise.resolve()
      }
    },

    load(
      serialized: string,
      alreadyStored = false,
      tail?: readonly SharedPublication[]
    ): void {
      const admitted = preflight(serialized, tail)

      model.reset()
      core.load(admitted.core)
      model.hierarchy.reset()
      afterLoad()
      if (alreadyStored) {
        acknowledge(revision())
      }
    }
  }
}
