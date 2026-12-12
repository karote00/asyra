import { RenderGraphics, type Core } from '@asyra/core'
import { vi } from 'vitest'
import { defaultMember, MemberKeys, type Member } from '../../domain/member.js'
import { MemberGeometry } from '../member-geometry.js'
import { createMemberRenderStrategy } from '../member-strategy.js'

export function memberFixture() {
  const members = new Map<string, Member>()
  const graphics = new Map<string, RenderGraphics>()
  const field = vi.fn((id: string, key: keyof Member) => members.get(id)?.[key])
  const dependencies = {
    render: { getElementById: (id: string) => graphics.get(id) },
    sceneTree: {
      getElementById: (id: string) => ({
        get: (key: keyof Member) => field(id, key),

        computed: { get: (key: keyof Member) => field(id, key) }
      })
    }
  }
  const core = {
    getPresetDependencies: () => dependencies,

    getElementData: vi.fn(),
    getElementComputedData: vi.fn(),

    getElementMetadata: (id: string) =>
      members.has(id) ? { name: id, type: MemberKeys.component } : undefined
  } as unknown as Core
  const model = new MemberGeometry(core)
  const markBounds = vi.fn()
  const strategy = createMemberRenderStrategy(model, markBounds)

  const add = (id: string, member: Member = defaultMember) => {
    const graphic = new RenderGraphics()

    graphic.label = id
    graphics.set(id, graphic)
    members.set(id, member)
    model.hierarchy.rows.set(id, {
      name: id,
      parentId: 'workspace',
      group: false,
      members: [id],
      depth: 0,
      children: []
    })
    strategy(graphic, {
      ...member,
      id,
      type: MemberKeys.component,
      visible: true
    } as never)

    return graphic
  }

  const update = <K extends keyof Member>(
    id: string,
    key: K,
    after: Member[K]
  ) => {
    const graphic = graphics.get(id)
    const member = members.get(id)

    if (!graphic || !member) {
      throw new Error('Missing fixture member')
    }

    members.set(id, { ...member, [key]: after })
    strategy.updateProperty?.(
      graphic,
      key,
      member[key] as never,
      after as never
    )
  }

  const dispose = () => {
    for (const graphic of graphics.values()) {
      graphic.destroy({ children: true })
    }

    model.dispose()
  }

  return {
    core,
    model,
    members,
    field,
    markBounds,
    strategy,
    add,
    update,
    dispose
  }
}
