import { SessionCancelPolicies } from '@asyra/utils'
import { afterEach, describe, it, expect } from 'vitest'
import * as featureExports from '../src'
import {
  defineFeature,
  getFeature,
  getFeatureRegistry,
  getSessionManager,
  unregisterFeature
} from '../src'

describe('Feature System', () => {
  afterEach(() => {
    for (const name of getFeatureRegistry().getFeatureNames()) {
      unregisterFeature(name)
    }
  })

  it('consumes session policies without re-exporting the Utils contract', () => {
    expect(featureExports).not.toHaveProperty('SessionCancelPolicies')
  })

  it('should define and register a feature', () => {
    const feature = defineFeature('test-feature', undefined, {
      api: {
        hello: () => 'hello world',

        add: (a: number, b: number) => a + b
      }
    })

    expect(feature.api).toBeDefined()
    expect(feature.api.hello()).toBe('hello world')
    expect(feature.api.add(1, 2)).toBe(3)
  })

  it('should get feature API', () => {
    defineFeature('import-test', undefined, {
      api: {
        value: 42
      }
    })

    const api = getFeature('import-test')

    expect(api.value).toBe(42)
  })

  it('should throw error when getting non-existent feature', () => {
    expect(() => getFeature('non-existent')).toThrowError(
      'Feature "non-existent" not found'
    )
  })

  it('reports registrations and removals through the feature registry', () => {
    const registry = getFeatureRegistry()

    expect(registry.size()).toBe(0)
    const registration = defineFeature('registry-entry', undefined, { api: {} })

    expect(registry.has('registry-entry')).toBe(true)
    expect(registry.size()).toBe(1)
    registration.dispose()
    expect(registry.has('registry-entry')).toBe(false)
    expect(registry.size()).toBe(0)
  })

  it('should throw error when registering duplicate feature', () => {
    defineFeature('test-feature', undefined, { api: {} })
    expect(() => {
      defineFeature('test-feature', undefined, { api: {} })
    }).toThrow('Feature "test-feature" is already registered')
  })

  it('should get session manager', () => {
    const manager = getSessionManager()

    expect(manager).toBeDefined()
  })

  it('rejects feature-defined cancellation without onCancel', () => {
    expect(() =>
      defineFeature('invalid-feature-defined-cancel', undefined, {
        cancelPolicy: SessionCancelPolicies.FEATURE_DEFINED,
        session: {
          onStart: () => ({ started: true })
        }
      })
    ).toThrow(/feature-defined cancelPolicy without onCancel/i)
  })
})
