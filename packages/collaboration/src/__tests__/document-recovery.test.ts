import { expect, it, vi } from 'vitest'
import { needsRecovery, retrySaving } from '../document/recovery.js'

it('routes a storage failure to recovery even before isolation has completed', () => {
  expect(needsRecovery({ sync: 'storage-failed' })).toBe(true)
  expect(needsRecovery({ sync: 'conflicted' })).toBe(true)
  expect(needsRecovery({ sync: 'pending', recoveryAvailable: true })).toBe(true)
  expect(needsRecovery({ sync: 'pending' })).toBe(false)
  expect(needsRecovery({ sync: 'synced' })).toBe(false)
})

it('never reopens over a new edit made during recovery preparation', async () => {
  const reopen = vi.fn()
  let editing = false
  const session = {
    prepareRecovery: async () => undefined,

    async whenIdle() {
      editing = true
    },

    hasUnpersistedChanges: () => editing
  }

  await expect(retrySaving({ session, reopen })).rejects.toThrow(
    /keep this tab open/i
  )
  expect(reopen).not.toHaveBeenCalled()
})
