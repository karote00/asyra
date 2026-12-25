// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../../contexts', () => ({
  default: {
    getElementMetadata: vi.fn(),
    getSelectedElementIds: vi.fn(),
    selectElements: vi.fn(),
    getSelection: vi.fn(),

    getCurrentWorkspaceId: () => 'workspace',

    getElementIdsInBounds: vi.fn(),
    getUIProperty: vi.fn()
  }
}))
import core from '../../contexts'
import { selectionApis } from '../selection'

let selected: string[]

beforeEach(() => {
  vi.clearAllMocks()
  selected = ['previous']
  core.getSelectedElementIds = vi.fn(() => [...selected])
  core.getElementMetadata = vi.fn((id) =>
    ['previous', 'valid'].includes(id) ? { id, type: 'rect' } : undefined
  ) as typeof core.getElementMetadata
  core.selectElements = vi.fn((ids) => {
    selected = [...ids]
  })
})
describe('element selection admission', () => {
  it.each([['missing'], ['valid', 'missing'], ['missing', 'valid']])(
    'preserves the complete previous selection for invalid IDs: %j - case %#',
    (...ids) => {
      expect(() => selectionApis.selectElements(ids)).toThrow(
        'Selection target does not exist: missing'
      )
      expect(selected).toEqual(['previous'])
      expect(core.selectElements).not.toHaveBeenCalled()
      selectionApis.selectElements(['valid'])
      expect(selected).toEqual(['valid'])
    }
  )
  it('rejects a missing toggle without mutating the selection', () => {
    expect(() => selectionApis.toggleSelection('missing')).toThrow(
      'Selection target does not exist: missing'
    )
    expect(core.selectElements).not.toHaveBeenCalled()
    expect(selected).toEqual(['previous'])
    selectionApis.toggleSelection('valid')
    expect(selected).toEqual(['previous', 'valid'])
    selectionApis.toggleSelection('valid')
    expect(selected).toEqual(['previous'])
  })
  it('preserves explicit empty selection and mutation options', () => {
    const options = { undoable: false }

    selectionApis.selectElements([], options)
    expect(selected).toEqual([])
    expect(core.selectElements).toHaveBeenCalledWith([], options)
  })
})

describe('ordered canvas region delivery', () => {
  const scope = new Set(['workspace'])
  const bounds = { x: 3, y: 4, width: 150, height: 90 }
  const rows = {
    group: { type: 'group', parentId: 'workspace' },
    fixed: { type: 'frame', parentId: 'workspace' },
    right: { type: 'rect', parentId: 'fixed' },
    first: { type: 'oval', parentId: 'group' },
    second: { type: 'vector', parentId: 'group' },
    hidden: { type: 'oval', visible: false, parentId: 'group' },
    locked: { type: 'rect', lock: true, parentId: 'workspace' },
    previous: { type: 'rect', parentId: 'workspace' }
  }
  const hits = [
    'first',
    'right',
    'locked',
    'group',
    'second',
    'hidden',
    'fixed'
  ]

  beforeEach(() => {
    core.getUIProperty = vi.fn(() => rows) as typeof core.getUIProperty
    core.getSelection = vi.fn(() => ({
      getSelectedIds: () => new Set(selected)
    })) as unknown as typeof core.getSelection
    core.getElementIdsInBounds = vi.fn(() => hits)
  })

  it('delivers unique direct hits without reindexing the admitted leaves', () => {
    const add = vi.spyOn(Set.prototype, 'add')
    let additions: unknown[]

    try {
      selectionApis.selectArea(bounds, [], undefined, scope, true)
      additions = add.mock.calls.map(([id]) => id)
    } finally {
      add.mockRestore()
    }

    expect(selected).toEqual(['first', 'right', 'second', 'fixed'])
    expect(additions).not.toContain('first')
    expect(additions).not.toContain('second')
    expect(hits).toEqual([
      'first',
      'right',
      'locked',
      'group',
      'second',
      'hidden',
      'fixed'
    ])
    const [{ enclose }] = vi.mocked(core.getElementIdsInBounds).mock.calls[0]

    expect(enclose?.('fixed')).toBe(true)
    expect(enclose?.('first')).toBe(false)
    selectionApis.selectArea(bounds, [], undefined, scope, true)
    expect(core.selectElements).toHaveBeenCalledOnce()
  })

  it('coalesces promoted and direct parents once and toggles in original order', () => {
    selectionApis.selectArea(bounds, [], undefined, scope)
    expect(selected).toEqual(['group', 'fixed'])
    const initial = ['group', 'previous']

    selectionApis.selectArea(bounds, initial, undefined, scope)
    expect(selected).toEqual(['previous', 'fixed'])
    expect(initial).toEqual(['group', 'previous'])
    selectionApis.selectArea(
      bounds,
      ['right', 'previous'],
      undefined,
      scope,
      true
    )
    expect(selected).toEqual(['previous', 'first', 'second', 'fixed'])
    expect(() =>
      selectionApis.selectArea(bounds, ['missing'], undefined, scope)
    ).toThrow('Selection target does not exist: missing')
    expect(core.selectElements).toHaveBeenCalledTimes(3)
  })
})
