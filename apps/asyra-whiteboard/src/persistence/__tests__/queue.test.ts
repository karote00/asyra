import { describe, it, expect, vi } from 'vitest'
import type { SharedPublication } from '@asyra/core'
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
    expect(queue.pendingCount).toBe(2)
    fail = false
    await queue.retry()
    expect(accepted).toEqual(['one', 'two'])
    expect(queue.pendingCount).toBe(0)
    expect(status).toHaveBeenLastCalledWith('Saved locally')
    await queue.close()
    expect(() => queue.append(publication('late'))).toThrow('closed')
  })
})
