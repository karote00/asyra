import { RenderGraphics } from '@asyra/render'
import { SpatialFieldKeys } from '@asyra/preset/spatial'
import { expect, it, vi } from 'vitest'
import { memberFixture } from './member-fixture.js'
import { defaultMember } from '../../domain/member.js'
import { createMemberGroupRenderStrategy } from '../member-strategy.js'

it('translates position and Fill detail without model reads, geometry work or sibling writes', () => {
  const { core, model, strategy, add } = memberFixture()
  const a = add('a'),
    b = add('b')
  const update = vi.spyOn(a.children[0], 'update')
  const sibling = vi.spyOn(b.children[0], 'update')
  const prepare = vi.spyOn(model.preparation, 'prepare')
  const read = vi.spyOn(model.rows, 'get')

  strategy.updateProperty?.(a, 'z', 0, 4)
  expect(update).toHaveBeenCalledExactlyOnceWith({
    'spatialV0.z': 4
  })
  expect(read).not.toHaveBeenCalled()
  expect(prepare).not.toHaveBeenCalled()
  expect(core.getElementComputedData).not.toHaveBeenCalled()
  expect(sibling).not.toHaveBeenCalled()
  update.mockClear()
  strategy.updateProperty?.(
    a,
    'fillColor',
    defaultMember.fill.color as never,
    '#123456' as never
  )
  expect(update).toHaveBeenCalledExactlyOnceWith({
    [SpatialFieldKeys.color]: 0x123456
  })
  expect(prepare).not.toHaveBeenCalled()
  a.destroy({ children: true })
  b.destroy({ children: true })
  model.dispose()
})

it('reuses geometry preparation and projects changed geometry without pose writes', () => {
  const { model, strategy, add, members } = memberFixture()
  const graphic = add('a')
  const update = vi.spyOn(graphic.children[0], 'update')
  const geometry = { ...defaultMember.geometry, height: 6 }
  const scale = [2, 1, 1] as const
  const prepared = model.preparation.prepare({
    ...defaultMember,
    geometry,
    scale
  })

  members.set('a', prepared.member)
  const builds = model.preparation.builds
  const prepare = vi.spyOn(model.preparation, 'prepare')

  strategy.updateProperty?.(
    graphic,
    'geometry',
    defaultMember.geometry as never,
    geometry as never
  )
  strategy.updateProperty?.(
    graphic,
    'scale',
    defaultMember.scale as never,
    scale as never
  )
  expect(update).toHaveBeenNthCalledWith(1, {
    [SpatialFieldKeys.shape]: prepared.shape
  })
  expect(update).toHaveBeenNthCalledWith(2, { [SpatialFieldKeys.scale]: scale })
  expect(update).toHaveBeenCalledTimes(2)
  expect(model.preparation.builds).toBe(builds)
  expect(prepare).toHaveBeenCalledTimes(1)
  const group = new RenderGraphics()

  group.addChild(graphic)
  model.hierarchy.isLocked = () => true
  const groupStrategy = createMemberGroupRenderStrategy(model)

  update.mockClear()
  groupStrategy.updateProperty?.(group, 'lock', false, true)
  expect(update).toHaveBeenCalledExactlyOnceWith({
    [SpatialFieldKeys.selectable]: false
  })
  group.destroy({ children: true })
  model.dispose()
})

it('updates rotation bounds from the delivered field without reading the shape inputs again', () => {
  const { model, strategy, add, members, field, dispose } = memberFixture()
  const graphic = add('rotating')
  const rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2] as const
  const before = model.linearBoundsFor(graphic)
  const prepare = vi.spyOn(model.preparation, 'prepare')

  members.set('rotating', { ...defaultMember, rotation })
  field.mockClear()
  try {
    strategy.updateProperty?.(
      graphic,
      'rotation',
      defaultMember.rotation as never,
      rotation as never
    )
    expect(field).not.toHaveBeenCalled()
    expect(prepare).not.toHaveBeenCalled()
    expect(model.linearBoundsFor(graphic)).not.toBe(before)
    expect(
      graphic.children[0].getEngineProperties()[SpatialFieldKeys.rotation]
    ).toEqual(rotation)
  } finally {
    dispose()
  }
})
