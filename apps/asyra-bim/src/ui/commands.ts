/** Command presentation and keyboard matching share one App-owned descriptor. */
export const EditorCommands = [
  {
    id: 'undo',
    label: 'Undo',
    shortcut: 'Mod+Z',
    keys: ['KeyZ'],
    mod: true,
    shift: false
  },
  {
    id: 'redo',
    label: 'Redo',
    shortcut: 'Mod+Shift+Z',
    keys: ['KeyZ'],
    mod: true,
    shift: true
  },
  {
    id: 'group',
    label: 'Group selection',
    shortcut: 'Mod+G',
    keys: ['KeyG'],
    mod: true,
    shift: false
  },
  {
    id: 'ungroup',
    label: 'Ungroup selection',
    shortcut: 'Mod+Shift+G',
    keys: ['KeyG'],
    mod: true,
    shift: true
  },
  {
    id: 'duplicate',
    label: 'Duplicate selection',
    shortcut: 'Mod+D',
    keys: ['KeyD'],
    mod: true,
    shift: false
  },
  {
    id: 'select-all',
    label: 'Select all',
    shortcut: 'Mod+A',
    keys: ['KeyA'],
    mod: true,
    shift: false
  },
  {
    id: 'component-beam',
    label: 'Beam parameters',
    shortcut: 'Mod+B',
    keys: ['KeyB'],
    mod: true,
    shift: false
  },
  {
    id: 'fit',
    label: 'Fit model and reset orientation',
    shortcut: 'Mod+1 / Home',
    keys: ['Digit1'],
    mod: true,
    shift: false
  },
  {
    id: 'focus',
    label: 'Focus selection',
    shortcut: 'F',
    keys: ['KeyF'],
    mod: false,
    shift: false
  },
  {
    id: 'delete',
    label: 'Delete selection',
    shortcut: 'Delete / Backspace',
    keys: ['Delete', 'Backspace'],
    mod: false,
    shift: false
  },
  {
    id: 'help',
    label: 'Navigation help',
    shortcut: '?',
    keys: ['Slash'],
    mod: false,
    shift: true
  },
  {
    id: 'retry-save',
    label: 'Retry saving',
    shortcut: 'Mod+S',
    keys: ['KeyS'],
    mod: true,
    shift: false
  }
] as const

export function keyboardCommand(
  code: string,
  modifiers: { ctrl: boolean; meta: boolean; alt: boolean; shift: boolean }
) {
  if (modifiers.alt || (modifiers.ctrl && modifiers.meta)) {
    return undefined
  }

  const primary = modifiers.ctrl !== modifiers.meta

  if (code === 'Home' && !primary && !modifiers.shift) {
    return 'fit'
  }

  if (code === 'KeyY' && modifiers.ctrl && !modifiers.shift) {
    return 'redo'
  }

  return EditorCommands.find(
    (entry) =>
      (entry.keys as readonly string[]).includes(code) &&
      entry.mod === primary &&
      entry.shift === modifiers.shift
  )?.id
}
