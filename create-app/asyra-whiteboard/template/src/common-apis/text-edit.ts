import type { createSession } from '../init/session'

export interface TextDraft extends Record<string, unknown> {
  id: string
  text: string
  baseline: string
  error?: string
}

/** Native text stays transient until one finite command accepts the full draft. */
export function createTextEditing(
  session: ReturnType<typeof createSession>,
  publish: (draft: TextDraft | null) => void
) {
  let current: TextDraft | null = null
  let release: (() => void) | undefined
  let finishing = false

  function problem() {
    if (session.readOnly) {
      return 'This board is read-only. Copy your draft before closing.'
    }

    if (
      current &&
      session.projection.get(current.id)?.text !== current.baseline
    ) {
      return 'This text changed or is unavailable. Copy your draft before closing.'
    }
  }

  function cancel() {
    const id = current?.id

    release?.()
    release = undefined
    current = null
    if (id && session.core.getRuntimeState() === 'active') {
      session.projection.setTextDraft(id, undefined)
      publish(null)
    }
  }

  function finish() {
    if (!current) {
      return true
    }

    try {
      const error = problem()

      if (error) {
        throw new Error(error)
      }

      finishing = true
      if (current.text !== current.baseline) {
        session.commands.update([current.id], { text: current.text })
      }

      cancel()

      return true
    } catch (error) {
      current = {
        ...current,
        error: error instanceof Error ? error.message : String(error)
      }
      publish(current)

      return false
    } finally {
      finishing = false
    }
  }

  return {
    begin(id: string) {
      if (current?.id === id || session.readOnly) {
        return
      }

      if (current && !finish()) {
        return
      }

      const node = session.projection.get(id)

      if (!node || node.kind === 'group') {
        return
      }

      current = { id, text: node.text, baseline: node.text }
      session.projection.setTextDraft(id, node.text)
      release = session.projection.subscribe(id, () => {
        const error = problem()

        if (!finishing && current && error && current.error !== error) {
          current = { ...current, error }
          publish(current)
        }
      })
      publish(current)
    },

    update(text: string) {
      if (!current || current.text === text) {
        return
      }

      current = { ...current, text, error: problem() }
      session.projection.setTextDraft(current.id, text)
      publish(current)
    },

    finish,
    cancel
  }
}
