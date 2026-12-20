// @vitest-environment node
import core from '@asyra/core'
import { SharedDataChannelNames } from '@asyra/utils'
import { expect, it } from 'vitest'
import { registerSpatialSceneProjection } from '../spatial/scene-projection.js'

it('owns ordinary scene channel lifetime without installing drawing components', () => {
  expect(core.hasSharedDataChannel(SharedDataChannelNames.PROPS)).toBe(false)
  const dispose = registerSpatialSceneProjection(core)

  expect(core.hasSharedDataChannel(SharedDataChannelNames.PROPS)).toBe(true)
  expect(core.hasSharedDataChannel(SharedDataChannelNames.SCENE_TREE)).toBe(
    true
  )
  expect(
    core.getRegistration({ kind: 'component', key: 'rect' })
  ).toBeUndefined()
  expect(() => registerSpatialSceneProjection(core)).toThrow()
  dispose()
  dispose()
  expect(core.hasSharedDataChannel(SharedDataChannelNames.PROPS)).toBe(false)
  expect(core.hasSharedDataChannel(SharedDataChannelNames.SCENE_TREE)).toBe(
    false
  )
  const next = registerSpatialSceneProjection(core)

  next()
})
