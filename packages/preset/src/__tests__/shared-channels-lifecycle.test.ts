// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import core from '@asyra/core'
import { SharedDataChannelNames } from '@asyra/utils'
import { registerDefaultSharedDataChannels } from '../subscriptions/index.js'

const channelNames = [
  SharedDataChannelNames.SCENE_TREE,
  SharedDataChannelNames.SELECTION,
  SharedDataChannelNames.PROPS
] as const

const unregisterChannel = (name: (typeof channelNames)[number]) =>
  core.unregisterSharedDataChannel(name)

afterEach(() => {
  channelNames.forEach(unregisterChannel)
})

describe('preset shared data channel lifecycle', () => {
  it('keeps channels alive until the last preset lifetime is disposed', () => {
    channelNames.forEach(unregisterChannel)

    const disposeFirst = registerDefaultSharedDataChannels(
      core
    ) as unknown as () => void
    const disposeSecond = registerDefaultSharedDataChannels(
      core
    ) as unknown as () => void

    expect(channelNames.every((name) => core.hasSharedDataChannel(name))).toBe(
      true
    )

    disposeFirst()
    expect(channelNames.every((name) => core.hasSharedDataChannel(name))).toBe(
      true
    )

    disposeSecond()
    expect(channelNames.every((name) => core.hasSharedDataChannel(name))).toBe(
      false
    )
  })

  it('does not unregister a channel supplied by the app', () => {
    channelNames.forEach(unregisterChannel)
    core.registerSharedDataChannel(
      SharedDataChannelNames.SCENE_TREE,
      core.createLocalSharedDataChannel()
    )

    const dispose = registerDefaultSharedDataChannels(
      core
    ) as unknown as () => void

    dispose()

    expect(core.hasSharedDataChannel(SharedDataChannelNames.SCENE_TREE)).toBe(
      true
    )
    expect(core.hasSharedDataChannel(SharedDataChannelNames.SELECTION)).toBe(
      false
    )
    expect(core.hasSharedDataChannel(SharedDataChannelNames.PROPS)).toBe(false)
  })
})
