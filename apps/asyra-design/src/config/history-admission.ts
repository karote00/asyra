import core from '../contexts'

export const canReplayHistory = () => !core.isInUndoRedo()
