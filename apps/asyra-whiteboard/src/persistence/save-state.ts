export type SaveLocation = 'device' | 'host'
export type SaveState =
  | { phase: 'opening' | 'temporary' | 'saved' }
  | { phase: 'saving'; error?: string }
  | { phase: 'error'; error: string }

export function saveStatusMessage(state: SaveState, location: SaveLocation) {
  switch (state.phase) {
    case 'opening':
      return 'Opening…'
    case 'temporary':
      return 'Temporary board'
    case 'saving':
      return 'Saving…'
    case 'error':
      return `Not saved: ${state.error}`
    case 'saved':
      return location === 'host' ? 'Saved' : 'Saved locally'
  }
}
