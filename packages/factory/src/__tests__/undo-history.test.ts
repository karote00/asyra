import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EventTypes, type UpdateTransactionEvent } from '@asyra/reactive-events'
import { SharedDataChannelNames } from '@asyra/utils'
import { Factory, LocalSharedDataChannel } from '../index.js'

function editor(factory = new Factory()) {
  const values = new Map<string, number>()

  const value = (id = 'x') => values.get(id) ?? 0

  factory.registerTransactionReplayHandler(
    EventTypes.UPDATE_PROPERTY,
    (event) => {
      if (!('payload' in event)) {
        return false
      }

      const { id, after } = event.payload as { id: string; after: number }

      values.set(id, after)

      return true
    }
  )

  function write(
    after: number,
    id = 'x',
    options: UpdateTransactionEvent['options'] = {}
  ) {
    const before = value(id)

    values.set(id, after)
    factory.updateTransaction({
      type: EventTypes.UPDATE_TRANSACTION,
      eventName: EventTypes.UPDATE_PROPERTY,
      payload: { id, before, after },
      options
    })
  }

  function edit(after: number) {
    factory.startTransaction()
    write(after)
    factory.endTransaction()
  }

  return { factory, value, write, edit }
}

function fullHistory() {
  const session = editor(new Factory({ undoHistoryLimit: 2 }))

  session.edit(1)
  session.edit(2)

  return session
}

const scenarios = {
  'Retain the latest 50 actions by default'() {
    const { factory, edit, value } = editor()
    const depths: number[] = []

    factory.subscribeToCommitCapture(() =>
      depths.push(factory.getUndoHistoryDepth())
    )
    for (let i = 1; i <= 51; i++) {
      edit(i)
    }

    expect(depths.slice(-3)).toEqual([49, 50, 50])
    for (let i = 50; i >= 1; i--) {
      factory.undo()
      expect(value()).toBe(i)
    }

    factory.undo()
    expect(value()).toBe(1)
    expect(factory.getUndoHistoryDepth()).toBe(0)
    for (let i = 2; i <= 51; i++) {
      factory.redo()
      expect(value()).toBe(i)
    }

    expect(factory.getUndoHistoryDepth()).toBe(50)
  },

  'Count a nested batch as one action'() {
    const { factory, write, value } = fullHistory()

    factory.startTransaction()
    factory.startTransaction()
    for (let i = 0; i < 100; i++) {
      write(i + 1, String(i))
    }

    factory.endTransaction()
    factory.endTransaction()

    expect(factory.getUndoHistoryDepth()).toBe(2)
    factory.undo()
    for (let i = 0; i < 100; i++) {
      expect(value(String(i))).toBe(0)
    }

    factory.redo()
    for (let i = 0; i < 100; i++) {
      expect(value(String(i))).toBe(i + 1)
    }

    factory.undo()
    factory.undo()
    expect(value()).toBe(1)
    expect(factory.getUndoHistoryDepth()).toBe(0)
  },

  'Count a history group only when sealed'() {
    const { factory, write, value } = fullHistory()
    const group = factory.startHistoryGroup()

    factory.updateHistoryGroup(group, () => write(3))
    factory.updateHistoryGroup(group, () => write(4))
    expect(factory.getUndoHistoryDepth()).toBe(2)
    factory.endHistoryGroup(group)
    expect(factory.getUndoHistoryDepth()).toBe(2)
    factory.undo()
    expect(value()).toBe(2)
    factory.redo()
    expect(value()).toBe(4)
    factory.undo()
    factory.undo()
    expect(value()).toBe(1)
    expect(factory.getUndoHistoryDepth()).toBe(0)
  },

  'Restore the oldest action after a late failure'() {
    const { factory, write, value } = fullHistory()
    const shared = SharedDataChannelNames.PROPS
    const channel = new LocalSharedDataChannel()

    channel.appendBatch = () => {
      throw new Error('delivery rejected')
    }

    factory.registerSharedDataChannel(shared, channel)
    factory.startTransaction()
    write(3, 'x', { shared })
    expect(() => factory.endTransaction()).toThrow('delivery rejected')
    expect(value()).toBe(2)
    expect(factory.getUndoHistoryDepth()).toBe(2)
    factory.undo()
    expect(value()).toBe(1)
    factory.undo()
    expect(value()).toBe(0)
  },

  'Ignore changes without local Undo evidence'() {
    const { factory, write, value } = fullHistory()

    factory.endHistoryGroup(factory.startHistoryGroup())
    factory.startTransaction()
    write(9, 'local', { undoable: false })
    factory.endTransaction()
    factory.runRemoteTransaction(() => write(8, 'remote'))
    factory.undo()
    factory.undo()
    expect(value()).toBe(0)
    expect(value('local')).toBe(9)
    expect(value('remote')).toBe(8)
  },

  'Replace the redo branch after a new edit'() {
    const { factory, edit, value } = fullHistory()

    factory.undo()
    edit(3)
    factory.redo()
    expect(value()).toBe(3)
    factory.undo()
    factory.undo()
    expect(value()).toBe(0)
  },

  'Preserve each Factory limit across document replacement'() {
    const other = fullHistory()
    const factory = new Factory({ undoHistoryLimit: 1 })
    const first = editor(factory)

    first.edit(1)
    first.edit(2)
    expect(factory.getUndoHistoryDepth()).toBe(1)
    factory.resetRuntime()
    expect(factory.getUndoHistoryDepth()).toBe(0)
    const staged = factory.stageRuntime()
    const next = editor(staged.factory)

    next.edit(3)
    next.edit(4)
    staged.commit()
    expect(factory.getUndoHistoryDepth()).toBe(1)
    factory.undo()
    expect(next.value()).toBe(3)
    expect(other.factory.getUndoHistoryDepth()).toBe(2)
    expect(other.value()).toBe(2)
  },

  'Reject invalid history limits'() {
    for (const undoHistoryLimit of [
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1
    ]) {
      expect(() => new Factory({ undoHistoryLimit })).toThrow(
        /undoHistoryLimit/
      )
    }
  }
}

describe('Bounded local Undo history', () => {
  const feature = readFileSync(
    new URL('../../bdd-features/undo-history.feature', import.meta.url),
    'utf8'
  )

  it('binds each declared scenario to a distinct runnable test', () => {
    const titles = Array.from(
      feature.matchAll(/^\s*Scenario(?: Outline)?:\s*(.+)$/gm),
      (match) => match[1].trim()
    )

    expect(titles.sort()).toEqual(Object.keys(scenarios).sort())
  })

  for (const [title, verify] of Object.entries(scenarios)) {
    it(title, verify)
  }

  it('keeps publishing document changes when older actions expire', () => {
    const { factory, write, value } = editor(
      new Factory({ undoHistoryLimit: 1 })
    )
    const shared = SharedDataChannelNames.PROPS
    const transactions: number[] = []

    factory.registerSharedDataChannel(shared, new LocalSharedDataChannel())
    factory.subscribeToSharedPublication(({ transactionId }) => {
      transactions.push(transactionId)
    })
    for (let i = 1; i <= 3; i++) {
      factory.startTransaction()
      write(i, 'x', { shared })
      expect(transactions).toHaveLength(i - 1)
      factory.endTransaction()
    }

    expect(new Set(transactions).size).toBe(3)
    factory.undo()
    factory.undo()
    expect(value()).toBe(2)
    expect(transactions).toHaveLength(4)
    factory.redo()
    expect(value()).toBe(3)
    expect(transactions).toHaveLength(5)
  })
})
