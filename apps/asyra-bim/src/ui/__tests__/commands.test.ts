import { expect, it } from 'vitest'
import { EditorCommands, keyboardCommand } from '../commands.js'

it('advertised commands match both supported primary modifiers', () => {
  for (const command of EditorCommands) {
    for (const platform of ['mac', 'other']) {
      expect(
        keyboardCommand(command.keys[0], {
          ctrl: command.mod && platform === 'other',
          meta: command.mod && platform === 'mac',
          alt: false,
          shift: command.shift
        })
      ).toBe(command.id)
    }
  }
})

it('rejects conflicting modifiers and retains explicit platform aliases', () => {
  expect(
    keyboardCommand('KeyZ', {
      ctrl: true,
      meta: true,
      alt: false,
      shift: false
    })
  ).toBeUndefined()
  expect(
    keyboardCommand('KeyZ', {
      ctrl: false,
      meta: true,
      alt: true,
      shift: false
    })
  ).toBeUndefined()
  expect(
    keyboardCommand('Home', {
      ctrl: false,
      meta: false,
      alt: false,
      shift: false
    })
  ).toBe('fit')
  expect(
    keyboardCommand('KeyY', {
      ctrl: true,
      meta: false,
      alt: false,
      shift: false
    })
  ).toBe('redo')
})
