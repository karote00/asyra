// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { startPaintInteraction } from '../interaction-transaction'

const transactionApis = vi.hoisted(() => ({
  startTransaction: vi.fn(),
  endTransaction: vi.fn(),
  rollbackTransaction: vi.fn()
}))

vi.mock('../../common-apis', () => ({ transactionApis }))

const setup = () => {
  const preview = vi.fn()
  const commit = vi.fn()
  const restore = vi.fn()
  const gesture = startPaintInteraction<{ color?: string; opacity?: number }>(
    preview,
    commit,
    restore
  )

  return { preview, commit, restore, gesture }
}

describe('Paint panel gesture', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })
  it('submits the last effective value of each field once, including interrupted input', () => {
    const { preview, commit, restore, gesture } = setup()

    gesture.update({ color: '#112233' })
    gesture.update({ opacity: 0.4 })
    gesture.update({ opacity: 0.8 })
    expect(preview).toHaveBeenCalledTimes(3)
    expect(commit).not.toHaveBeenCalled()
    gesture.end()
    gesture.end()
    expect(commit).toHaveBeenCalledExactlyOnceWith({
      color: '#112233',
      opacity: 0.8
    })
    expect(transactionApis.endTransaction).toHaveBeenCalledOnce()
    expect(restore).not.toHaveBeenCalled()
  })
  it('finishes an unchanged press without a property write', () => {
    const { commit, gesture } = setup()

    gesture.update({})
    gesture.end()
    expect(commit).not.toHaveBeenCalled()
    expect(transactionApis.endTransaction).toHaveBeenCalledOnce()
  })
  it.each(['preview', 'write', 'validation'])(
    'restores the canonical paint on %s rejection',
    (phase) => {
      const { preview, commit, restore, gesture } = setup()
      const failure = new Error(phase)
      const targets: Record<string, typeof preview> = {
        preview,
        write: commit,
        validation: transactionApis.endTransaction
      }

      const target = targets[phase]

      target.mockImplementationOnce(() => {
        throw failure
      })
      expect(() => {
        gesture.update({ opacity: 0.8 })
        gesture.end()
      }).toThrow(failure)
      gesture.end()
      expect(restore).toHaveBeenCalledOnce()
      expect(transactionApis.rollbackTransaction).toHaveBeenCalledTimes(
        phase === 'validation' ? 0 : 1
      )
      expect(transactionApis.endTransaction).toHaveBeenCalledTimes(
        phase === 'validation' ? 1 : 0
      )
    }
  )
})
