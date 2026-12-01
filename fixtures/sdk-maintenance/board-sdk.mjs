import { archiveTarget } from './archive-target.mjs'

export function openBoards() {
  let active

  function openBoard() {
    const ticket = { archived: false, priority: 'low', reason: '' }
    const editor = {
      read: () => ({ ...ticket }),

      edit: (fields) => Object.assign(ticket, fields),

      archive: () => archiveTarget(editor, active).edit({ archived: true }),

      prioritize: () => active.edit({ priority: 'high' })
    }

    active = editor

    return editor
  }

  return [openBoard(), openBoard()]
}
