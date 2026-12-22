import core from '@asyra/core'
import { PropertyTypes } from '@asyra/utils'
import { afterEach, expect, it, vi } from 'vitest'
import { PresetDefaults, PresetProfiles } from '../constants.js'
import { applyPreset } from '../preset.js'
import { groupElements } from '../components/group.js'

const read = () => core.getUIProperty('selectionBounds')

const select = (...ids: string[]) =>
  core.selectElements(ids, { undoable: false, sharedDelivery: 'immediate' })

const preview = (elementId: string, values: Record<string, number>) =>
  core.updateLocalComputedData([{ elementId, values }])

async function open() {
  applyPreset(core, {
    profile: PresetProfiles['2D'],
    defaults: [
      PresetDefaults.UI_CONTEXT,
      PresetDefaults.SELECTION,
      PresetDefaults.BASIC_SHAPES,
      PresetDefaults.CONTAINERS,
      PresetDefaults.VIEWPORT
    ]
  })
  core.setRenderer({
    name: 'selection-bounds',

    init: async () => ({
      canvas: document.createElement('canvas'),
      instance: null
    }),

    destroy: vi.fn(),

    getCanvas: () => null,

    getInstance: () => null,

    getViewportPosition: () => ({ x: 0, y: 0 }),

    getViewportScale: () => 1,

    setViewportPosition: vi.fn(),
    setViewportScale: vi.fn(),
    resize: vi.fn()
  })
  await core.start(document.createElement('div'), { width: 800, height: 600 })
  const workspace = 'workspace'

  core.load({
    version: '1.0.0',
    props: {},
    sceneTree: {
      workspace,
      workspaceList: [workspace],
      elements: {
        workspace: {
          id: workspace,
          type: 'workspace',
          parentId: '',
          name: workspace,
          children: [],
          visible: true,
          lock: false
        }
      }
    }
  })

  return [100, 140, 200].map((x) =>
    core.createElementInParent(
      { type: 'rect', name: 'Box', x, y: 20, width: 20, height: 10 },
      workspace,
      undefined,
      { undoable: false }
    )
  )
}

afterEach(async () => {
  vi.restoreAllMocks()
  await core.resetRuntime()
})

it('shares one workspace union per selected geometry batch, including invisible and locked rows', async () => {
  const [a, b, c] = await open()

  core.updateElementData(a, { visible: false })
  core.updateElementData(c, { lock: true })
  const ui = core.getPresetDependencies().uiContext
  const registration = ui.registry.getRegistration('selectionBounds')

  if (!registration?.compute) {
    throw new Error('Missing selection bounds computation')
  }

  const compute = vi.spyOn(registration, 'compute')

  select(a, c)
  expect(read()).toEqual({ x: 100, y: 20, width: 120, height: 10 })
  const first = read()
  const firstInput = compute.mock.calls[0][0].elements[0]

  expect(Object.keys(firstInput)).toContain('x')
  const render = core.getPresetDependencies().render

  render.updateLayers()
  render.updateLayers()
  render.zoomTo(2)
  render.panTo(20, 40)
  render.updateLayers()
  preview(b, { x: 800 })
  expect(read()).toBe(first)
  expect(compute).toHaveBeenCalledTimes(1)
  core.updateLocalComputedData([
    { elementId: a, values: { x: 80, y: 10 } },
    { elementId: c, values: { x: 220, y: 30 } }
  ])
  expect(read()).toEqual({ x: 80, y: 10, width: 160, height: 30 })
  expect(compute).toHaveBeenCalledTimes(2)
  expect(compute.mock.calls[1][0].elements[0]).toBe(firstInput)
  select()
  expect(read()).toBeNull()
})

it('follows group content and ancestor transforms while leaving authored poses untouched', async () => {
  const [a, b, c] = await open()
  const { groupId } = groupElements(core, [a, b, c], { undoable: false })

  const authored = () =>
    core
      .readElementPropertyValues([groupId, a, b, c], PropertyTypes.POSITION, [
        'x',
        'y'
      ])
      .map((axis) => Array.from(axis))

  const initial = authored()

  select(groupId)
  const first = read()

  expect(first).toEqual({ x: 100, y: 20, width: 120, height: 10 })
  preview(b, { x: 60 })
  expect(read()).toBe(first)
  preview(b, { x: 140 })
  expect(read()).toEqual({ x: 100, y: 20, width: 160, height: 10 })
  preview(b, { x: 60 })
  preview(groupId, { scaleX: 2 })
  preview(a, { x: -30 })
  expect(read()).toEqual({ x: 40, y: 20, width: 300, height: 10 })
  expect(core.getUIProperty('x')).toBe(40)
  preview(groupId, { scaleX: 1 })
  expect(read()).toEqual({ x: 70, y: 20, width: 150, height: 10 })
  expect(core.getUIProperty('x')).toBe(70)
  preview(groupId, { x: 130, scaleX: 2 })
  expect(read()).toEqual({ x: 70, y: 20, width: 300, height: 10 })
  select(a)
  expect(read()).toEqual({ x: 70, y: 20, width: 40, height: 10 })
  preview(groupId, { x: 100, scaleX: 1, rotation: Math.PI / 2 })
  expect(read()).toMatchObject({ x: 90, y: -10, width: 10, height: 20 })
  select(groupId)
  expect(read()).toMatchObject({ x: 90, y: -10, height: 150 })
  expect(authored()).toEqual(initial)
})

it('keeps ellipse extents exact across nested groups and updates them on ancestor movement', async () => {
  const [a, b] = await open()
  const oval = core.createElementInParent(
    { type: 'oval', name: 'Circle', x: 100, y: 20, width: 20, height: 20 },
    'workspace',
    undefined,
    { undoable: false }
  )
  const { groupId: inner } = groupElements(core, [a, oval], { undoable: false })
  const { groupId: outer } = groupElements(core, [inner, b], {
    undoable: false
  })

  select(oval)
  preview(inner, { rotation: Math.PI / 4 })
  expect(read()).toMatchObject({
    x: expect.closeTo(90),
    y: expect.closeTo(10 + 10 * Math.SQRT2),
    width: expect.closeTo(20),
    height: expect.closeTo(20)
  })
  preview(outer, { x: 140, scaleX: 2 })
  expect(read()).toMatchObject({
    x: expect.closeTo(120),
    width: expect.closeTo(40),
    height: expect.closeTo(20)
  })
  select(outer)
  preview(b, { x: 60 })
  expect(read()).toMatchObject({ width: expect.closeTo(160 + 20 * Math.SQRT2) })
})
