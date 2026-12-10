import { RenderGraphics, type Core } from '@asyra/core'
import { SpatialFieldKeys } from '@asyra/preset/spatial'
import { expect, it, vi } from 'vitest'
import { ModelProjection } from '../../derived-state/model.js'
import { defaultMember, MemberKeys } from '../../domain/member.js'
import {
  createMemberRenderStrategy,
  createMemberGroupRenderStrategy
} from '../member-strategy.js'

it('translates position and Fill detail without model reads, geometry work or sibling writes', () => {
  const core = {
    getElementData: vi.fn(),
    getElementComputedData: vi.fn()
  } as unknown as Core
  const model = new ModelProjection(core)
  const strategy = createMemberRenderStrategy(model)
  const a = new RenderGraphics(),
    b = new RenderGraphics()

  a.label = 'a'
  b.label = 'b'
  for (const graphic of [a, b]) {
    strategy(graphic, {
      ...defaultMember,
      id: graphic.label,
      type: MemberKeys.component,
      visible: true
    } as never)
  }

  const update = vi.spyOn(a.children[0], 'update')
  const sibling = vi.spyOn(b.children[0], 'update')
  const prepare = vi.spyOn(model.preparation, 'prepare')
  const read = vi.spyOn(model.rows, 'get')

  strategy.updateProperty?.(a, 'position', [0, 0, 0], [2, 3, 4])
  expect(update).toHaveBeenCalledExactlyOnceWith({
    [SpatialFieldKeys.position]: [2, 3, 4]
  })
  expect(read).not.toHaveBeenCalled()
  expect(prepare).not.toHaveBeenCalled()
  expect(core.getElementComputedData).not.toHaveBeenCalled()
  expect(sibling).not.toHaveBeenCalled()
  update.mockClear()
  strategy.updateProperty?.(
    a,
    'fill',
    defaultMember.fill as never,
    { ...defaultMember.fill, color: '#123456' } as never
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
  const model = new ModelProjection({} as Core)
  const graphic = new RenderGraphics()

  graphic.label = 'a'
  const strategy = createMemberRenderStrategy(model)

  strategy(graphic, {
    ...defaultMember,
    id: 'a',
    type: MemberKeys.component,
    visible: true
  } as never)
  const update = vi.spyOn(graphic.children[0], 'update')
  const geometry = { ...defaultMember.geometry, height: 6 }
  const scale = [2, 1, 1] as const
  const prepared = model.preparation.prepare({
    ...defaultMember,
    geometry,
    scale
  })

  model.rows.set('a', prepared as never)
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
  expect(prepare).not.toHaveBeenCalled()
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
