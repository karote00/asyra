// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MIXED_STRING } from '@asyra/utils'
import { afterEach, expect, it, vi } from 'vitest'
import Fills from '../fills'

const edit = vi.hoisted(() => ({
  selected: new Set<string>(),
  mixed: false,
  add: vi.fn(),
  remove: vi.fn(),
  patch: vi.fn(),
  resolve: vi.fn((ids: string[]) =>
    ids.map((elementId) => ({ elementId, fillId: 'paint' }))
  )
}))

vi.mock('../../providers', () => ({
  useSelectionInspector: () => ({
    ownerId:
      edit.selected.size === 1 ? edit.selected.values().next().value : null
  }),

  useFills: () => (edit.mixed ? MIXED_STRING : [{ ids: ['paint'] }]),

  useFill: () => ({ color: '#112233', visible: true, opacity: 1 })
}))

vi.mock('../../hooks', () => ({
  useProperty: () => edit.selected
}))

vi.mock('../../common-apis', () => ({
  selectionApis: { getSelectedIds: () => [...edit.selected] },
  fillApis: {
    addFills: edit.add,
    removeFills: edit.remove,
    updateFillFieldsBatch: edit.patch,
    getFillTargetsAtIndex: edit.resolve
  },
  systemContextApis: {
    getActiveGradientFill: () => null
  },
  transactionApis: {
    runTransaction: (run: () => void) => run()
  }
}))

vi.mock('../fills/fill-color-row', () => ({
  default: ({ ownerElementId }: { ownerElementId: string | null }) => (
    <span>{ownerElementId ?? 'multiple'}</span>
  )
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  edit.mixed = false
})

it('uses selection membership without enumeration until an ordered Fill action', () => {
  edit.selected = new Set(['a', 'b'])
  const first = vi.spyOn(edit.selected, Symbol.iterator)
  const { rerender } = render(<Fills />)

  expect(screen.getByText('multiple')).toBeTruthy()
  expect(first).not.toHaveBeenCalled()
  edit.selected = new Set(['d', 'c'])
  const replacement = vi.spyOn(edit.selected, Symbol.iterator)

  expect(replacement).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('prop-fill-visible-0'))
  expect(edit.resolve).toHaveBeenLastCalledWith(['d', 'c'], 0)
  expect(edit.patch.mock.calls[0][0]).toEqual(
    ['d', 'c'].map((elementId) => ({
      elementId,
      fillId: 'paint',
      patch: { visible: false }
    }))
  )
  fireEvent.click(screen.getByTestId('prop-fill-remove-0'))
  expect(edit.remove).toHaveBeenCalledWith([
    { elementId: 'd', fillId: 'paint' },
    { elementId: 'c', fillId: 'paint' }
  ])
  expect(first).not.toHaveBeenCalled()
  edit.selected = new Set(['single'])
  rerender(<Fills />)
  expect(screen.getByText('single')).toBeTruthy()
})

it('does not materialize mixed targets for display and preserves their order on add', () => {
  edit.selected = new Set(['right', 'left'])
  edit.mixed = true
  const reads = vi.spyOn(edit.selected, Symbol.iterator)

  render(<Fills />)
  expect(screen.getByTestId('prop-fills-mixed')).toBeTruthy()
  expect(reads).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('prop-fill-add'))
  expect(edit.add).toHaveBeenCalledWith(['right', 'left'])
})
