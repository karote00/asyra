import type { Core } from '@asyra/core'
import { SharedDataChannelNames } from '@asyra/utils'

/** Local snapshots belong to completed actions, not live collaboration deltas. */
export function observeDocumentCommits(core: Core, committed: () => void) {
  const pending = new Set<number>()
  let terminal: { id: number; committed: boolean } | undefined
  let captured: number | undefined

  const settle = () => {
    if (!terminal || !pending.delete(terminal.id)) {
      return
    }

    if (terminal.committed && captured !== terminal.id) {
      captured = terminal.id
      committed()
    }
  }

  const publication = core.subscribeToSharedPublication((value) => {
    if (
      value.slices.some((slice) =>
        slice.batches.some(
          (batch) =>
            batch.channel === SharedDataChannelNames.PROPS ||
            batch.channel === SharedDataChannelNames.SCENE_TREE
        )
      )
    ) {
      pending.add(value.transactionId)
      settle()
    }
  })
  const status = core.subscribeToTransactionStatus((value) => {
    if (
      !['committed', 'rolled-back', 'discarded', 'rollback-failed'].includes(
        value.status
      )
    ) {
      return
    }

    terminal = {
      id: value.transactionId,
      committed: value.status === 'committed'
    }
    settle()
  })

  return () => {
    publication()
    status()
    pending.clear()
    terminal = undefined
    captured = undefined
  }
}
