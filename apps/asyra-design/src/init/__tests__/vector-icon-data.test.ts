// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { VECTOR_TOKENS } from '@asyra/core'
import { initVectorIconData } from '../capabilities/init-vector-icon-data'

const api = vi.hoisted(() => ({
  defineUIProperty: vi.fn(),
  setUIProperty: vi.fn(),
  getAllElementData: vi.fn(() => []),
  getElementData: vi.fn(),
  getElementComputedReader: vi.fn(),
  getSystemProperty: vi.fn(),
  getSystemPropertyObservable: vi.fn(),
  subscribeToAppliedChanges: vi.fn(),
  getElementDataMap: vi.fn(),
  file: vi.fn(),
  scene: vi.fn(),
  remove: vi.fn(),
  add: vi.fn()
}))

vi.mock('../../contexts', () => ({ default: api }))
vi.mock('../../common-apis', () => ({ hierarchyApis: api }))
vi.mock('../../constants', () => ({
  UI_PROPERTIES: { VECTOR_ICON_PATH_MAP: 'icons' }
}))
vi.mock('@asyra/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@asyra/core')>()),
  subscribeToFileLoadComplete: api.file,
  subscribeToSceneTreeLoadComplete: api.scene,
  subscribeToRemoveElement: api.remove,
  subscribeToAddElement: api.add
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('reads only the topology and offset of current vectors on load and edit completion', () => {
  const anchor = VECTOR_TOKENS.POINT.KIND.ANCHOR
  const fields: Record<string, unknown> = {
    x: 90,
    y: 80,
    points: {
      a: { x: 100, y: 85, kind: anchor },
      b: { x: 120, y: 85, kind: anchor }
    },
    segments: { s: { startId: 'a', endId: 'b' } },
    networks: { n: { pointIds: ['a', 'b'], segmentIds: ['s'] } }
  }
  const get = vi.fn((key: string) => fields[key])
  const subscribe = vi.fn()
  const frame = vi.fn()

  vi.stubGlobal('requestAnimationFrame', frame)
  api.getSystemPropertyObservable.mockReturnValue({
    getValue: () => true,

    subscribe
  })
  api.getElementDataMap.mockReturnValue({
    group: { type: 'group' },
    old: { type: 'vector' }
  })
  api.getElementComputedReader.mockReturnValue({ type: 'vector', get })
  initVectorIconData()
  expect(api.getAllElementData).not.toHaveBeenCalled()
  expect(api.setUIProperty).toHaveBeenLastCalledWith('icons', {
    old: 'M 5 12 L 19 12'
  })
  expect(api.getElementComputedReader.mock.calls).toEqual([['old']])
  expect(get.mock.calls.flat().sort()).toEqual([
    'networks',
    'points',
    'segments',
    'x',
    'y'
  ])

  api.getElementDataMap.mockReturnValue({
    next: { type: 'vector' },
    label: { type: 'text' }
  })
  api.file.mock.calls[0][0]()
  expect(api.setUIProperty).toHaveBeenLastCalledWith('icons', {
    next: 'M 5 12 L 19 12'
  })
  api.getSystemProperty.mockReturnValue(true)
  api.add.mock.calls[0][0]({ payload: { data: { id: 'next' } } })
  expect(frame).not.toHaveBeenCalled()
  fields.points = {
    a: { x: 90, y: 80, kind: anchor },
    b: { x: 90, y: 100, kind: anchor }
  }
  api.getSystemProperty.mockReturnValue(false)
  subscribe.mock.calls[0][0](false)
  expect(api.setUIProperty).toHaveBeenLastCalledWith('icons', {
    next: 'M 12 5 L 12 19'
  })

  api.getElementComputedReader.mockReturnValue(undefined)
  api.remove.mock.calls[0][0]({ payload: { data: { id: 'next' } } })
  frame.mock.calls[0][0](0)
  expect(api.setUIProperty).toHaveBeenLastCalledWith('icons', {})
  api.getElementDataMap.mockReturnValue({})
  api.scene.mock.calls[0][0]()
  expect(api.setUIProperty).toHaveBeenCalledTimes(5)
  expect(api.getElementDataMap).toHaveBeenCalledTimes(4)
  expect(api.getElementComputedReader.mock.calls).toEqual([
    ['old'],
    ['next'],
    ['next'],
    ['next']
  ])
  expect(api.getAllElementData).not.toHaveBeenCalled()
  expect(api.getElementData).not.toHaveBeenCalled()
})
