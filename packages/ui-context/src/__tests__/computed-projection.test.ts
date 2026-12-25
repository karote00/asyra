import { expect, it, vi } from 'vitest'
import {
  SCENE_TREE_ACTIONS as Actions,
  type ComputedAttrs,
  type SceneTreeChange
} from '@asyra/utils'
import { UIContext } from '../ui-context.js'

function required<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error('Missing test value')
  }

  return value
}

const change = (id: string, key: string): SceneTreeChange => ({
  action: Actions.UPDATE_ELEMENT_COMPUTED_DATA,
  eventName: 'computed',
  id,
  owner: 'computed',
  key,
  before: 0,
  after: 1
})

function fixture() {
  const ui = new UIContext()
  const values = new Map(
    Array.from({ length: 128 }, (_, i) => [
      `member-${i}`,
      {
        id: `member-${i}`,
        position: [0, 0, 0],
        geometry: { width: 1 },
        scale: [1, 1, 1]
      }
    ])
  )
  const resolve = vi.fn(
    (id: string) => values.get(id) as unknown as ComputedAttrs
  )
  const compute = vi.fn(({ elements }) => elements[0]?.position[0] ?? -1)
  const dimension = vi.fn(
    ({ elements }) => elements[0]?.geometry.width * elements[0]?.scale[0]
  )

  ui.registerProperty('x', {
    defaultValue: -1,
    aggregate: true,
    compute,
    triggers: {
      action: Actions.UPDATE_ELEMENT_COMPUTED_DATA,
      key: 'position',
      onSelectionChange: true
    }
  })
  ui.registerProperty('width', {
    defaultValue: -1,
    aggregate: true,
    compute: dimension,
    triggers: {
      action: Actions.UPDATE_ELEMENT_COMPUTED_DATA,
      keys: ['geometry', 'scale'],
      onSelectionChange: true
    }
  })
  const children = new Map([['group', [...values.keys()]]])
  const parents = new Map([...values.keys()].map((id) => [id, 'group']))
  const projection = ui.createComputedProjection({
    resolve,

    children: (id: string) => children.get(id),

    parent: (id: string) => parents.get(id)
  })

  return {
    ui,
    values,
    resolve,
    compute,
    dimension,
    projection,
    children,
    parents
  }
}

it('initializes only a newly registered property from the live selection', () => {
  const { ui, projection, resolve, compute } = fixture()
  const late = vi.fn(({ elements }) => elements.length)

  projection.select(new Set(['group']))
  resolve.mockClear()
  compute.mockClear()

  const register = () =>
    ui.registerProperty('count', {
      defaultValue: 0,
      aggregate: true,
      compute: late,
      triggers: { onSelectionChange: true }
    })

  register()
  expect(ui.get('count')).toBe(128)
  expect(late).toHaveBeenCalledOnce()
  expect(resolve).not.toHaveBeenCalled()
  expect(compute).not.toHaveBeenCalled()
  const old = required(ui.getSubject('count')).subscribe()

  ui.registry.unregister('count')
  expect(old.closed).toBe(true)
  projection.select(new Set(['member-0']))
  register()
  expect(ui.get('count')).toBe(1)
  expect(late).toHaveBeenCalledTimes(2)
  ui.registry.unregister('count')
  projection.dispose()
  register()
  expect(ui.get('count')).toBe(0)
  expect(late).toHaveBeenCalledTimes(2)
})

it('releases a rejected initial computation before a new registration', () => {
  const { ui, projection } = fixture()

  projection.select(new Set(['member-0']))
  expect(() =>
    ui.registerProperty('late', {
      defaultValue: 0,

      compute: () => {
        throw new Error('initial computation failed')
      },

      triggers: { onSelectionChange: true }
    })
  ).toThrow('initial computation failed')
  expect(ui.getSubject('late')).toBeUndefined()
  ui.registerProperty('late', {
    defaultValue: 0,

    compute: ({ elements }) => elements.length,

    triggers: { onSelectionChange: true }
  })
  expect(ui.get('late')).toBe(1)
  projection.dispose()
})

it('retains selected computed input and dispatches only declared fields without rereading elements', () => {
  const { ui, values, resolve, compute, dimension, projection } = fixture()

  projection.select(new Set(values.keys()))
  const input = compute.mock.calls[0][0]

  resolve.mockClear()
  compute.mockClear()
  dimension.mockClear()
  for (const x of [3, 7, 0]) {
    required(values.get('member-0')).position = [x, 0, 0]
    projection.apply([change('member-0', 'position')])
    expect(ui.get('x')).toBe(x)
    expect(required(compute.mock.lastCall)[0]).toBe(input)
  }

  expect(compute).toHaveBeenCalledTimes(3)
  expect(dimension).not.toHaveBeenCalled()
  expect(resolve).not.toHaveBeenCalled()
  expect(input.elements[0]).toBe(values.get('member-0'))
  required(values.get('member-0')).scale = [2, 1, 1]
  projection.apply([change('member-0', 'scale')])
  expect(ui.get('width')).toBe(2)
  expect(dimension).toHaveBeenCalledTimes(1)
})

it('ignores unselected edits and recomputes a dependent field once for a selected batch', () => {
  const { values, resolve, compute, projection } = fixture()

  projection.select(new Set(['member-0']))
  compute.mockClear()
  resolve.mockClear()
  projection.apply([change('member-1', 'position')])
  expect(compute).not.toHaveBeenCalled()
  projection.select(new Set(values.keys()))
  compute.mockClear()
  resolve.mockClear()
  projection.apply([...values.keys()].map((id) => change(id, 'position')))
  expect(compute).toHaveBeenCalledTimes(1)
  expect(resolve).not.toHaveBeenCalled()
})

it('owns group membership, replacement, selection and disposal lifetimes without copying data', () => {
  const { ui, values, children, resolve, compute, projection } = fixture()

  projection.select(new Set(['group', 'member-0']))
  expect(required(compute.mock.lastCall)[0].elements).toHaveLength(128)
  expect(required(compute.mock.lastCall)[0].selectedIds).toEqual(
    new Set(['group', 'member-0'])
  )
  children.set('group', ['member-1'])
  projection.refresh()
  expect(required(compute.mock.lastCall)[0].elements).toEqual([
    values.get('member-1'),
    values.get('member-0')
  ])
  projection.select(new Set(['member-1']))
  values.set('member-1', {
    id: 'member-1',
    position: [9, 0, 0],
    geometry: { width: 4 },
    scale: [1, 1, 1]
  })
  projection.apply([
    {
      action: Actions.UPDATE_ELEMENT_PROPERTY_BINDINGS,
      eventName: 'bindings',
      id: 'member-1',
      changes: []
    }
  ])
  expect(ui.get('x')).toBe(9)
  values.delete('member-1')
  projection.refresh()
  expect(ui.get('x')).toBe(-1)
  projection.select(new Set())
  expect(ui.get('x')).toBe(-1)
  projection.dispose()
  resolve.mockClear()
  compute.mockClear()
  projection.select(new Set(['member-0']))
  projection.refresh()
  projection.apply([change('member-0', 'position')])
  expect(resolve).not.toHaveBeenCalled()
  expect(compute).not.toHaveBeenCalled()
})

it('normalizes batch and patch dependencies while preserving each delivered change boundary', () => {
  const { values, ui, dimension, projection } = fixture()

  projection.select(new Set(['member-0']))
  dimension.mockClear()
  required(values.get('member-0')).geometry = { width: 3 }
  projection.apply([
    {
      action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
      eventName: 'batch',
      id: 'member-0',
      changes: [{ owner: 'computed', key: 'geometry', before: {}, after: {} }]
    }
  ])
  expect(ui.get('width')).toBe(3)
  required(values.get('member-0')).geometry = { width: 1 }
  projection.apply([
    {
      action: Actions.UPDATE_ELEMENT_COMPUTED_DATA_PATCH,
      eventName: 'patch',
      id: 'member-0',
      patch: { values: { geometry: { before: {}, after: {} } } }
    }
  ])
  expect(ui.get('width')).toBe(1)
  expect(dimension).toHaveBeenCalledTimes(2)
})

it('renews group input on hierarchy changes and observes ancestor metadata without member reads', () => {
  const { ui, values, children, parents, resolve, compute, projection } =
    fixture()
  let locked = false
  const lock = vi.fn(() => locked)

  ui.registerProperty('locked', {
    defaultValue: false,
    aggregate: true,
    compute: lock,
    triggers: {
      action: Actions.UPDATE_ELEMENT_DATA,
      key: 'lock',
      onSelectionChange: true
    }
  })
  projection.select(new Set(['group']))
  lock.mockClear()
  resolve.mockClear()
  locked = true
  projection.apply([
    {
      action: Actions.UPDATE_ELEMENT_DATA,
      eventName: 'metadata',
      id: 'group',
      changes: [{ key: 'lock', before: false, after: true }]
    }
  ])
  expect(ui.get('locked')).toBe(true)
  expect(lock).toHaveBeenCalledTimes(1)
  expect(resolve).not.toHaveBeenCalled()

  children.set('group', ['member-1'])
  parents.set('member-0', 'other')
  projection.apply([
    {
      action: Actions.MOVE_ELEMENTS,
      eventName: 'move',
      moves: [
        {
          elementId: 'member-0',
          before: { parentId: 'group', index: 0 },
          after: { parentId: 'other', index: 0 }
        }
      ]
    }
  ])
  expect(required(compute.mock.lastCall)[0].elements).toEqual([
    values.get('member-1')
  ])
  compute.mockClear()
  resolve.mockClear()
  projection.apply([change('member-0', 'position')])
  expect(compute).not.toHaveBeenCalled()
  expect(resolve).not.toHaveBeenCalled()
})

it('ignores unrelated hierarchy changes instead of rebuilding selected input', () => {
  const { projection, compute, dimension, resolve } = fixture()
  const data = {
    id: 'outside',
    name: 'Outside',
    type: 'member',
    visible: true,
    lock: false
  }
  const entry = { data, parentId: 'other', index: 0 }
  const changes: SceneTreeChange[] = [
    {
      action: Actions.ADD_ELEMENT,
      undoAction: Actions.REMOVE_ELEMENT,
      undoType: 'scene',
      eventName: 'add',
      ...entry
    },
    {
      action: Actions.REMOVE_ELEMENT,
      undoAction: Actions.ADD_ELEMENT,
      undoType: 'scene',
      eventName: 'remove',
      ...entry
    },
    {
      action: Actions.ADD_ELEMENTS,
      undoAction: Actions.REMOVE_ELEMENTS,
      undoType: 'scene',
      eventName: 'add',
      entries: [entry]
    },
    {
      action: Actions.REMOVE_ELEMENTS,
      undoAction: Actions.ADD_ELEMENTS,
      undoType: 'scene',
      eventName: 'remove',
      entries: [entry]
    },
    {
      action: Actions.MOVE_ELEMENTS,
      eventName: 'move',
      moves: [
        {
          elementId: data.id,
          before: { parentId: 'other', index: 0 },
          after: { parentId: 'another', index: 0 }
        }
      ]
    },
    {
      action: Actions.REMOVE_SUBTREE,
      undoAction: Actions.RESTORE_SUBTREE,
      eventName: 'remove',
      elementId: data.id,
      removed: [{ ...entry, elementId: data.id }],
      rootParentChildrenAfter: []
    }
  ]

  for (const selected of ['member-0', 'group']) {
    projection.select(new Set([selected]))
    resolve.mockClear()
    compute.mockClear()
    dimension.mockClear()
    for (const change of changes) {
      projection.apply([change])
    }

    expect(resolve).not.toHaveBeenCalled()
    expect(compute).not.toHaveBeenCalled()
    expect(dimension).not.toHaveBeenCalled()
  }

  projection.select(new Set(['member-0']))
  resolve.mockClear()
  compute.mockClear()
  projection.apply([
    {
      action: Actions.MOVE_ELEMENTS,
      eventName: 'move',
      moves: [
        {
          elementId: 'member-1',
          before: { parentId: 'group', index: 1 },
          after: { parentId: 'other', index: 0 }
        }
      ]
    }
  ])
  expect(resolve).not.toHaveBeenCalled()
  expect(compute).not.toHaveBeenCalled()
})

it('renews selected-group membership on add/remove and ancestor dependencies on moves', () => {
  const { projection, children, parents, values, compute, resolve } = fixture()
  const value = {
    id: 'new',
    position: [8, 0, 0],
    geometry: { width: 3 },
    scale: [1, 1, 1]
  }
  const data = {
    id: value.id,
    name: 'New',
    type: 'member',
    visible: true,
    lock: false
  }

  children.set('group', [])
  projection.select(new Set(['group']))
  values.set(value.id, value)
  children.set('group', [value.id])
  parents.set(value.id, 'group')
  projection.apply([
    {
      action: Actions.ADD_ELEMENT,
      undoAction: Actions.REMOVE_ELEMENT,
      undoType: 'scene',
      eventName: 'add',
      data,
      parentId: 'group',
      index: 0
    }
  ])
  expect(required(compute.mock.lastCall)[0].elements).toEqual([value])
  children.set('group', [])
  values.delete(value.id)
  projection.apply([
    {
      action: Actions.REMOVE_ELEMENTS,
      undoAction: Actions.ADD_ELEMENTS,
      undoType: 'scene',
      eventName: 'remove',
      entries: [{ data, parentId: 'group', index: 0 }]
    }
  ])
  expect(required(compute.mock.lastCall)[0].elements).toEqual([])

  projection.select(new Set(['member-0']))
  resolve.mockClear()
  parents.set('group', 'new-parent')
  projection.apply([
    {
      action: Actions.MOVE_ELEMENTS,
      eventName: 'move',
      moves: [
        {
          elementId: 'group',
          before: { parentId: 'root', index: 0 },
          after: { parentId: 'new-parent', index: 0 }
        }
      ]
    }
  ])
  expect(resolve).toHaveBeenCalledTimes(1)
  expect(required(compute.mock.lastCall)[0].elements).toEqual([
    values.get('member-0')
  ])
})

it('indexes derived inputs separately from selection and retires their dependencies on reselection', () => {
  const ui = new UIContext()
  const invalidate = vi.fn(() => ['width'])
  const compute = vi.fn(() => 1)

  ui.registerProperty('width', {
    defaultValue: 0,
    aggregate: true,
    triggers: {
      action: Actions.UPDATE_ELEMENT_COMPUTED_DATA,
      key: 'width',
      onSelectionChange: true
    },
    compute
  })
  const projection = ui.createComputedProjection({
    resolve: (id) => ({ id }) as ComputedAttrs,

    project: (id, value, track) => {
      if (id === 'root') {
        track('child', invalidate)
      }

      return value
    }
  })

  projection.select(new Set(['root']))
  compute.mockClear()
  projection.apply([
    change('child', 'x'),
    change('child', 'y'),
    change('other', 'x')
  ])
  expect(invalidate).toHaveBeenCalledTimes(2)
  expect(compute).toHaveBeenCalledTimes(1)
  projection.select(new Set(['other']))
  projection.apply([change('child', 'x')])
  expect(invalidate).toHaveBeenCalledTimes(2)
  projection.dispose()
})
