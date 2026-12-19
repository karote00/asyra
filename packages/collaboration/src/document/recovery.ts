import type {
  CollaborationDebugHandle,
  CollaborationSessionState
} from './session.js'

// A failure can reach subscribers before the controller finishes isolating
// the draft. The status indicator and retry action must agree throughout.
export function needsRecovery(
  state: Pick<CollaborationSessionState, 'sync' | 'recoveryAvailable'>
) {
  return (
    state.recoveryAvailable === true ||
    state.sync === 'storage-failed' ||
    state.sync === 'conflicted'
  )
}

/** A fresh bootstrap may replace the draft only after its edits are durable. */
export async function retrySaving({
  session,
  reopen
}: {
  session: Pick<
    CollaborationDebugHandle,
    'prepareRecovery' | 'whenIdle' | 'hasUnpersistedChanges'
  >
  reopen: () => void | Promise<void>
}) {
  await session.prepareRecovery()
  await session.whenIdle()
  if (session.hasUnpersistedChanges()) {
    throw new Error(
      'Keep this tab open. Some changes have not been stored yet.'
    )
  }

  await reopen()
}
