// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  registerAiAgentFeature: vi.fn()
}))

vi.mock('../../../features/ai-agent', () => ({
  registerAiAgentFeature: mocks.registerAiAgentFeature
}))

import { initFeatures } from '../init-features'

describe('production Feature initialization', () => {
  it('registers the App runtime once and returns its cleanup handle', () => {
    const runtime = {
      run: vi.fn()
    }

    const registration = {
      api: { execute: vi.fn(), cancel: vi.fn() },
      dispose: vi.fn()
    }

    mocks.registerAiAgentFeature.mockReturnValueOnce(registration)
    const initialized = initFeatures({ aiRuntime: runtime })

    expect(initialized.ai).toBe(registration)
    initialized.ai.dispose()
    expect(registration.dispose).toHaveBeenCalledOnce()

    expect(mocks.registerAiAgentFeature).toHaveBeenCalledOnce()
    expect(mocks.registerAiAgentFeature).toHaveBeenCalledWith(runtime)
  })
})
