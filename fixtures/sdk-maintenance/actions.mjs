export function archive(editor, reason) {
  if (!reason.trim()) {
    throw new Error('Enter an archive reason')
  }

  editor.edit({ reason })
  editor.archive()
}

export function prioritize(editor) {
  // The SDK priority shortcut used to change the active board.
  editor.edit({ priority: 'high' })
}
