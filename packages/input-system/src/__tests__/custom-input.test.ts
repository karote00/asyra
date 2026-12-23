import { expect, it } from 'vitest'
import { InputType } from '@asyra/utils'
import { InputSystem } from '../input-system.js'

it('matches custom keyboard chords in press order and rechecks remaining keys on release', () => {
  const input = new InputSystem()
  const seen: string[] = []

  const send = (type: string, code: string) =>
    window.dispatchEvent(new KeyboardEvent(type, { code }))

  for (const keys of [['A'], ['A', 'B'], ['B', 'A']]) {
    const name = keys.join('.')

    input.registry.register(name, [{ type: InputType.KEYBOARD, keys }])
    input.on(name, (raw) => {
      seen.push(raw.keys.join('.'))
    })
  }

  input.attachBrowserHost(window)
  try {
    send('keydown', 'KeyA')
    send('keydown', 'KeyB')
    send('keyup', 'KeyB')
    send('keyup', 'KeyA')
    expect(seen).toEqual(['A', 'A.B', 'A'])

    seen.length = 0
    send('keydown', 'KeyB')
    send('keydown', 'KeyA')
    send('keyup', 'KeyA')
    send('keyup', 'KeyB')
    expect(seen).toEqual(['B.A'])
  } finally {
    input.dispose()
  }
})
