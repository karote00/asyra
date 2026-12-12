import { afterEach, expect, it, vi } from 'vitest'
import { RenderSceneTree } from '../stores/scene-tree.js'

afterEach(() => vi.restoreAllMocks())

const fixture = () => {
  const position = [0, 0, 0]
  const element = {
    get: (key: string) => (key === 'id' ? 'member' : 'vector'),

    save: vi.fn(() => ({
      id: 'member',
      type: 'vector',
      name: 'Member',
      x: 100
    })),
    getAllComputedData: vi.fn(() => ({ x: 0, y: 0, position }))
  }
  const renderer = {
    strategies: { supportsDirectProperty: () => true },
    addElement: vi.fn(() => ({})),
    getElementById: vi.fn(() => ({})),
    updateElement: vi.fn(),
    requestRender: vi.fn(),
    registerLayer: vi.fn(),
    registerTeardownCleanup: vi.fn(() => () => undefined)
  }
  const scene = { getElementById: vi.fn(() => element) }
  const store = new RenderSceneTree(renderer as never, scene as never)

  store.addElementById('member')
  const mirror = (
    store as unknown as {
      computedDataMirror: {
        get(id: string): {
          rawDataSnapshot: Record<string, unknown>
          computedDataSnapshot: Record<string, unknown>
          renderDataSnapshot: Record<string, unknown>
        }
      }
    }
  ).computedDataMirror

  return { store, mirror, renderer, scene, element, position }
}

it('assigns a supplied field into retained storage without rereads or complete record replacement', () => {
  const { store, mirror, scene, element, position } = fixture()
  const entry = mirror.get('member')
  const raw = entry.rawDataSnapshot,
    computed = entry.computedDataSnapshot,
    rendered = entry.renderDataSnapshot
  const after = [2, 3, 4]

  scene.getElementById.mockClear()
  element.save.mockClear()
  element.getAllComputedData.mockClear()
  expect(
    store.updateElementBatch('member', [
      { owner: 'computed', key: 'position', before: position, after }
    ])
  ).toMatchObject({ status: 'applied' })
  const current = mirror.get('member')

  expect(current.rawDataSnapshot).toBe(raw)
  expect(current.computedDataSnapshot).toBe(computed)
  expect(current.renderDataSnapshot).toBe(rendered)
  expect(computed.position).toBe(after)
  expect(rendered.position).toBe(after)
  expect(scene.getElementById).not.toHaveBeenCalled()
  expect(element.save).not.toHaveBeenCalled()
  expect(element.getAllComputedData).not.toHaveBeenCalled()
})

it('delivers both ordered 2D changes when the second returns to the original value', () => {
  const { store, mirror, renderer } = fixture()

  expect(
    store.updateElementBatch('member', [
      { owner: 'computed', key: 'x', before: 0, after: 5 },
      { owner: 'computed', key: 'x', before: 5, after: 0 }
    ])
  ).toMatchObject({ status: 'applied' })
  expect(renderer.updateElement.mock.calls).toEqual([
    ['member', 'x', 0, 5],
    ['member', 'x', 5, 0]
  ])
  expect(mirror.get('member').computedDataSnapshot.x).toBe(0)
})

it.each(['number', 'tuple'])(
  'allocates no cyclic comparison state for a changed %s field',
  (kind) => {
    const { store, position } = fixture()
    const original = globalThis.WeakMap
    let allocations = 0

    globalThis.WeakMap = new Proxy(original, {
      construct(target, args, constructor) {
        allocations++

        return Reflect.construct(target, args, constructor)
      }
    })
    try {
      store.updateElementBatch('member', [
        kind === 'number'
          ? { owner: 'computed', key: 'x', before: 0, after: 5 }
          : {
              owner: 'computed',
              key: 'position',
              before: position,
              after: [5, 0, 0]
            }
      ])
    } finally {
      globalThis.WeakMap = original
    }

    expect(allocations).toBe(0)
  }
)

it('updates existing retained fields without redefining their property descriptors', () => {
  const { store, mirror, position } = fixture()
  const entry = mirror.get('member')
  const retained = new Set([
    entry.rawDataSnapshot,
    entry.computedDataSnapshot,
    entry.renderDataSnapshot
  ])
  const define = vi.spyOn(Object, 'defineProperty')
  const create = vi.spyOn(Object, 'create')
  const after = [3, 4, 5]

  store.updateElementBatch('member', [
    { owner: 'computed', key: 'position', before: position, after }
  ])
  store.updateElementBatch('member', [
    { owner: 'computed', key: 'position', before: after, after: position }
  ])
  const stagingRecords = create.mock.calls.length

  expect(stagingRecords).toBe(0)
  expect(define.mock.calls.filter(([target]) => retained.has(target))).toEqual(
    []
  )
  expect(mirror.get('member')).toBe(entry)
  expect(entry.computedDataSnapshot.position).toBe(position)
  expect(entry.renderDataSnapshot.position).toBe(position)
})
