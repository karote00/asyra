import { transactionApis } from '../common-apis'

export interface PaintInteraction<Patch> {
  update(patch: Patch): void
  end(): void
}

// A panel gesture spans DOM input events outside the canvas session manager.
export function startPaintInteraction<Patch extends object>(
  preview: (patch: Patch) => void,
  commit: (patch: Patch) => void,
  restore: () => void
): PaintInteraction<Patch> {
  let latest: Patch | undefined
  let active = true

  transactionApis.startTransaction()

  const abort = () => {
    active = false
    try {
      transactionApis.rollbackTransaction()
    } finally {
      restore()
    }
  }

  return {
    update(patch) {
      if (!active || !Object.keys(patch).length) {
        return
      }

      try {
        preview(patch)
        latest = latest ? Object.assign(latest, patch) : { ...patch }
      } catch (error) {
        abort()
        throw error
      }
    },

    end() {
      if (!active) {
        return
      }

      active = false
      try {
        if (latest) {
          commit(latest)
        }
      } catch (error) {
        abort()
        throw error
      }

      try {
        transactionApis.endTransaction()
      } catch (error) {
        restore()
        throw error
      }
    }
  }
}
