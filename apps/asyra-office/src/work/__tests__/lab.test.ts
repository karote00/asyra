// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { manageSessions, sessionFactory } from '../../../server/sessions'
import { Refused } from '../../../server/host'
import type { Snapshot } from '../contracts'

function fixture(labId: string | null) {
  const state: Snapshot = {
    labId,
    source: 'test',
    connected: true,
    checked: 1,
    partial: false,
    allowed: true,
    storage: true,
    runs: [],
    history: []
  }

  return {
    labId,
    snapshot: vi.fn(async () => state),
    interrupt: vi.fn(async () => state),
    close: vi.fn(async () => undefined)
  }
}

it('refuses to attach a lab to an externally configured source', () => {
  expect(() => sessionFactory('.', 12345, true, () => true)).toThrow(
    'A disposable lab cannot use an external Codex port'
  )
})

it('rejects reset on a live connection or revoked lab without replacing anything', async () => {
  for (const id of [null, 'isolated']) {
    const original = fixture(id)
    const open = vi.fn(async () => original)
    const sessions = manageSessions(open, () => id === null)

    await sessions.read()
    await expect(sessions.reset('isolated')).rejects.toThrow(Refused)
    expect(open).toHaveBeenCalledTimes(1)
    expect(original.close).not.toHaveBeenCalled()
    expect(original.interrupt).not.toHaveBeenCalled()
    await sessions.close()
  }
})

it('accepts a session revision once, releases its jobs and rejects stale resets', async () => {
  const first = fixture('one')
  const next = fixture('two')
  const open = vi.fn(async () => next).mockResolvedValueOnce(first)
  const sessions = manageSessions(open, () => true)

  await sessions.read()
  const results = await Promise.allSettled([
    sessions.reset('one'),
    sessions.reset('one')
  ])

  expect(results.map((result) => result.status)).toEqual([
    'fulfilled',
    'rejected'
  ])
  expect(open).toHaveBeenCalledTimes(2)
  expect(first.close).toHaveBeenCalledOnce()
  expect((await sessions.read()).labId).toBe('two')
  await sessions.close()
  expect(next.close).toHaveBeenCalledOnce()
})

it('retains the current session if its replacement cannot start', async () => {
  const first = fixture('one')
  const open = vi
    .fn(async () => first)
    .mockResolvedValueOnce(first)
    .mockRejectedValueOnce(Error('start failed'))
  const sessions = manageSessions(open, () => true)

  await sessions.read()
  await expect(sessions.reset('one')).rejects.toThrow('start failed')
  expect((await sessions.read()).labId).toBe('one')
  expect(first.close).not.toHaveBeenCalled()
  await sessions.close()
})
