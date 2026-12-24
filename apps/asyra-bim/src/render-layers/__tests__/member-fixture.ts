import { RenderGraphics } from '@asyra/render'
import { type Core } from '@asyra/core'
import {
  coordinateKeys,
  positionFields,
  type MemberCoordinates
} from '../../domain/member-properties.js'
import { vi } from 'vitest'
import { defaultMember, MemberKeys, type Member } from '../../domain/member.js'
import { MemberGeometry } from '../member-geometry.js'
import { createMemberRenderStrategy } from '../member-strategy.js'
import { fillFields, fillValue, type FillFields } from '../../domain/fill.js'

export function memberFixture() {
  const members = new Map<string, Member>()
  const graphics = new Map<string, RenderGraphics>()
  const field = vi.fn(
    (id: string, key: keyof Member | 'x' | 'y' | 'z' | keyof FillFields) => {
      const value = members.get(id)

      if (key === 'x' || key === 'y' || key === 'z') {
        return value?.position[coordinateKeys.indexOf(key)]
      }

      if (key === 'fillColor') {
        return value?.fill.color
      }

      if (key === 'fillOpacity') {
        return value?.fill.opacity
      }

      return value?.[key]
    }
  )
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
    const { position, fill, ...other } = member

    strategy(graphic, {
      ...other,
      ...positionFields(position),
      ...fillFields(fill),
      id,
      type: MemberKeys.component,
      visible: true
    } as never)

    return graphic
  }

  type Presented = Omit<Member, 'position' | 'fill'> &
    MemberCoordinates &
    FillFields

  const update = <K extends keyof Presented>(
    id: string,
    key: K,
    after: Presented[K]
  ) => {
    const graphic = graphics.get(id)
    const member = members.get(id)

    if (!graphic || !member) {
      throw new Error('Missing fixture member')
    }

    const { position, fill, ...other } = member
    const data: Presented = {
      ...other,
      ...positionFields(position),
      ...fillFields(fill)
    }
    const before = data[key]

    data[key] = after
    const { x, y, z, fillColor, fillOpacity, ...fields } = data

    members.set(id, {
      ...fields,
      fill: fillValue(fillColor, fillOpacity),
      position: [x, y, z]
    })
    strategy.updateProperty?.(graphic, key, before as never, after as never)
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
