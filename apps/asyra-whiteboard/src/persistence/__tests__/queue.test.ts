import { describe, it, expect, vi } from 'vitest'
import type { SharedPublication } from '@asyra/factory'
import { createSaveQueue } from '../journal'

const publication = (id: string) =>
  ({ publicationId: id, slices: [] }) as unknown as SharedPublication

describe('ordered save acknowledgements', () => {
  it('retains failed predecessor and successors until retry acknowledges both in order', async () => {
    const accepted: string[] = []
    let fail = true
    const journal = {
      append: vi.fn(async (p: SharedPublication) => {
        if (fail) {
          throw new Error('disk full')
        }

        accepted.push(p.publicationId)
      })
    }
    const status = vi.fn()
    const queue = createSaveQueue(journal, status)

    queue.append(publication('one'))
    queue.append(publication('two'))
    await expect(queue.retry()).rejects.toThrow('disk full')
    expect(status).toHaveBeenLastCalledWith({
      phase: 'error',
      error: 'disk full'
    })
    expect(queue.pendingCount).toBe(2)
    fail = false
    await queue.retry()
    expect(accepted).toEqual(['one', 'two'])
    expect(queue.pendingCount).toBe(0)
    expect(status).toHaveBeenLastCalledWith({ phase: 'saved' })
    await queue.close()
    expect(() => queue.append(publication('late'))).toThrow('closed')
  })

  it('reports one pending phase until every ordered acknowledgement settles', async () => {
    const releases: (() => void)[] = []
    const append = vi.fn(
      () => new Promise<void>((resolve) => releases.push(resolve))
    )
    const status = vi.fn()
    const queue = createSaveQueue({ append }, status)

    queue.append(publication('one'))
    queue.append(publication('two'))
    expect(status.mock.calls).toEqual([[{ phase: 'saving' }]])
    expect(append).toHaveBeenCalledTimes(1)
    releases.shift()?.()
    await Promise.resolve()
    expect(append).toHaveBeenCalledTimes(2)
    expect(status).toHaveBeenCalledTimes(1)
    releases.shift()?.()
    await queue.retry()
    expect(status.mock.calls).toEqual([
      [{ phase: 'saving' }],
      [{ phase: 'saved' }]
    ])
    await queue.close()
  })
})
